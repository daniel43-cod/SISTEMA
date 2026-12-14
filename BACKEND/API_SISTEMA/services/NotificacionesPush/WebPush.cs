using System.Buffers.Binary;
using System.Buffers.Text;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using API_SISTEMA.Data;
using API_SISTEMA.Models;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.NotificacionesPush;

/// <summary>
/// Web Push estándar (RFC 8291 cifrado aes128gcm + RFC 8292 VAPID) con las clases de .NET, sin librerías externas.
/// </summary>
public static class WebPushProtocolo
{
    private const int TamanoRegistro = 4096;

    public static (string Publica, string Privada) GenerarClaves()
    {
        using var ec = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var p = ec.ExportParameters(true);
        return (Base64Url.EncodeToString([0x04, .. p.Q.X!, .. p.Q.Y!]), Base64Url.EncodeToString(p.D!));
    }

    // Encabezado Authorization: firma ES256 que prueba al servicio de avisos que el envío viene de este servidor.
    public static string Autorizacion(Uri endpoint, string clavePublica, string clavePrivada, string sujeto, DateTimeOffset ahora)
    {
        var publica = Base64Url.DecodeFromChars(clavePublica);
        using var ec = ECDsa.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256, D = Base64Url.DecodeFromChars(clavePrivada),
            Q = new ECPoint { X = publica[1..33], Y = publica[33..65] }
        });
        var encabezado = Base64Url.EncodeToString("""{"typ":"JWT","alg":"ES256"}"""u8);
        var datos = Base64Url.EncodeToString(JsonSerializer.SerializeToUtf8Bytes(new
        {
            aud = endpoint.GetLeftPart(UriPartial.Authority), exp = ahora.AddHours(12).ToUnixTimeSeconds(), sub = sujeto
        }));
        var firma = ec.SignData(Encoding.ASCII.GetBytes(encabezado + "." + datos), HashAlgorithmName.SHA256);
        return $"vapid t={encabezado}.{datos}.{Base64Url.EncodeToString(firma)}, k={clavePublica}";
    }

    public static byte[] Cifrar(byte[] contenido, string p256dh, string auth)
    {
        var navegador = Base64Url.DecodeFromChars(p256dh);
        var secreto = Base64Url.DecodeFromChars(auth);
        using var local = ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var lp = local.ExportParameters(false);
        byte[] publicaLocal = [0x04, .. lp.Q.X!, .. lp.Q.Y!];
        using var remota = ECDiffieHellman.Create(new ECParameters
        {
            Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = navegador[1..33], Y = navegador[33..65] }
        });
        var compartido = local.DeriveRawSecretAgreement(remota.PublicKey);
        byte[] info = [.. "WebPush: info\0"u8, .. navegador, .. publicaLocal];
        var ikm = HKDF.DeriveKey(HashAlgorithmName.SHA256, compartido, 32, secreto, info);
        var sal = RandomNumberGenerator.GetBytes(16);
        var prk = HKDF.Extract(HashAlgorithmName.SHA256, ikm, sal);
        var cek = HKDF.Expand(HashAlgorithmName.SHA256, prk, 16, "Content-Encoding: aes128gcm\0"u8.ToArray());
        var nonce = HKDF.Expand(HashAlgorithmName.SHA256, prk, 12, "Content-Encoding: nonce\0"u8.ToArray());

        byte[] plano = [.. contenido, 0x02]; // 0x02: último (y único) registro, sin relleno.
        var cifrado = new byte[plano.Length];
        var etiqueta = new byte[16];
        using (var aes = new AesGcm(cek, 16)) aes.Encrypt(nonce, plano, cifrado, etiqueta);

        var tamano = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(tamano, TamanoRegistro);
        return [.. sal, .. tamano, (byte)publicaLocal.Length, .. publicaLocal, .. cifrado, .. etiqueta];
    }

    // Solo los servicios de avisos de los navegadores: evita que el servidor envíe peticiones a cualquier dirección.
    private static readonly string[] Servicios = ["fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com"];

    public static Uri ValidarEndpoint(string? endpoint)
    {
        if (string.IsNullOrWhiteSpace(endpoint) || endpoint.Length > 1000 ||
            !Uri.TryCreate(endpoint.Trim(), UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps ||
            !uri.IsDefaultPort || !string.IsNullOrEmpty(uri.UserInfo) ||
            !Servicios.Any(s => uri.Host.Equals(s, StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("." + s, StringComparison.OrdinalIgnoreCase)))
            throw new ValidationException("Este navegador no es compatible con los avisos.");
        return uri;
    }

    public static void ValidarClaves(string? p256dh, string? auth)
    {
        static byte[]? Leer(string? valor)
        {
            if (string.IsNullOrWhiteSpace(valor) || valor.Length > 200) return null;
            try { return Base64Url.DecodeFromChars(valor.Trim().TrimEnd('=')); } catch (FormatException) { return null; }
        }
        var publica = Leer(p256dh);
        var secreto = Leer(auth);
        if (publica is not { Length: 65 } || publica[0] != 0x04 || secreto is not { Length: 16 })
            throw new ValidationException("Las claves del navegador no son válidas.");
    }
}

/// <summary>Claves VAPID guardadas en la base de datos; se crean solas la primera vez y luego quedan en memoria.</summary>
public sealed class WebPushClaves
{
    private readonly SemaphoreSlim candado = new(1, 1);
    private (string Publica, string Privada)? claves;

    public async Task<(string Publica, string Privada)> Obtener(SistemaDbContext db, CancellationToken ct)
    {
        if (claves is { } listas) return listas;
        await candado.WaitAsync(ct);
        try
        {
            if (claves is { } otra) return otra;
            var guardada = await db.ClavesWebPush.AsNoTracking().SingleOrDefaultAsync(c => c.Id == 1, ct);
            if (guardada is null)
            {
                var (publica, privada) = WebPushProtocolo.GenerarClaves();
                // Si otro proceso las creó al mismo tiempo, gana el primero y se leen las suyas.
                await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO public.clave_web_push (id, clave_publica, clave_privada, fecha_utc)
                    VALUES (1, {publica}, {privada}, {DateTime.UtcNow}) ON CONFLICT (id) DO NOTHING
                    """, ct);
                guardada = await db.ClavesWebPush.AsNoTracking().SingleAsync(c => c.Id == 1, ct);
            }
            claves = (guardada.ClavePublica, guardada.ClavePrivada);
            return claves.Value;
        }
        finally { candado.Release(); }
    }
}
