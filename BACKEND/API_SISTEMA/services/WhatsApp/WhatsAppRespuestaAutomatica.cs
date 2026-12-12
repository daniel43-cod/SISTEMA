using System.Threading.Channels;
using API_SISTEMA.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace API_SISTEMA.Services.WhatsApp;

// Mensaje que un cliente escribió al número del negocio. Solo se conserva el número y el ID de Meta.
public sealed record WhatsAppMensajeEntrante(string Telefono, string MessageId, long Timestamp);

// El webhook encola y responde 200 de inmediato: Meta reintenta si la respuesta tarda.
public sealed class WhatsAppRespuestaCola
{
    private readonly Channel<WhatsAppMensajeEntrante> canal = Channel.CreateBounded<WhatsAppMensajeEntrante>(
        new BoundedChannelOptions(500) { FullMode = BoundedChannelFullMode.DropWrite, SingleReader = true });

    public bool Encolar(WhatsAppMensajeEntrante mensaje) => canal.Writer.TryWrite(mensaje);
    public IAsyncEnumerable<WhatsAppMensajeEntrante> Leer(CancellationToken ct) => canal.Reader.ReadAllAsync(ct);
}

public sealed class WhatsAppRespuestaAutomaticaService(SistemaDbContext db, WhatsAppClient cliente,
    IOptions<WhatsAppOptions> options, ILogger<WhatsAppRespuestaAutomaticaService> logger)
{
    // Meta solo permite mensajes libres dentro de las 24 h; un aviso muy viejo ya no se contesta.
    private static readonly TimeSpan Vigencia = TimeSpan.FromHours(20);

    public static string Texto(string nombre) =>
        $"Hola, {nombre}, es un gusto atenderte. Puedes hacer tu pedido desde nuestro catálogo.";

    public async Task Responder(WhatsAppMensajeEntrante mensaje, CancellationToken ct)
    {
        var config = options.Value;
        if (!config.RespuestaAutomaticaActiva) return;
        var ahora = DateTime.UtcNow;
        if (ahora - DateTimeOffset.FromUnixTimeSeconds(mensaje.Timestamp).UtcDateTime > Vigencia) return;

        // Reclamar el turno de forma atómica: solo una respuesta por número cada N horas,
        // aunque lleguen varios mensajes seguidos o Meta reenvíe el mismo aviso.
        var limite = ahora.AddHours(-Math.Max(1, config.RespuestaAutomaticaHoras));
        var reclamado = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO public.whatsapp_respuesta_automatica (telefono, ultima_respuesta_utc, ultimo_mensaje_id)
            VALUES ({mensaje.Telefono}, {ahora}, {mensaje.MessageId})
            ON CONFLICT (telefono) DO UPDATE SET ultima_respuesta_utc = EXCLUDED.ultima_respuesta_utc,
                ultimo_mensaje_id = EXCLUDED.ultimo_mensaje_id
            WHERE whatsapp_respuesta_automatica.ultima_respuesta_utc < {limite}
            """, ct);
        if (reclamado == 0) return;

        try
        {
            var nombre = WhatsAppClient.NombreSaludo(await NombreCliente(mensaje.Telefono, ct));
            await cliente.EnviarCatalogo(mensaje.Telefono, Texto(nombre), ct);
        }
        catch (Exception ex) when (ex is WhatsAppApiException or System.ComponentModel.DataAnnotations.ValidationException)
        {
            // Si no salió, liberar el turno para que el siguiente mensaje del cliente lo intente otra vez.
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE public.whatsapp_respuesta_automatica SET ultima_respuesta_utc = {DateTime.UnixEpoch}
                WHERE telefono = {mensaje.Telefono} AND ultimo_mensaje_id = {mensaje.MessageId}
                """, CancellationToken.None);
            var codigo = ex is WhatsAppApiException api ? api.Codigo : null;
            logger.LogWarning("No se pudo enviar la respuesta automática de WhatsApp (código Meta {Codigo}).", codigo);
        }
    }

    // Busca el cliente por teléfono sin importar el formato guardado: "5555 1234", "+502 5555-1234", "50255551234".
    private async Task<string?> NombreCliente(string telefono, CancellationToken ct)
    {
        var local = telefono.Length == 11 && telefono.StartsWith("502") ? telefono[3..] : telefono;
        var cliente = await db.cliente.FromSqlInterpolated($"""
                SELECT * FROM public.cliente
                WHERE regexp_replace(coalesce(telefono, ''), '[^0-9]', '', 'g') IN ({telefono}, {local})
                """)
            .AsNoTracking().OrderByDescending(c => c.estado).ThenByDescending(c => c.id_cliente)
            .Select(c => new { c.nombre, c.apellido }).FirstOrDefaultAsync(ct);
        return cliente is null ? null : $"{cliente.nombre} {cliente.apellido}";
    }
}

public sealed class WhatsAppRespuestaAutomaticaWorker(WhatsAppRespuestaCola cola, IServiceScopeFactory scopes,
    ILogger<WhatsAppRespuestaAutomaticaWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var mensaje in cola.Leer(stoppingToken))
            {
                try
                {
                    using var scope = scopes.CreateScope();
                    await scope.ServiceProvider.GetRequiredService<WhatsAppRespuestaAutomaticaService>().Responder(mensaje, stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { return; }
                catch (Exception ex) { logger.LogError(ex, "Falló la respuesta automática de WhatsApp."); }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }
}
