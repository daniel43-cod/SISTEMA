using API_SISTEMA.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace API_SISTEMA.Data;

public sealed class NotificacionCostoConfiguration : IEntityTypeConfiguration<NotificacionCosto>
{
    public void Configure(EntityTypeBuilder<NotificacionCosto> b)
    {
        b.ToTable("notificacion_costo", "public", t =>
            t.HasCheckConstraint("CK_notificacion_costo_valores", "costo_anterior >= 0 AND costo_nuevo >= 0"));
        b.HasKey(n => n.IdNotificacion);
        b.Property(n => n.CostoAnterior).HasPrecision(18, 6);
        b.Property(n => n.CostoNuevo).HasPrecision(18, 6);
        // Un solo aviso pendiente por administrador y producto.
        b.HasIndex(n => new { n.IdUsuario, n.IdProducto }).IsUnique()
            .HasDatabaseName("UX_notificacion_costo_usuario_producto");
        // El aviso es descartable: nunca impide borrar el registro del que depende.
        b.HasOne(n => n.Usuario).WithMany().HasForeignKey(n => n.IdUsuario).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(n => n.Producto).WithMany().HasForeignKey(n => n.IdProducto).OnDelete(DeleteBehavior.Cascade);
        b.HasOne(n => n.Compra).WithMany().HasForeignKey(n => n.IdCompra).OnDelete(DeleteBehavior.Cascade);
    }
}
