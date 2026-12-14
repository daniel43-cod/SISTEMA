using API_SISTEMA.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace API_SISTEMA.Data;

public sealed class SuscripcionPushConfiguration : IEntityTypeConfiguration<SuscripcionPush>
{
    public void Configure(EntityTypeBuilder<SuscripcionPush> b)
    {
        b.ToTable("suscripcion_push", "public");
        b.HasKey(s => s.IdSuscripcion);
        b.Property(s => s.Endpoint).HasMaxLength(1000).IsUnicode(false);
        b.Property(s => s.P256dh).HasMaxLength(200).IsUnicode(false);
        b.Property(s => s.Auth).HasMaxLength(100).IsUnicode(false);
        // Un navegador = una suscripción; si otro administrador inicia sesión ahí, pasa a ser suya.
        b.HasIndex(s => s.Endpoint).IsUnique().HasDatabaseName("UX_suscripcion_push_endpoint");
        b.HasIndex(s => s.IdUsuario);
        b.HasOne(s => s.Usuario).WithMany().HasForeignKey(s => s.IdUsuario).OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class ClaveWebPushConfiguration : IEntityTypeConfiguration<ClaveWebPush>
{
    public void Configure(EntityTypeBuilder<ClaveWebPush> b)
    {
        b.ToTable("clave_web_push", "public", t => t.HasCheckConstraint("CK_clave_web_push_unica", "id = 1"));
        b.HasKey(c => c.Id);
        b.Property(c => c.Id).ValueGeneratedNever();
        b.Property(c => c.ClavePublica).HasMaxLength(200).IsUnicode(false);
        b.Property(c => c.ClavePrivada).HasMaxLength(100).IsUnicode(false);
    }
}
