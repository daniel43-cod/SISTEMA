namespace API_SISTEMA.Dtos.CatalogoPublico;

public sealed class MarcaPublicaDto
{
    public int IdMarca { get; init; }
    public string Nombre { get; init; } = string.Empty;
    public string? UrlImagen { get; init; }
    // Hasta 3 productos visibles de la marca con nombre corto, para mostrarlos de ejemplo en la tarjeta.
    public List<string> Productos { get; init; } = new();
}
