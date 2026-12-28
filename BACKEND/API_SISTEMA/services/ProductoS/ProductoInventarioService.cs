using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Productos;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Productos;

public sealed class ProductoInventarioService(SistemaDbContext context, TimeProvider? reloj = null)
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
        // Sin movimiento: ninguna venta (directa o como parte de un surtido) desde hace N días.
        if (filtro.DiasSinVenta is int dias)
        {
            if (dias is not (30 or 60 or 90)) throw new ValidationException("Los días sin venta deben ser 30, 60 o 90.");
            var desde = RelojNegocio.Ahora(reloj).Date.AddDays(-dias);
            consulta = consulta.Where(p => !context.detalle_Ventas.Any(d => d.id_producto == p.IdProducto && d.Venta.fecha_venta >= desde)
                && !context.DetalleVentaSurtidos.Any(c => c.IdProducto == p.IdProducto && c.DetalleVenta.Venta.fecha_venta >= desde));
        }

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

        // Último movimiento de los productos de esta página: la venta más reciente, directa o dentro de un surtido.
        var ids = items.Select(i => i.IdProducto).ToArray();
        if (ids.Length > 0)
        {
            var directas = await context.detalle_Ventas.AsNoTracking().Where(d => d.id_producto.HasValue && ids.Contains(d.id_producto.Value))
                .GroupBy(d => d.id_producto!.Value).Select(g => new { Id = g.Key, Fecha = g.Max(d => d.Venta.fecha_venta) }).ToListAsync(cancellationToken);
            var surtidos = await context.DetalleVentaSurtidos.AsNoTracking().Where(c => ids.Contains(c.IdProducto))
                .GroupBy(c => c.IdProducto).Select(g => new { Id = g.Key, Fecha = g.Max(c => c.DetalleVenta.Venta.fecha_venta) }).ToListAsync(cancellationToken);
            var ultima = directas.Concat(surtidos).GroupBy(x => x.Id).ToDictionary(g => g.Key, g => g.Max(x => x.Fecha));
            foreach (var item in items) item.UltimaVenta = ultima.TryGetValue(item.IdProducto, out var fecha) ? fecha : null;
        }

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
