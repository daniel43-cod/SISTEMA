using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Notificaciones;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Notificaciones;

public sealed class NotificacionStockService(SistemaDbContext db)
{
    public Task<List<NotificacionStockDto>> Listar(int idUsuario, CancellationToken ct = default) =>
        db.NotificacionesStock.AsNoTracking().Where(n => n.IdUsuario == idUsuario)
            .OrderByDescending(n => n.Fecha).ThenByDescending(n => n.IdNotificacion)
            .Select(n => new NotificacionStockDto(n.IdNotificacion, n.IdProducto, n.Producto.Nombre, n.Stock,
                n.StockMinimo, n.Stock == 0, n.Version, n.Fecha))
            .ToListAsync(ct);

    // Solo el aviso propio, y solo si sigue siendo la versión que el usuario vio: una venta
    // posterior lo actualiza (sube la versión) y ese cambio nuevo no debe perderse.
    public Task Eliminar(int idUsuario, int idNotificacion, int version, CancellationToken ct = default) =>
        db.NotificacionesStock.Where(n => n.IdNotificacion == idNotificacion && n.IdUsuario == idUsuario && n.Version == version)
            .ExecuteDeleteAsync(ct);
}
