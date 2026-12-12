using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace API_SISTEMA.Data.Migrations
{
    /// <inheritdoc />
    public partial class WhatsAppRespuestaAutomatica : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "whatsapp_respuesta_automatica",
                schema: "public",
                columns: table => new
                {
                    telefono = table.Column<string>(type: "character varying(20)", unicode: false, maxLength: 20, nullable: false),
                    ultima_respuesta_utc = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    ultimo_mensaje_id = table.Column<string>(type: "character varying(512)", unicode: false, maxLength: 512, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_whatsapp_respuesta_automatica", x => x.telefono);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "whatsapp_respuesta_automatica",
                schema: "public");
        }
    }
}
