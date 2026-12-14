using System.ComponentModel.DataAnnotations;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using API_SISTEMA.Services.NotificacionesPush;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API_SISTEMA.Controllers;

public sealed record SuscripcionPushDto(string? Endpoint, string? P256dh, string? Auth);
public sealed record EliminarSuscripcionPushDto(string? Endpoint);

// Avisos de pedidos nuevos en el teléfono o la computadora del administrador.
[ApiController]
[Route("api/notificaciones-push")]
[Authorize(Roles = Roles.Administrador)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class NotificacionesPushController(SuscripcionPushService suscripciones, NotificacionPushCola cola) : ControllerBase
{
    [HttpGet("clave-publica")]
    public async Task<IActionResult> ClavePublica(CancellationToken ct)
        => Ok(new { clavePublica = await suscripciones.ClavePublica(ct) });

    // Guarda este navegador; al activarlo (prueba=true) le manda un aviso para confirmar que llegan.
    [HttpPost("suscripcion")]
    public async Task<IActionResult> Suscribir(SuscripcionPushDto dto, [FromQuery] bool prueba, CancellationToken ct)
    {
        if (IdUsuario() is not int usuario) return Unauthorized();
        int id;
        try { id = await suscripciones.Guardar(usuario, dto.Endpoint, dto.P256dh, dto.Auth, ct); }
        catch (ValidationException ex) { return BadRequest(new { mensaje = ex.Message }); }
        if (prueba) cola.Encolar(new AvisoPush("Avisos activados", "Aquí te avisaremos cuando entre un pedido nuevo.", "prueba", id));
        return NoContent();
    }

    [HttpPost("suscripcion/eliminar")]
    public async Task<IActionResult> Eliminar(EliminarSuscripcionPushDto dto, CancellationToken ct)
    {
        if (IdUsuario() is not int usuario) return Unauthorized();
        await suscripciones.Eliminar(usuario, dto.Endpoint, ct);
        return NoContent();
    }

    private int? IdUsuario() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) && id > 0 ? id : null;
}
