using System.ComponentModel.DataAnnotations;
using System.Text.RegularExpressions;

namespace API_SISTEMA.Services.WhatsApp;

public sealed class WhatsAppOptions
{
    public string AccessToken { get; set; } = "";
    public string PhoneNumberId { get; set; } = "";
    public string BusinessAccountId { get; set; } = "";
    public string AppSecret { get; set; } = "";
    public string VerifyToken { get; set; } = "";
    public string ApiVersion { get; set; } = "v27.0";
    public string TemplateName { get; set; } = "envio_de_comprobante";
    public string TemplateLanguage { get; set; } = "es_PA";
    // true: la plantilla tiene {{1}} en el cuerpo y se envía el nombre del cliente.
    public bool TemplateIncluyeNombre { get; set; } = true;
    // Plantilla para compartir el estado de cuenta (historial de pagos). Vacío: usa la de ventas.
    public string TemplatePagosName { get; set; } = "";
    public bool TemplatePagosIncluyeNombre { get; set; } = true;

    // Respuesta automática a quien escribe al número: saludo + botón al catálogo.
    // Vacío: no se responde (por ejemplo, en desarrollo).
    public string CatalogoUrl { get; set; } = "";
    public int RespuestaAutomaticaHoras { get; set; } = 12;

    // Video opcional ("cómo hacer tu pedido") que va como encabezado del saludo. Vacío u "off": sin video.
    public string VideoPedidoUrl { get; set; } = "";

    public bool VideoPedidoActivo =>
        Uri.TryCreate(VideoPedidoUrl, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps;

    public bool RespuestaAutomaticaActiva =>
        Uri.TryCreate(CatalogoUrl, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps;

    public (string Nombre, bool IncluyeNombre) Plantilla(bool pagos) =>
        pagos && !string.IsNullOrWhiteSpace(TemplatePagosName)
            ? (TemplatePagosName.Trim(), TemplatePagosIncluyeNombre)
            : (TemplateName, TemplateIncluyeNombre);

    public void Validar()
    {
        if (string.IsNullOrWhiteSpace(AccessToken) || !Regex.IsMatch(PhoneNumberId, @"^[0-9]+$"))
            throw new ValidationException("Configura WhatsApp:AccessToken y WhatsApp:PhoneNumberId en los secretos del backend.");
        if (!Regex.IsMatch(ApiVersion, @"^v[0-9]+\.0$") ||
            !Regex.IsMatch(TemplateName, @"^[a-z0-9_]+$") || !Regex.IsMatch(TemplateLanguage, @"^[a-z]{2}(_[A-Z]{2})?$") ||
            (!string.IsNullOrWhiteSpace(TemplatePagosName) && !Regex.IsMatch(TemplatePagosName.Trim(), @"^[a-z0-9_]+$")))
            throw new ValidationException("Revisa WhatsApp:ApiVersion, TemplateName, TemplatePagosName y TemplateLanguage.");
    }
}
