using System.ComponentModel.DataAnnotations;

namespace API_SISTEMA.Dtos.Productos;

public sealed class ProductoConsultaDto
{
    [RegularExpression("^(bajo|agotado|reponer)$")] public string? EstadoStock { get; set; }
    [Range(1, 100000)] public int Pagina { get; set; } = 1;
    [Range(1, 100)] public int TamanoPagina { get; set; } = 20;
    [StringLength(100)] public string? Texto { get; set; }
    [Range(1, int.MaxValue)] public int? IdMarca { get; set; }
    [Range(1, int.MaxValue)] public int? IdCategoria { get; set; }
    // Sin movimiento: productos que no se han vendido en los últimos 30, 60 o 90 días (incluye los nunca vendidos).
    [RegularExpression("^(30|60|90)$")] public int? DiasSinVenta { get; set; }
}








