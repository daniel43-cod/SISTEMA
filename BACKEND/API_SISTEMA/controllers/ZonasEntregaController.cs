using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Dtos.PedidosCatalogo;
using API_SISTEMA.Services.PedidosCatalogo;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace API_SISTEMA.Controllers;

// Administración de zonas desde Pedidos. El catálogo público sigue usando GET api/pedidos-catalogo/zonas.
[ApiController]
[Route("api/zonas-entrega")]
[Authorize(Roles = Roles.Administrador)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ZonasEntregaController(ZonaEntregaService zonas, ILogger<ZonasEntregaController> logger) : ControllerBase
{
    [HttpGet]
    public Task<IActionResult> Listar(CancellationToken ct) => Ejecutar(async () => Ok(await zonas.ListarActivas(ct)));

    [HttpPost]
    public Task<IActionResult> Crear(GuardarZonaEntregaDto dto, CancellationToken ct) =>
        Ejecutar(async () => StatusCode(StatusCodes.Status201Created, await zonas.Crear(dto, ct)));

    [HttpPut("{id:int}")]
    public Task<IActionResult> Editar([Range(1, int.MaxValue)] int id, GuardarZonaEntregaDto dto, CancellationToken ct) =>
        Ejecutar(async () => Ok(await zonas.Editar(id, dto, ct)));

    private async Task<IActionResult> Ejecutar(Func<Task<IActionResult>> accion)
    {
        try { return await accion(); }
        catch (ValidationException ex) { return BadRequest(new { mensaje = ex.Message }); }
        catch (KeyNotFoundException ex) { return NotFound(new { mensaje = ex.Message }); }
        catch (ZonaEntregaDuplicadaException ex) { return Conflict(new { mensaje = ex.Message }); }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Error en zonas de entrega. Referencia: {TraceId}", HttpContext.TraceIdentifier);
            return StatusCode(500, new { mensaje = "No se pudieron guardar o consultar las zonas de entrega. Intenta nuevamente.", traceId = HttpContext.TraceIdentifier });
        }
    }
}
