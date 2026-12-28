using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Productos;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Productos;

public sealed class ProductoInventarioService(SistemaDbContext context)
{
    public async Task<ProductoInventarioPaginaDto> Listar(ProductoConsultaDto filtro,
        CancellationToken cancellationToken = default)
    {
        if (filtro is null) throw new ValidationException("Los filtros son obligatorios.");
        Validator.ValidateObject(filtro, new ValidationContext(filtro), true);

        var consulta = context.productos.AsNoTracking();
        var texto = filtro.Texto?.Trim();
        if (!string.IsNullOrEmpty(texto))
            consulta = consulta.Where(p => p.Nombre.Contains(texto) ||
                (p.CodigoBarra != null && p.CodigoBarra.Contains(texto)));
        if (filtro.IdMarca.HasValue)
            consulta = consulta.Where(p => p.IdMarca == filtro.IdMarca.Value);
        if (filtro.IdCategoria.HasValue)
            consulta = consulta.Where(p => p.Marca.IdCategoria == filtro.IdCategoria.Value);

        var totalProductos = await consulta.CountAsync(cancellationToken);
        var bajos = await consulta.CountAsync(p => p.Stock > 0 && p.StockMinimo.HasValue && p.Stock < p.StockMinimo.Value, cancellationToken);
        var agotados = await consulta.CountAsync(p => (p.Stock ?? 0) == 0, cancellationToken);
        if (filtro.EstadoStock == "bajo")
            consulta = consulta.Where(p => p.Stock > 0 && p.StockMinimo.HasValue && p.Stock < p.StockMinimo.Value);
        if (filtro.EstadoStock == "agotado")
            consulta = consulta.Where(p => (p.Stock ?? 0) == 0);
        // Por reponer: los agotados y los de stock bajo juntos (para armar la lista de compra).
        if (filtro.EstadoStock == "reponer")
            consulta = consulta.Where(p => (p.Stock ?? 0) == 0 || (p.Stock > 0 && p.StockMinimo.HasValue && p.Stock < p.StockMinimo.Value));

        // Resume todos los productos filtrados, antes de Skip/Take.
        var resumen = await consulta.GroupBy(_ => 1).Select(g => new
        {
            Total = g.Count(),
            ProductosSinCosto = g.Count(p => !p.PrecioPromedioCompra.HasValue || p.PrecioPromedioCompra <= 0),
            ValorInventarioTotal = g.Sum(p => p.PrecioPromedioCompra > 0
                ? (p.Stock ?? 0) * p.PrecioPromedioCompra : 0m) ?? 0m
        }).SingleOrDefaultAsync(cancellationToken);
        var items = await consulta.OrderBy(p => p.Nombre).ThenBy(p => p.IdProducto)
            .Skip((filtro.Pagina - 1) * filtro.TamanoPagina).Take(filtro.TamanoPagina)
            .Select(p => new ProductoInventarioDto
            {
                IdProducto = p.IdProducto,
                Nombre = p.Nombre,
                PrecioPromedioCompra = p.PrecioPromedioCompra,
                ValorInventario = p.PrecioPromedioCompra > 0 ? (p.Stock ?? 0) * p.PrecioPromedioCompra: null,
                Stock = p.Stock ?? 0,
                StockMinimo = p.StockMinimo,
                Categoria = p.Marca.Categoria.nombreCategoria,
                CodigoBarra = p.CodigoBarra,
                IdMarca = p.IdMarca,
                Marca = p.Marca.Nombre,
               
            }).ToListAsync(cancellationToken);

        return new ProductoInventarioPaginaDto
        {
            Pagina = filtro.Pagina, TamanoPagina = filtro.TamanoPagina,
            Total = resumen?.Total ?? 0, Items = items,
            TotalProductos = totalProductos, ProductosStockBajo = bajos, ProductosAgotados = agotados,
            ValorInventarioTotal = resumen?.ValorInventarioTotal ?? 0m,
            ProductosSinCosto = resumen?.ProductosSinCosto ?? 0
        };
    }
}
