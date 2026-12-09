using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Ventas;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Ventas;

/// <summary>
/// Totales de venta agrupados por día o por mes, calculados en una sola consulta.
/// Cuenta las mismas ventas que el resumen por fechas: todas, incluidas las que tienen saldo pendiente.
/// </summary>
public sealed class TotalesVentasPeriodoService(SistemaDbContext context)
{
    public const int DiasMaximos = 366;

    public async Task<List<TotalVentasPeriodoDto>> Consultar(int idUsuario, TotalesVentasPeriodoFiltroDto filtro, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(filtro);
        Validator.ValidateObject(filtro, new ValidationContext(filtro), true);
        if (!await context.usuarios.AsNoTracking().AnyAsync(u => u.id_usuario == idUsuario && u.estado &&
            u.rol.estado && u.rol.nombre == Roles.Administrador, ct))
            throw new UnauthorizedAccessException("Solo un administrador puede consultar los totales de venta.");
        var desde = filtro.Desde!.Value; var hasta = filtro.Hasta!.Value;
        if (desde > hasta || hasta == DateOnly.MaxValue || hasta.DayNumber - desde.DayNumber >= DiasMaximos)
            throw new ValidationException($"El rango de fechas no es válido; admite hasta {DiasMaximos} días.");
        // fecha_venta guarda la hora local del negocio (Guatemala): se agrupa sin convertir zonas.
        var inicio = desde.ToDateTime(TimeOnly.MinValue);
        var finExclusivo = hasta.AddDays(1).ToDateTime(TimeOnly.MinValue);
        var ventas = context.ventas.AsNoTracking().Where(v => v.fecha_venta >= inicio && v.fecha_venta < finExclusivo);

        if (filtro.Agrupar == "mes")
        {
            var meses = await ventas.GroupBy(v => new { v.fecha_venta.Year, v.fecha_venta.Month })
                .Select(g => new { g.Key.Year, g.Key.Month, Total = g.Sum(v => v.total), Cantidad = g.Count() })
                .ToListAsync(ct);
            return meses.OrderBy(m => m.Year).ThenBy(m => m.Month)
                .Select(m => new TotalVentasPeriodoDto($"{m.Year:D4}-{m.Month:D2}", m.Total, m.Cantidad)).ToList();
        }
        var dias = await ventas.GroupBy(v => v.fecha_venta.Date)
            .Select(g => new { Fecha = g.Key, Total = g.Sum(v => v.total), Cantidad = g.Count() })
            .ToListAsync(ct);
        return dias.OrderBy(d => d.Fecha)
            .Select(d => new TotalVentasPeriodoDto(d.Fecha.ToString("yyyy-MM-dd"), d.Total, d.Cantidad)).ToList();
    }
}
