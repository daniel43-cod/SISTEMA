using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Notificaciones;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Notificaciones;

public sealed class NotificacionCostoService(SistemaDbContext db)
{
    public async Task<List<NotificacionCostoDto>> Listar(int idUsuario, CancellationToken ct = default)
    {
        var avisos = await db.NotificacionesCosto.AsNoTracking().Where(n => n.IdUsuario == idUsuario)
            .OrderByDescending(n => n.Fecha).ThenByDescending(n => n.IdNotificacion)
            .Select(n => new { n.IdNotificacion, n.IdProducto, Producto = n.Producto.Nombre, n.IdCompra, n.CostoAnterior,
                n.CostoNuevo, Promedio = n.Producto.PrecioPromedioCompra ?? 0m, n.Fecha }).ToListAsync(ct);
        if (avisos.Count == 0) return [];
        var ids = avisos.Select(a => a.IdProducto).ToList();
        var precios = (await db.producto_presentaciones.AsNoTracking()
            .Where(p => p.id_producto != null && ids.Contains(p.id_producto.Value) && p.estado && p.Presentacion.Estado == true)
            .OrderBy(p => p.unidades_equivalentes).ThenBy(p => p.id_producto_presentacion)
            .Select(p => new { IdProducto = p.id_producto!.Value, p.Presentacion.Descripcion, p.unidades_equivalentes, p.precio })
            .ToListAsync(ct)).ToLookup(p => p.IdProducto);
        var surtidos = (await db.SurtidoProductos.AsNoTracking()
            .Where(s => ids.Contains(s.IdProducto) && s.Surtido.Estado).OrderBy(s => s.Surtido.Nombre)
            .Select(s => new { s.IdProducto, s.Surtido.Nombre }).ToListAsync(ct)).ToLookup(s => s.IdProducto, s => s.Nombre);
        return avisos.Select(a => new NotificacionCostoDto(a.IdNotificacion, a.IdProducto, a.Producto, a.IdCompra,
            a.CostoAnterior, a.CostoNuevo, a.Promedio, a.Fecha,
            precios[a.IdProducto].Select(p => new PrecioNotificacionDto(p.Descripcion ?? "Sin descripción",
                p.unidades_equivalentes, p.precio, p.precio <= a.Promedio * p.unidades_equivalentes)).ToList(),
            surtidos[a.IdProducto].ToList())).ToList();
    }

    // Solo el aviso propio, y solo si sigue siendo el que el usuario vio: una compra
    // posterior lo actualiza (cambia id_compra) y ese cambio nuevo no debe perderse.
    public Task Eliminar(int idUsuario, int idNotificacion, int idCompra, CancellationToken ct = default) =>
        db.NotificacionesCosto.Where(n => n.IdNotificacion == idNotificacion && n.IdUsuario == idUsuario && n.IdCompra == idCompra)
            .ExecuteDeleteAsync(ct);
}
