using API_SISTEMA.Services.WhatsApp;

namespace API_SISTEMA.Services.CatalogoPublico;

// Números de WhatsApp que el catálogo público muestra para escribir al negocio.
// Se configuran en el .env del servidor; no son secretos, pero tampoco van en el código.
public sealed class ContactoCatalogoOptions
{
    // "Ventas:32643544;Pedidos:55551234". Una entrada sin etiqueta se muestra como "WhatsApp".
    public string Numeros { get; set; } = "";
    // Texto que aparece ya escrito al abrir el chat. Vacío: el chat se abre sin texto.
    public string Mensaje { get; set; } = "";
}

public sealed record ContactoWhatsAppDto(string Etiqueta, string Numero, string Mostrar);
public sealed record ContactosCatalogoDto(IReadOnlyList<ContactoWhatsAppDto> Contactos, string? Mensaje);

public static class ContactoCatalogo
{
    private const int MaximoContactos = 5;

    public static ContactosCatalogoDto Leer(ContactoCatalogoOptions opciones)
    {
        var contactos = new List<ContactoWhatsAppDto>();
        foreach (var entrada in (opciones.Numeros ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var separador = entrada.LastIndexOf(':');
            var etiqueta = separador > 0 ? entrada[..separador].Trim() : "WhatsApp";
            var telefono = separador >= 0 ? entrada[(separador + 1)..] : entrada;
            string numero;
            // Un número mal escrito en el .env se omite en lugar de mostrar un enlace roto.
            try { numero = EnviarComprobanteWhatsAppService.NormalizarTelefono(telefono); }
            catch (System.ComponentModel.DataAnnotations.ValidationException) { continue; }
            if (etiqueta.Length == 0) etiqueta = "WhatsApp";
            if (etiqueta.Length > 30) etiqueta = etiqueta[..30].TrimEnd();
            if (contactos.Any(c => c.Numero == numero)) continue;
            contactos.Add(new(etiqueta, numero, Mostrar(numero)));
            if (contactos.Count == MaximoContactos) break;
        }
        var mensaje = (opciones.Mensaje ?? "").Trim();
        return new(contactos, mensaje.Length == 0 ? null : mensaje.Length <= 300 ? mensaje : mensaje[..300]);
    }

    // "50232643544" → "3264 3544"; los números de otros países se muestran con "+".
    private static string Mostrar(string numero) =>
        numero.Length == 11 && numero.StartsWith("502") ? $"{numero[3..7]} {numero[7..]}" : "+" + numero;
}
