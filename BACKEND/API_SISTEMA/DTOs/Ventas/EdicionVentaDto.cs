namespace API_SISTEMA.Dtos.Ventas;

public sealed record LineaEdicionVenta(int? IdProducto, int? IdSurtido, int IdProductoPresentacion,
    int Cantidad, decimal Descuento, int UnidadesDescontadas, List<ComponenteSurtidoVentaDto> Componentes);
public sealed record EdicionVentaDto(int IdVenta, int IdCliente, string? Observacion,
    string? TipoIdentificacionReceptor, string? IdentificacionReceptor, string? NombreReceptor,
    bool PuedeEditar, string? MotivoBloqueo, List<LineaEdicionVenta> Detalles);
