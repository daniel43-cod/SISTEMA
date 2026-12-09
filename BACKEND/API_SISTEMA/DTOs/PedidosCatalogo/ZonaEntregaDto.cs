namespace API_SISTEMA.Dtos.PedidosCatalogo;

public sealed record ZonaEntregaDto(int IdZonaEntrega, string Nombre, decimal MinimoCompra);

public sealed class GuardarZonaEntregaDto
{
    public string Nombre { get; set; } = string.Empty;
    // El total del pedido debe superar este monto.
    public decimal MinimoCompra { get; set; }
}
