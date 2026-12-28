namespace API_SISTEMA.Dtos.Ventas;

// Productos más vendidos de una sesión de caja o de un mes, ordenados por unidades vendidas.
public sealed class ReporteProductosVendidosDto
{
    public DateTime Desde { get; init; }
    public DateTime Hasta { get; init; }
    public List<ProductoVendidoDto> Productos { get; init; } = [];
}

public sealed class ProductoVendidoDto
{
    public int IdProducto { get; init; }
    public string Nombre { get; init; } = string.Empty;
    // Unidades base vendidas (lo que se descontó del inventario), sumando las que salieron en surtidos.
    public int Unidades { get; init; }
    // Monto neto (después de descuento). En un surtido se reparte según las unidades de cada sabor.
    public decimal Monto { get; init; }
}
