using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace API_SISTEMA.Data.Migrations
{
    /// <inheritdoc />
    public partial class NotificacionCosto : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "notificacion_costo",
                schema: "public",
                columns: table => new
                {
                    id_notificacion = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    id_usuario = table.Column<int>(type: "integer", nullable: false),
                    id_producto = table.Column<int>(type: "integer", nullable: false),
                    id_compra = table.Column<int>(type: "integer", nullable: false),
                    costo_anterior = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    costo_nuevo = table.Column<decimal>(type: "numeric(18,6)", precision: 18, scale: 6, nullable: false),
                    fecha = table.Column<DateTime>(type: "timestamp without time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notificacion_costo", x => x.id_notificacion);
                    table.CheckConstraint("CK_notificacion_costo_valores", "costo_anterior >= 0 AND costo_nuevo >= 0");
                    table.ForeignKey(
                        name: "FK_notificacion_costo_productos_id_producto",
                        column: x => x.id_producto,
                        principalSchema: "public",
                        principalTable: "productos",
                        principalColumn: "id_producto",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_notificacion_costo_registro_compras_id_compra",
                        column: x => x.id_compra,
                        principalSchema: "public",
                        principalTable: "registro_compras",
                        principalColumn: "id_compra",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_notificacion_costo_usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalSchema: "public",
                        principalTable: "usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_notificacion_costo_id_compra",
                schema: "public",
                table: "notificacion_costo",
                column: "id_compra");

            migrationBuilder.CreateIndex(
                name: "IX_notificacion_costo_id_producto",
                schema: "public",
                table: "notificacion_costo",
                column: "id_producto");

            migrationBuilder.CreateIndex(
                name: "UX_notificacion_costo_usuario_producto",
                schema: "public",
                table: "notificacion_costo",
                columns: new[] { "id_usuario", "id_producto" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "notificacion_costo",
                schema: "public");
        }
    }
}
