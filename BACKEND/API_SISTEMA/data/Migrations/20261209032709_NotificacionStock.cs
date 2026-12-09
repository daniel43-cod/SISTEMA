using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace API_SISTEMA.Data.Migrations
{
    /// <inheritdoc />
    public partial class NotificacionStock : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "notificacion_stock",
                schema: "public",
                columns: table => new
                {
                    id_notificacion = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    id_usuario = table.Column<int>(type: "integer", nullable: false),
                    id_producto = table.Column<int>(type: "integer", nullable: false),
                    stock = table.Column<int>(type: "integer", nullable: false),
                    stock_minimo = table.Column<int>(type: "integer", nullable: false),
                    version = table.Column<int>(type: "integer", nullable: false),
                    fecha = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notificacion_stock", x => x.id_notificacion);
                    table.CheckConstraint("CK_notificacion_stock_valores", "stock >= 0 AND stock_minimo >= 0 AND stock <= stock_minimo AND version > 0");
                    table.ForeignKey(
                        name: "FK_notificacion_stock_productos_id_producto",
                        column: x => x.id_producto,
                        principalSchema: "public",
                        principalTable: "productos",
                        principalColumn: "id_producto",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_notificacion_stock_usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalSchema: "public",
                        principalTable: "usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_notificacion_stock_id_producto",
                schema: "public",
                table: "notificacion_stock",
                column: "id_producto");

            migrationBuilder.CreateIndex(
                name: "UX_notificacion_stock_usuario_producto",
                schema: "public",
                table: "notificacion_stock",
                columns: new[] { "id_usuario", "id_producto" },
                unique: true);

            // Al publicar: un aviso por cada administrador activo y cada producto que ya está en su
            // mínimo, debajo o en 0. Sin stock mínimo configurado no se avisa. Hora civil de Guatemala.
            migrationBuilder.Sql("""
                INSERT INTO public.notificacion_stock (id_usuario, id_producto, stock, stock_minimo, version, fecha)
                SELECT u.id_usuario, p.id_producto, p.stock, p.stock_minimo, 1,
                       (now() AT TIME ZONE 'America/Guatemala')::timestamp(6)
                FROM public.productos p
                CROSS JOIN public.usuario u
                JOIN public.rol r ON r.id_rol = u.id_rol
                WHERE p.stock_minimo IS NOT NULL AND p.stock IS NOT NULL AND p.stock >= 0 AND p.stock <= p.stock_minimo
                  AND u.estado AND r.estado AND r.nombre = 'ADMINISTRADOR';
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "notificacion_stock",
                schema: "public");
        }
    }
}
