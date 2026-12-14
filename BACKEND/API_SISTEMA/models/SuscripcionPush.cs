using System.ComponentModel.DataAnnotations.Schema;

namespace API_SISTEMA.Models;

/// <summary>Teléfono o computadora donde un administrador activó los avisos de pedidos nuevos.</summary>
public class SuscripcionPush
{
    [Column("id_suscripcion")] public int IdSuscripcion { get; set; }
    [Column("id_usuario")] public int IdUsuario { get; set; }
    // Dirección del servicio de notificaciones del navegador (Google, Apple, Mozilla, Microsoft).
    [Column("endpoint")] public string Endpoint { get; set; } = "";
    // Claves del navegador para cifrar el contenido del aviso.
    [Column("p256dh")] public string P256dh { get; set; } = "";
    [Column("auth")] public string Auth { get; set; } = "";
    [Column("fecha_utc")] public DateTime FechaUtc { get; set; }

    public Usuario Usuario { get; set; } = null!;
}

/// <summary>Claves VAPID del servidor. Se generan solas la primera vez; una sola fila.</summary>
public class ClaveWebPush
{
    [Column("id")] public int Id { get; set; } = 1;
    [Column("clave_publica")] public string ClavePublica { get; set; } = "";
    [Column("clave_privada")] public string ClavePrivada { get; set; } = "";
    [Column("fecha_utc")] public DateTime FechaUtc { get; set; }
}
