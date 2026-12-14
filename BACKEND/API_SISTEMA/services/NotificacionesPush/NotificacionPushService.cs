using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Threading.Channels;
using API_SISTEMA.Data;
using API_SISTEMA.Models;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.NotificacionesPush;

// IdSuscripcion: solo a ese navegador (aviso de prueba); null: a todos los administradores.
public sealed record AvisoPush(string Titulo, string Cuerpo, string Etiqueta, int? IdSuscripcion = null)
{
    public static AvisoPush PedidoNuevo(int idPedido, string cliente, decimal total) =>
        new($"Nuevo pedido #{idPedido}", $"{cliente} · Q{total.ToString("N2", CultureInfo.InvariantCulture)}", $"pedido-{idPedido}");
}

// El pedido se guarda y responde al cliente de inmediato; los avisos salen después, en segundo plano.
public sealed class NotificacionPushCola
{
    private readonly Channel<AvisoPush> canal = Channel.CreateBounded<AvisoPush>(
        new BoundedChannelOptions(200) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    public bool Encolar(AvisoPush aviso) => canal.Writer.TryWrite(aviso);
    public IAsyncEnumerable<AvisoPush> Leer(CancellationToken ct) => canal.Reader.ReadAllAsync(ct);
}

public sealed class SuscripcionPushService(SistemaDbContext db, WebPushClaves claves)
{
    private const int MaximoPorUsuario = 10;

    public async Task<string> ClavePublica(CancellationToken ct) => (await claves.Obtener(db, ct)).Publica;

    public async Task<int> Guardar(int idUsuario, string? endpoint, string? p256dh, string? auth, CancellationToken ct)
    {
        var uri = WebPushProtocolo.ValidarEndpoint(endpoint);
        WebPushProtocolo.ValidarClaves(p256dh, auth);
        var direccion = uri.AbsoluteUri;
        var suscripcion = await db.SuscripcionesPush.SingleOrDefaultAsync(s => s.Endpoint == direccion, ct);
        if (suscripcion is null)
        {
            suscripcion = new SuscripcionPush { Endpoint = direccion };
            db.SuscripcionesPush.Add(suscripcion);
        }
        suscripcion.IdUsuario = idUsuario;
        suscripcion.P256dh = p256dh!.Trim().TrimEnd('=');
        suscripcion.Auth = auth!.Trim().TrimEnd('=');
        suscripcion.FechaUtc = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);

        // Navegadores viejos que ya no se usan: se conservan solo los más recientes.
        var sobrantes = await db.SuscripcionesPush.Where(s => s.IdUsuario == idUsuario)
            .OrderByDescending(s => s.FechaUtc).Skip(MaximoPorUsuario).ToListAsync(ct);
        if (sobrantes.Count > 0) { db.SuscripcionesPush.RemoveRange(sobrantes); await db.SaveChangesAsync(ct); }
        return suscripcion.IdSuscripcion;
    }

    public async Task Eliminar(int idUsuario, string? endpoint, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(endpoint) || !Uri.TryCreate(endpoint.Trim(), UriKind.Absolute, out var uri)) return;
        var direccion = uri.AbsoluteUri;
        await db.SuscripcionesPush.Where(s => s.IdUsuario == idUsuario && s.Endpoint == direccion).ExecuteDeleteAsync(ct);
    }
}

public sealed class EnviarNotificacionPushService(SistemaDbContext db, WebPushClaves claves, IHttpClientFactory http,
    IConfiguration configuracion, ILogger<EnviarNotificacionPushService> logger)
{
    public const string Cliente = "web-push";

    public async Task Enviar(AvisoPush aviso, CancellationToken ct)
    {
        var consulta = db.SuscripcionesPush.AsNoTracking()
            .Where(s => s.Usuario.estado && s.Usuario.rol.estado && s.Usuario.rol.nombre == Roles.Administrador);
        if (aviso.IdSuscripcion is int id) consulta = consulta.Where(s => s.IdSuscripcion == id);
        var destinos = await consulta.ToListAsync(ct);
        if (destinos.Count == 0) return;

        var (publica, privada) = await claves.Obtener(db, ct);
        var sujeto = configuracion["WebPush:Subject"] is { Length: > 0 } s ? s : "https://pos.sanantoniodist.com";
        var contenido = JsonSerializer.SerializeToUtf8Bytes(new
        {
            titulo = aviso.Titulo, cuerpo = aviso.Cuerpo, etiqueta = aviso.Etiqueta, url = "/?seccion=pedidos"
        });
        var cliente = http.CreateClient(Cliente);
        var vencidas = new List<int>();
        foreach (var destino in destinos)
        {
            try
            {
                var endpoint = new Uri(destino.Endpoint);
                using var peticion = new HttpRequestMessage(HttpMethod.Post, endpoint)
                {
                    Content = new ByteArrayContent(WebPushProtocolo.Cifrar(contenido, destino.P256dh, destino.Auth))
                };
                peticion.Content.Headers.ContentType = new("application/octet-stream");
                peticion.Content.Headers.ContentEncoding.Add("aes128gcm");
                peticion.Headers.TryAddWithoutValidation("TTL", "86400");
                peticion.Headers.TryAddWithoutValidation("Urgency", "high");
                peticion.Headers.TryAddWithoutValidation("Topic", aviso.Etiqueta.Replace("-", ""));
                peticion.Headers.TryAddWithoutValidation("Authorization",
                    WebPushProtocolo.Autorizacion(endpoint, publica, privada, sujeto, DateTimeOffset.UtcNow));
                using var respuesta = await cliente.SendAsync(peticion, ct);
                // 404/410: el navegador canceló la suscripción (desinstalaron la app o quitaron el permiso).
                if (respuesta.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone) vencidas.Add(destino.IdSuscripcion);
                else if (!respuesta.IsSuccessStatusCode)
                    logger.LogWarning("El servicio de avisos {Host} respondió {Estado}.", endpoint.Host, (int)respuesta.StatusCode);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or System.Security.Cryptography.CryptographicException or FormatException)
            {
                if (ct.IsCancellationRequested) throw;
                logger.LogWarning("No se pudo enviar un aviso de pedido ({Error}).", ex.GetType().Name);
            }
        }
        if (vencidas.Count > 0)
            await db.SuscripcionesPush.Where(s => vencidas.Contains(s.IdSuscripcion)).ExecuteDeleteAsync(ct);
    }
}

public sealed class NotificacionPushWorker(NotificacionPushCola cola, IServiceScopeFactory scopes,
    ILogger<NotificacionPushWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var aviso in cola.Leer(stoppingToken))
            {
                try
                {
                    using var scope = scopes.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<EnviarNotificacionPushService>().Enviar(aviso, stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
                catch (Exception ex) { logger.LogError(ex, "Falló el envío de avisos de pedidos."); }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
