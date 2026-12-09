namespace API_SISTEMA.Dtos.CatalogoPublico;

public sealed class CategoriaPublicaDto
{
    public int IdCategoria { get; init; }
    public string Nombre { get; init; } = string.Empty;
    public string? UrlImagen { get; init; }
    // Nombres de las marcas activas de la categoría, en orden alfabético.
    public List<string> Marcas { get; init; } = new();
}
