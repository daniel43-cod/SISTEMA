using API_SISTEMA.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace API_SISTEMA.Data;

public sealed class NotificacionStockConfiguration : IEntityTypeConfiguration<NotificacionStock>
{
    public void Configure(EntityTypeBuilder<NotificacionStock> b)
    {
        b.ToTable("notificacion_stock", "public", t =>
            t.HasCheckConstraint("CK_notificacion_stock_valores", "stock >= 0 AND stock_minimo >= 0 AND stock <= stock_minimo AND version > 0"));
        b.HasKey(n => n.IdNotificacion);
        // Un solo aviso pendiente por administrador y producto: pasar de bajo a agotado lo actualiza.
        b.HasIndex(n => new { n.IdUsuario, n.IdProducto }).IsUnique()
            .HasDatabaseName("UX_notificacion_stock_usuario_producto");
        // El aviso es descartable: nunca impide borrar el registro del que depende.
        b.HasOne(n => n.Usuario).WithMany().HasForeignKey(n => n.IdUsuario).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(n => n.Producto).WithMany().HasForeignKey(n => n.IdProducto).OnDelete(DeleteBehavior.Cascade);
    }
}
