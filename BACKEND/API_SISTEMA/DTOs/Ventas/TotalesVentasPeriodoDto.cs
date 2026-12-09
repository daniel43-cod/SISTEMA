using System.ComponentModel.DataAnnotations;

namespace API_SISTEMA.Dtos.Ventas;

public sealed class TotalesVentasPeriodoFiltroDto
{
    [Required] public DateOnly? Desde { get; init; }
    [Required] public DateOnly? Hasta { get; init; }
    // "dia" agrupa por fecha (AAAA-MM-DD); "mes" por mes (AAAA-MM).
    [Required, RegularExpression("^(dia|mes)$")] public string? Agrupar { get; init; }
}

/// <summary>Solo los períodos con ventas; los días o meses sin ventas no vienen en la lista.</summary>
public sealed record TotalVentasPeriodoDto(string Periodo, decimal Total, int Cantidad);
