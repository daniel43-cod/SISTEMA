using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace API_SISTEMA.Data.Migrations
{
    /// <inheritdoc />
    public partial class NotificacionPush : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "clave_web_push",
                schema: "public",
                columns: table => new
                {
                    id = table.Column<int>(type: "integer", nullable: false),
                    clave_publica = table.Column<string>(type: "character varying(200)", unicode: false, maxLength: 200, nullable: false),
                    clave_privada = table.Column<string>(type: "character varying(100)", unicode: false, maxLength: 100, nullable: false),
                    fecha_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_clave_web_push", x => x.id);
                    table.CheckConstraint("CK_clave_web_push_unica", "id = 1");
                });

            migrationBuilder.CreateTable(
                name: "suscripcion_push",
                schema: "public",
                columns: table => new
                {
                    id_suscripcion = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    id_usuario = table.Column<int>(type: "integer", nullable: false),
                    endpoint = table.Column<string>(type: "character varying(1000)", unicode: false, maxLength: 1000, nullable: false),
                    p256dh = table.Column<string>(type: "character varying(200)", unicode: false, maxLength: 200, nullable: false),
                    auth = table.Column<string>(type: "character varying(100)", unicode: false, maxLength: 100, nullable: false),
                    fecha_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_suscripcion_push", x => x.id_suscripcion);
                    table.ForeignKey(
                        name: "FK_suscripcion_push_usuario_id_usuario",
                        column: x => x.id_usuario,
                        principalSchema: "public",
                        principalTable: "usuario",
                        principalColumn: "id_usuario",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_suscripcion_push_id_usuario",
                schema: "public",
                table: "suscripcion_push",
                column: "id_usuario");

            migrationBuilder.CreateIndex(
                name: "UX_suscripcion_push_endpoint",
                schema: "public",
                table: "suscripcion_push",
                column: "endpoint",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "clave_web_push",
                schema: "public");

            migrationBuilder.DropTable(
                name: "suscripcion_push",
                schema: "public");
        }
    }
}
