using API_SISTEMA.Dtos.CatalogoPublico;
using API_SISTEMA.Services.CatalogoPublico;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.ComponentModel.DataAnnotations;

namespace API_SISTEMA.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class CatalogoPublicoController(CatalogoPublicoService service,ILogger<CatalogoPublicoController> logger) : ControllerBase
{
    [AllowAnonymous]
    [HttpGet("marcas/{idMarca:int:min(1)}/surtidos")]
    public async Task<ActionResult<SurtidosPublicosPaginaDto>> ListarSurtidosPorMarca(int idMarca,
        [FromQuery, Range(1, 100000)] int pagina = 1, [FromQuery, Range(1, 60)] int tamanoPagina = 24, CancellationToken ct = default)
    {
        try
        {
            var resultado = await service.ListarSurtidosPorMarca(idMarca, pagina, tamanoPagina, ct);
            return resultado is null ? NotFound() : Ok(resultado);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Error al listar surtidos públicos de marca {IdMarca}", idMarca);
            return Problem(statusCode: 500, title: "No se pudieron listar los surtidos.");
        }
    }

    // Apartado "Surtidos": todos los surtidos activos, de todas las marcas.
    [AllowAnonymous]
    [HttpGet("surtidos")]
    public async Task<ActionResult<SurtidosPublicosPaginaDto>> ListarSurtidos(
        [FromQuery, Range(1, 100000)] int pagina = 1, [FromQuery, Range(1, 60)] int tamanoPagina = 24, CancellationToken ct = default)
    {
        try
        {
            return Ok(await service.ListarSurtidos(pagina, tamanoPagina, ct));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Error al listar los surtidos públicos");
            return Problem(statusCode: 500, title: "No se pudieron listar los surtidos.");
        }
    }

    [AllowAnonymous]
    [HttpGet("marcas/{idMarca:int}/productos")]
    [ProducesResponseType(typeof(ProductosPublicosPaginaDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<ProductosPublicosPaginaDto>> ListarProductosPorMarca(
        [Range(1, int.MaxValue)] int idMarca,
        [FromQuery, Range(1, 100000)] int pagina = 1,
        [FromQuery, Range(1, 60)] int tamanoPagina = 24,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var resultado = await service.ListarProductosPorMarca(idMarca, pagina, tamanoPagina, cancellationToken);
            if (resultado is null)
                return Problem(statusCode: StatusCodes.Status404NotFound, title: "La marca no está disponible.");
            return Ok(resultado);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var traceId = HttpContext.TraceIdentifier;
            logger.LogError(ex, "Error al listar productos públicos de marca {IdMarca}. Referencia: {TraceId}",
                idMarca, traceId);
            return Problem(statusCode: StatusCodes.Status500InternalServerError,
                title: "No se pudieron listar los productos.",
                extensions: new Dictionary<string, object?> { ["traceId"] = traceId });
        }
    }

    [AllowAnonymous]
    [EnableRateLimiting("consulta-productos")]
    [HttpGet("productos/buscar")]
    [ProducesResponseType(typeof(ProductosPublicosPaginaDto), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<ProductosPublicosPaginaDto>> BuscarProductos(
        [FromQuery, Required, StringLength(100, MinimumLength = 2)] string texto,
        [FromQuery, Range(1, 100000)] int pagina = 1,
        [FromQuery, Range(1, 60)] int tamanoPagina = 24,
        CancellationToken cancellationToken = default)
    {
        try
        {
            return Ok(await service.BuscarProductos(texto, pagina, tamanoPagina, cancellationToken));
        }
        catch (ArgumentException ex) when (ex is not ArgumentOutOfRangeException)
        {
            ModelState.AddModelError(nameof(texto), "Escribe entre 2 y 100 caracteres (máximo 6 palabras).");
            return ValidationProblem(ModelState);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var traceId = HttpContext.TraceIdentifier;
            logger.LogError(ex, "Error al buscar productos públicos. Referencia: {TraceId}", traceId);
            return Problem(statusCode: StatusCodes.Status500InternalServerError,
                title: "No se pudieron buscar los productos.",
                extensions: new Dictionary<string, object?> { ["traceId"] = traceId });
        }
    }

    [AllowAnonymous]
    [HttpGet("categorias/{idCategoria:int}/marcas")]
    [ProducesResponseType(typeof(List<MarcaPublicaDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<List<MarcaPublicaDto>>> ListarMarcasPorCategoria(
        [Range(1, int.MaxValue)] int idCategoria, CancellationToken cancellationToken)
    {
        try
        {
            var marcas = await service.ListarMarcasPorCategoria(idCategoria, cancellationToken);
            if (marcas is null)
                return Problem(statusCode: StatusCodes.Status404NotFound,
                    title: "La categoría no está disponible.");

            return Ok(marcas);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var traceId = HttpContext.TraceIdentifier;
            logger.LogError(ex, "Error al listar marcas públicas de categoría {IdCategoria}. Referencia: {TraceId}",
                idCategoria, traceId);
            return Problem(statusCode: StatusCodes.Status500InternalServerError,
                title: "No se pudieron listar las marcas.",
                extensions: new Dictionary<string, object?> { ["traceId"] = traceId });
        }
    }

    // Números de WhatsApp del negocio para el botón "Escríbenos" del catálogo. Sin base de datos.
    [AllowAnonymous]
    [HttpGet("contactos")]
    [ResponseCache(Duration = 300, Location = ResponseCacheLocation.Any)]
    public ActionResult<ContactosCatalogoDto> ListarContactos(
        [FromServices] Microsoft.Extensions.Options.IOptions<ContactoCatalogoOptions> opciones) =>
        Ok(ContactoCatalogo.Leer(opciones.Value));

    [AllowAnonymous]
    [HttpGet("categorias")]
    [ProducesResponseType(typeof(List<CategoriaPublicaDto>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status500InternalServerError)]
    public async Task<ActionResult<List<CategoriaPublicaDto>>> ListarCategorias(CancellationToken cancellationToken)
    {
        try
        {
            return Ok(await service.ListarCategorias(cancellationToken));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            var traceId = HttpContext.TraceIdentifier;
            logger.LogError(ex, "Error al listar categorías públicas. Referencia: {TraceId}", traceId);
            return Problem(statusCode: StatusCodes.Status500InternalServerError,
                title: "No se pudieron listar las categorías.",
                extensions: new Dictionary<string, object?> { ["traceId"] = traceId });
        }
    }
}
