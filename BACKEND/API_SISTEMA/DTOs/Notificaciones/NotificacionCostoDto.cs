namespace API_SISTEMA.Dtos.Notificaciones;

public sealed record NotificacionCostoDto(int IdNotificacion, int IdProducto, string Producto, int IdCompra,
    decimal CostoAnterior, decimal CostoNuevo, decimal CostoPromedio, DateTime Fecha,
    IReadOnlyList<PrecioNotificacionDto> Precios, IReadOnlyList<string> Surtidos);

/// <summary>BajoCosto: el precio no supera el costo promedio, por lo que la venta sería rechazada.</summary>
public sealed record PrecioNotificacionDto(string Presentacion, int Unidades, decimal Precio, bool BajoCosto);
