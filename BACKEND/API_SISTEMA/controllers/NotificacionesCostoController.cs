using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using API_SISTEMA.Dtos.Notificaciones;
using API_SISTEMA.Services.Notificaciones;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API_SISTEMA.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = Roles.Administrador)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class NotificacionesCostoController(NotificacionCostoService notificaciones) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<NotificacionCostoDto>>> Listar(CancellationToken ct)
        => IdUsuario() is int id ? Ok(await notificaciones.Listar(id, ct)) : Unauthorized();

    // Repetir la eliminación también responde 204.
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Eliminar([Range(1, int.MaxValue)] int id,
        [FromQuery, Range(1, int.MaxValue)] int idCompra, CancellationToken ct)
    {
        if (IdUsuario() is not int usuario) return Unauthorized();
        await notificaciones.Eliminar(usuario, id, idCompra, ct);
        return NoContent();
    }

    // El dueño sale del token, nunca de la petición.
    private int? IdUsuario() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) && id > 0 ? id : null;
}
