using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Ventas;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Ventas;

// Ranking de productos por unidades vendidas: por sesión de caja (Reportes › Caja activa)
// o por mes (Reportes › Mensual). Cuenta las ventas directas y los sabores vendidos dentro de surtidos.
public sealed class ReporteProductosVendidosService(SistemaDbContext context, TimeProvider? reloj = null)
{
    public async Task<ReporteProductosVendidosDto> PorSesion(int idSesionCaja, int top, CancellationToken ct = default)
    {
        if (idSesionCaja <= 0) throw new ValidationException("La sesión de caja no es válida.");
        ValidarTop(top);
        var sesion = await context.sesioncaja.AsNoTracking().SingleOrDefaultAsync(s => s.id_sesion_caja == idSesionCaja, ct)
            ?? throw new KeyNotFoundException("La sesión de caja no existe.");
        var hasta = sesion.fecha_cierre ?? RelojNegocio.Ahora(reloj);
        var productos = await Ranking(context.ventas.Where(v => v.id_sesion_caja == idSesionCaja), top, ct);
        return new() { Desde = sesion.fecha_apertura, Hasta = hasta, Productos = productos };
    }

    public async Task<ReporteProductosVendidosDto> PorMes(int anio, int mes, int top, CancellationToken ct = default)
    {
        if (anio is < 2000 or > 2100 || mes is < 1 or > 12) throw new ValidationException("El mes no es válido.");
        ValidarTop(top);
        var desde = new DateTime(anio, mes, 1);
        var hasta = desde.AddMonths(1);
        var productos = await Ranking(context.ventas.Where(v => v.fecha_venta >= desde && v.fecha_venta < hasta), top, ct);
        return new() { Desde = desde, Hasta = hasta, Productos = productos };
    }

    private static void ValidarTop(int top)
    {
        if (top is < 1 or > 100) throw new ValidationException("La cantidad de productos debe estar entre 1 y 100.");
    }

    private async Task<List<ProductoVendidoDto>> Ranking(IQueryable<Models.Ventas> ventas, int top, CancellationToken ct)
    {
        var ids = ventas.Select(v => v.id_ventas);
        // Ventas directas: unidades descontadas y subtotal neto de cada línea.
        var directas = await context.detalle_Ventas.AsNoTracking()
            .Where(d => ids.Contains(d.id_venta) && d.id_producto.HasValue && d.id_surtido == null)
            .GroupBy(d => d.id_producto!.Value)
            .Select(g => new { Id = g.Key, Unidades = g.Sum(d => d.unidades_descontadas), Monto = g.Sum(d => d.subtotal) })
            .ToListAsync(ct);
        // Surtidos: cada sabor suma sus unidades; el monto de la línea se reparte en proporción.
        var componentes = await context.DetalleVentaSurtidos.AsNoTracking()
            .Where(c => ids.Contains(c.DetalleVenta.id_venta))
            .Select(c => new { Id = c.IdProducto, c.Cantidad, Linea = c.DetalleVenta.subtotal, UnidadesLinea = c.DetalleVenta.unidades_descontadas })
            .ToListAsync(ct);
        var totales = directas.Select(d => (d.Id, d.Unidades, d.Monto))
            .Concat(componentes.Select(c => (c.Id, Unidades: c.Cantidad,
                Monto: c.UnidadesLinea > 0 ? c.Linea * c.Cantidad / c.UnidadesLinea : 0m)))
            .GroupBy(x => x.Id)
            .Select(g => new { Id = g.Key, Unidades = g.Sum(x => x.Unidades), Monto = Math.Round(g.Sum(x => x.Monto), 2) })
            .OrderByDescending(x => x.Unidades).ThenByDescending(x => x.Monto).ThenBy(x => x.Id)
            .Take(top).ToList();
        var nombres = await context.productos.AsNoTracking().Where(p => totales.Select(t => t.Id).Contains(p.IdProducto))
            .ToDictionaryAsync(p => p.IdProducto, p => p.Nombre, ct);
        return totales.Select(t => new ProductoVendidoDto { IdProducto = t.Id, Nombre = nombres.GetValueOrDefault(t.Id, "Producto"),
            Unidades = t.Unidades, Monto = t.Monto }).ToList();
    }
}
