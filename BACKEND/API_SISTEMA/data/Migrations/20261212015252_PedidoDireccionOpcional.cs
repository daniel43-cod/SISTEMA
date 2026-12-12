using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace API_SISTEMA.data.Migrations
{
    /// <inheritdoc />
    public partial class PedidoDireccionOpcional : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_pedido_catalogo_contacto",
                schema: "public",
                table: "pedido_catalogo");

            migrationBuilder.AddCheckConstraint(
                name: "CK_pedido_catalogo_contacto",
                schema: "public",
                table: "pedido_catalogo",
                sql: "length(btrim(nombre_cliente)) > 0 AND length(btrim(telefono)) > 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_pedido_catalogo_contacto",
                schema: "public",
                table: "pedido_catalogo");

            migrationBuilder.AddCheckConstraint(
                name: "CK_pedido_catalogo_contacto",
                schema: "public",
                table: "pedido_catalogo",
                sql: "length(btrim(nombre_cliente)) > 0 AND length(btrim(telefono)) > 0 AND length(btrim(direccion)) > 0");
        }
    }
}
