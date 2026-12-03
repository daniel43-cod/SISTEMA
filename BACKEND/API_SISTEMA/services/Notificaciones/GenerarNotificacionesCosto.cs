using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Compras;
using API_SISTEMA.Models;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Notificaciones;

/// <summary>
/// Prepara los avisos de cambio de costo dentro de la transacción de la compra.
/// Solo agrega cambios al contexto: quien llama guarda y confirma.
/// </summary>
public static class GenerarNotificacionesCosto
{
    // Debe llamarse antes de guardar los detalles de esta compra.
    public static async Task Preparar(SistemaDbContext db, RegistroCompras compra,
        IReadOnlyCollection<DetalleCompraDto> detalles, CancellationToken ct = default)
    {
        var ids = detalles.Select(d => d.id_producto).ToList();
        var ultimos = await db.detalle_compras.Where(d => ids.Contains(d.id_producto) && d.cantidad > 0)
            .GroupBy(d => d.id_producto).Select(g => g.Max(d => d.id_detalle_compra)).ToListAsync(ct);
        if (ultimos.Count == 0) return;
        var anteriores = await db.detalle_compras.AsNoTracking().Where(d => ultimos.Contains(d.id_detalle_compra))
            .Select(d => new { d.id_producto, d.cantidad, d.precio }).ToDictionaryAsync(d => d.id_producto, ct);
        var pendientes = await db.Set<NotificacionCosto>().Where(n => ids.Contains(n.IdProducto)).ToListAsync(ct);
        var administradores = await db.usuarios.Where(u => u.estado && u.rol.estado && u.rol.nombre == Roles.Administrador)
            .Select(u => u.id_usuario).ToListAsync(ct);

        foreach (var detalle in detalles)
        {
            // La primera compra de un producto no tiene con qué compararse.
            if (!anteriores.TryGetValue(detalle.id_producto, out var anterior)) continue;
            var costoAnterior = CostoUnitario(anterior.precio, anterior.cantidad);
            var costoNuevo = CostoUnitario(detalle.precio, detalle.cantidad);
            foreach (var idUsuario in administradores)
            {
                var aviso = pendientes.SingleOrDefault(n => n.IdUsuario == idUsuario && n.IdProducto == detalle.id_producto);
                // Un aviso pendiente conserva el costo de partida: resume todos los cambios sin revisar.
                var partida = aviso?.CostoAnterior ?? costoAnterior;
                // Cualquier cambio cuenta, incluso de centavos en el fardo. El costo unitario se
                // redondea a 6 decimales, así que el mismo costo con otra cantidad da el mismo valor.
                if (costoNuevo == partida)
                {
                    if (aviso is not null) db.Remove(aviso);
                    continue;
                }
                if (aviso is null)
                {
                    aviso = new NotificacionCosto { IdUsuario = idUsuario, IdProducto = detalle.id_producto, CostoAnterior = partida };
                    db.Add(aviso);
                }
                aviso.IdCompra = compra.IdCompra;
                aviso.CostoNuevo = costoNuevo;
                aviso.Fecha = compra.FechaIngreso;
            }
        }
    }

    // precio es el total de la línea; cantidad son unidades base.
    private static decimal CostoUnitario(decimal total, int cantidad) =>
        decimal.Round(total / cantidad, 6, MidpointRounding.AwayFromZero);
}
