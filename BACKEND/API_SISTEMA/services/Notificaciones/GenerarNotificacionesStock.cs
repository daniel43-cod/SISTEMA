using API_SISTEMA.Data;
using API_SISTEMA.Models;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Notificaciones;

/// <summary>
/// Prepara los avisos de stock bajo o agotado dentro de la transacción de la venta.
/// Solo agrega cambios al contexto: quien llama guarda y confirma.
/// </summary>
public static class GenerarNotificacionesStock
{
    // Debe llamarse después de descontar existencias y antes de guardar.
    public static async Task Preparar(SistemaDbContext db, DateTime fecha, CancellationToken ct = default)
    {
        // Solo los productos cuya existencia cambió en esta operación y quedaron en el mínimo o debajo.
        // Sin stock mínimo configurado no se avisa, ni siquiera en 0.
        var productos = db.ChangeTracker.Entries<Models.Productos>()
            .Where(e => e.State == EntityState.Modified && e.Property(p => p.Stock).OriginalValue != e.Entity.Stock)
            .Select(e => e.Entity)
            .Where(p => p.StockMinimo is int minimo && p.Stock is int stock && stock >= 0 && stock <= minimo)
            .ToList();
        if (productos.Count == 0) return;
        var ids = productos.Select(p => p.IdProducto).ToList();
        var pendientes = await db.NotificacionesStock.Where(n => ids.Contains(n.IdProducto)).ToListAsync(ct);
        var administradores = await db.usuarios.Where(u => u.estado && u.rol.estado && u.rol.nombre == Roles.Administrador)
            .Select(u => u.id_usuario).ToListAsync(ct);

        foreach (var producto in productos)
            foreach (var idUsuario in administradores)
            {
                var aviso = pendientes.SingleOrDefault(n => n.IdUsuario == idUsuario && n.IdProducto == producto.IdProducto);
                if (aviso is null)
                {
                    aviso = new NotificacionStock { IdUsuario = idUsuario, IdProducto = producto.IdProducto };
                    db.Add(aviso);
                }
                // Cada venta que lo deja bajo el mínimo vuelve a avisar y lo sube al inicio de la lista.
                aviso.Stock = producto.Stock!.Value;
                aviso.StockMinimo = producto.StockMinimo!.Value;
                aviso.Version++;
                aviso.Fecha = fecha;
            }
    }
}
