namespace API_SISTEMA.Models;

// Un registro por número: cuándo se le envió el saludo automático con el catálogo.
// No guarda el contenido de los mensajes del cliente.
public sealed class WhatsAppRespuestaAutomatica
{
    public string telefono { get; set; } = "";
    public DateTime ultima_respuesta_utc { get; set; }
    public string ultimo_mensaje_id { get; set; } = "";
}
