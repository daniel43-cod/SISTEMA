using System.ComponentModel.DataAnnotations.Schema;

namespace API_SISTEMA.Models;

/// <summary>Aviso pendiente de un administrador: el costo de compra de un producto cambió.</summary>
public class NotificacionCosto
{
    [Column("id_notificacion")] public int IdNotificacion { get; set; }
    [Column("id_usuario")] public int IdUsuario { get; set; }
    [Column("id_producto")] public int IdProducto { get; set; }
    // Última compra que actualizó el aviso.
    [Column("id_compra")] public int IdCompra { get; set; }
    // Costos por unidad base de la compra, no el costo promedio.
    [Column("costo_anterior")] public decimal CostoAnterior { get; set; }
    [Column("costo_nuevo")] public decimal CostoNuevo { get; set; }
    [Column("fecha")] public DateTime Fecha { get; set; }

    public Usuario Usuario { get; set; } = null!;
    public Productos Producto { get; set; } = null!;
    public RegistroCompras Compra { get; set; } = null!;
}
