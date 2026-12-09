namespace API_SISTEMA.Dtos.Notificaciones;

/// <summary>Agotado: la existencia llegó a 0; si no, está en el stock mínimo o debajo.</summary>
public sealed record NotificacionStockDto(
    int IdNotificacion, 
    int IdProducto, 
    string Producto, 
    int Stock,
    int StockMinimo, 
    bool Agotado, 
    int Version, 
    DateTime Fecha);
