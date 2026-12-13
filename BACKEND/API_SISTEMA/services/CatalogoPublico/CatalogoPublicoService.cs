using API_SISTEMA.Data;
using API_SISTEMA.Dtos.CatalogoPublico;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.CatalogoPublico;

public sealed class CatalogoPublicoService(SistemaDbContext context)
{
    public async Task<SurtidosPublicosPaginaDto?> ListarSurtidosPorMarca(int idMarca, int pagina = 1, int tamanoPagina = 24, CancellationToken ct = default)
    {
        if (idMarca <= 0 || pagina < 1 || pagina > 100000 || tamanoPagina < 1 || tamanoPagina > 60)
            throw new ArgumentOutOfRangeException(nameof(idMarca));
        if (!await context.Marcas.AnyAsync(m => m.IdMarca == idMarca && m.Estado && m.Categoria.Estado, ct)) return null;
        return await PaginarSurtidos(idMarca, pagina, tamanoPagina, ct);
    }

    // Todos los surtidos activos (apartado "Surtidos" del catálogo), de todas las marcas.
    public Task<SurtidosPublicosPaginaDto> ListarSurtidos(int pagina = 1, int tamanoPagina = 24, CancellationToken ct = default)
    {
        if (pagina < 1 || pagina > 100000 || tamanoPagina < 1 || tamanoPagina > 60)
            throw new ArgumentOutOfRangeException(nameof(pagina));
        return PaginarSurtidos(null, pagina, tamanoPagina, ct);
    }

    private async Task<SurtidosPublicosPaginaDto> PaginarSurtidos(int? idMarca, int pagina, int tamanoPagina, CancellationToken ct)
    {
        var items = await new API_SISTEMA.Services.Ventas.VentaService(context).ListarCatalogoSurtidos(pagina, tamanoPagina, ct, idMarca);
        var hayMas = await context.Surtidos.Where(s => (!idMarca.HasValue || s.IdMarca == idMarca.Value) && s.Estado && s.Marca.Estado && s.Marca.Categoria.Estado)
            .OrderBy(s => s.Nombre).ThenBy(s => s.IdSurtido).Skip(pagina * tamanoPagina).AnyAsync(ct);
        return new(pagina, tamanoPagina, hayMas, items.Select(s => new SurtidoPublicoDto(s.id_surtido, s.nombre, s.imagen,
            s.componentes.Select(p => new ComponenteSurtidoPublicoDto(p.id_producto, p.nombre, p.stock > 0)).ToArray(),
            s.presentaciones.Select(p => new PresentacionSurtidoPublicoDto(p.id_producto_presentacion, p.presentacion ?? "Presentación", p.precio,
                p.unidades_equivalentes, s.bloqueo is null && s.stock >= p.unidades_equivalentes)).ToArray())).ToArray());
    }

    public async Task<ProductosPublicosPaginaDto?> ListarProductosPorMarca(int idMarca, int pagina = 1, int tamanoPagina = 24, CancellationToken cancellationToken = default)
    {
        if (idMarca <= 0) throw new ArgumentOutOfRangeException(nameof(idMarca));
        if (pagina < 1 || pagina > 100000) throw new ArgumentOutOfRangeException(nameof(pagina));
        if (tamanoPagina < 1 || tamanoPagina > 60) throw new ArgumentOutOfRangeException(nameof(tamanoPagina));

        if (!await context.Marcas.AnyAsync(m => m.IdMarca == idMarca && m.Estado && m.Categoria.Estado,
            cancellationToken)) return null;

        return await Paginar(ProductosVisibles().Where(p => p.IdMarca == idMarca), pagina, tamanoPagina, cancellationToken);
    }

    // Busca en el nombre del producto y de su marca; cada palabra debe aparecer (sin distinguir mayúsculas).
    public Task<ProductosPublicosPaginaDto> BuscarProductos(string texto, int pagina = 1, int tamanoPagina = 24, CancellationToken cancellationToken = default)
    {
        if (pagina < 1 || pagina > 100000) throw new ArgumentOutOfRangeException(nameof(pagina));
        if (tamanoPagina < 1 || tamanoPagina > 60) throw new ArgumentOutOfRangeException(nameof(tamanoPagina));
        var palabras = (texto ?? string.Empty).Trim().ToLowerInvariant()
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var longitud = string.Join(' ', palabras).Length;
        if (longitud < 2 || longitud > 100 || palabras.Length > 6)
            throw new ArgumentException("Escribe entre 2 y 100 caracteres (máximo 6 palabras).", nameof(texto));

        var consulta = ProductosVisibles();
        foreach (var palabra in palabras)
            consulta = consulta.Where(p => (p.Nombre + " " + p.Marca.Nombre).ToLower().Contains(palabra));
        return Paginar(consulta, pagina, tamanoPagina, cancellationToken);
    }

    // Productos de marcas y categorías activas con al menos una presentación pública.
    private IQueryable<Models.Productos> ProductosVisibles() => context.productos.AsNoTracking()
        .Where(p => p.Marca.Estado && p.Marca.Categoria.Estado &&
            p.ProductoPresentaciones.Any(pp => pp.estado && pp.Presentacion.Estado == true &&
                pp.unidades_equivalentes > 0 && pp.precio >= 0));

    private static async Task<ProductosPublicosPaginaDto> Paginar(IQueryable<Models.Productos> consulta, int pagina, int tamanoPagina, CancellationToken cancellationToken)
    {
        var productos = await consulta
            .OrderBy(p => p.Nombre).ThenBy(p => p.IdProducto)
            .Skip((pagina - 1) * tamanoPagina).Take(tamanoPagina + 1)
            .Select(p => new ProductoPublicoDto
            {
                IdProducto = p.IdProducto,
                Nombre = p.Nombre,
                UrlImagen = p.Imagen,
                Marca = p.Marca.Nombre,
                Presentaciones = p.ProductoPresentaciones
                    .Where(pp => pp.estado && pp.Presentacion.Estado == true &&
                        pp.unidades_equivalentes > 0 && pp.precio >= 0)
                    .OrderBy(pp => pp.unidades_equivalentes).ThenBy(pp => pp.id_producto_presentacion)
                    .Select(pp => new PresentacionPublicaDto
                    {
                        IdProductoPresentacion = pp.id_producto_presentacion,
                        Nombre = pp.Presentacion.Descripcion ?? "Presentación",
                        Precio = pp.precio,
                        Disponible = (pp.Producto.Stock ?? 0) >= pp.unidades_equivalentes
                    }).ToList()
            }).ToListAsync(cancellationToken);

        return new ProductosPublicosPaginaDto
        {
            Pagina = pagina,
            TamanoPagina = tamanoPagina,
            HayMas = productos.Count > tamanoPagina,
            Productos = productos.Take(tamanoPagina).ToList()
        };
    }

    // Largo máximo de los nombres de producto que se muestran de ejemplo en la tarjeta de la marca.
    private const int MaxNombreEjemplo = 28;

    // null indica categoría inexistente o inactiva; una lista vacía indica que no tiene marcas activas.
    public async Task<List<MarcaPublicaDto>?> ListarMarcasPorCategoria(int idCategoria, CancellationToken cancellationToken = default)
    {
        if (idCategoria <= 0)throw new ArgumentOutOfRangeException(nameof(idCategoria));

        var categoriaActiva = await context.categorias.AsNoTracking().AnyAsync/*verifica si existe una coindicencia*/(c => c.IdCategoria == idCategoria && c.Estado, cancellationToken);

        if (!categoriaActiva) return null;

        var visibles = ProductosVisibles();
        return await context.Marcas.AsNoTracking()
            .Where(m => m.IdCategoria == idCategoria && m.Estado && m.Categoria.Estado)
            .OrderBy(m => m.Nombre).ThenBy(m => m.IdMarca)
            .Select(m => new MarcaPublicaDto
            {
                IdMarca = m.IdMarca,
                Nombre = m.Nombre,
                UrlImagen = m.UrlImagen,
                // Los nombres más cortos (que caben en una línea de la tarjeta).
                Productos = visibles.Where(p => p.IdMarca == m.IdMarca && p.Nombre.Length <= MaxNombreEjemplo)
                    .OrderBy(p => p.Nombre.Length).ThenBy(p => p.Nombre).ThenBy(p => p.IdProducto)
                    .Select(p => p.Nombre).Take(3).ToList()
            })
            .ToListAsync(cancellationToken);
    }

    // La visibilidad usa el estado actual hasta incorporar la administración pública.
    public Task<List<CategoriaPublicaDto>> ListarCategorias(CancellationToken cancellationToken = default)
        => context.categorias.AsNoTracking().Where(c => c.Estado)
            .OrderBy(c => c.nombreCategoria).ThenBy(c => c.IdCategoria).Select(c => new CategoriaPublicaDto
            {
                IdCategoria = c.IdCategoria,
                Nombre = c.nombreCategoria,
                UrlImagen = c.UrlImagen,
                Marcas = context.Marcas.Where(m => m.IdCategoria == c.IdCategoria && m.Estado)
                    .OrderBy(m => m.Nombre).ThenBy(m => m.IdMarca).Select(m => m.Nombre).ToList()
            })
            .ToListAsync(cancellationToken);
}
