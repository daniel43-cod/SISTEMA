using System.ComponentModel.DataAnnotations.Schema;

namespace API_SISTEMA.Models;

/// <summary>Aviso pendiente de un administrador: el producto quedó en su stock mínimo, debajo o en 0.</summary>
public class NotificacionStock
{
    [Column("id_notificacion")] public int IdNotificacion { get; set; }
    [Column("id_usuario")] public int IdUsuario { get; set; }
    [Column("id_producto")] public int IdProducto { get; set; }
    // Existencia y mínimo al momento de la última venta que actualizó el aviso.
    [Column("stock")] public int Stock { get; set; }
    [Column("stock_minimo")] public int StockMinimo { get; set; }
    // Sube con cada actualización: eliminar una versión vista no borra un cambio posterior.
    [Column("version")] public int Version { get; set; }
    [Column("fecha")] public DateTime Fecha { get; set; }

    public Usuario Usuario { get; set; } = null!;
    public Productos Producto { get; set; } = null!;
}
