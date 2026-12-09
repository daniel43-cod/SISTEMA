using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.PedidosCatalogo;
using API_SISTEMA.Models;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace API_SISTEMA.Services.PedidosCatalogo;

public sealed class ZonaEntregaDuplicadaException() : Exception("Ya existe una zona de entrega con ese nombre (puede estar inactiva).");

/// <summary>Administración de zonas de entrega: solo zonas activas; no activa ni desactiva.</summary>
public sealed class ZonaEntregaService(SistemaDbContext context)
{
    public const decimal MinimoMaximo = 99999999.99m;

    public Task<List<ZonaEntregaDto>> ListarActivas(CancellationToken ct = default) =>
        context.ZonasEntrega.AsNoTracking().Where(z => z.Estado)
            .OrderBy(z => z.Nombre).ThenBy(z => z.IdZonaEntrega)
            .Select(z => new ZonaEntregaDto(z.IdZonaEntrega, z.Nombre, z.MinimoCompra)).ToListAsync(ct);

    public async Task<ZonaEntregaDto> Crear(GuardarZonaEntregaDto dto, CancellationToken ct = default)
    {
        var (nombre, minimo) = Validar(dto);
        // Solo nombres idénticos cuentan como repetidos, igual que la restricción de la base.
        if (await context.ZonasEntrega.AnyAsync(z => z.Nombre == nombre, ct)) throw new ZonaEntregaDuplicadaException();
        var zona = new ZonaEntrega { Nombre = nombre, MinimoCompra = minimo, Estado = true };
        context.ZonasEntrega.Add(zona);
        await Guardar(ct);
        return new(zona.IdZonaEntrega, zona.Nombre, zona.MinimoCompra);
    }

    // El nuevo mínimo también aplica a los pedidos pendientes de la zona al confirmarlos.
    public async Task<ZonaEntregaDto> Editar(int idZona, GuardarZonaEntregaDto dto, CancellationToken ct = default)
    {
        var (nombre, minimo) = Validar(dto);
        if (await context.ZonasEntrega.AnyAsync(z => z.Nombre == nombre && z.IdZonaEntrega != idZona, ct)) throw new ZonaEntregaDuplicadaException();
        // El nombre es clave alterna en el modelo de EF y no se puede cambiar en una entidad cargada:
        // se actualiza directo en la base. Solo zonas activas.
        int filas;
        try
        {
            filas = await context.ZonasEntrega.Where(z => z.IdZonaEntrega == idZona && z.Estado)
                .ExecuteUpdateAsync(s => s.SetProperty(z => z.Nombre, nombre).SetProperty(z => z.MinimoCompra, minimo), ct);
        }
        catch (Exception ex) when (ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        { throw new ZonaEntregaDuplicadaException(); }
        if (filas == 0) throw new KeyNotFoundException("La zona de entrega no existe o está inactiva.");
        return new(idZona, nombre, minimo);
    }

    private static (string Nombre, decimal Minimo) Validar(GuardarZonaEntregaDto? dto)
    {
        if (dto is null) throw new ValidationException("Envía el nombre y el mínimo de compra de la zona.");
        var nombre = dto.Nombre?.Trim() ?? "";
        if (nombre.Length is 0 or > 100 || nombre.Any(char.IsControl))
            throw new ValidationException("El nombre de la zona es obligatorio y admite hasta 100 caracteres.");
        if (dto.MinimoCompra <= 0 || dto.MinimoCompra > MinimoMaximo || decimal.Round(dto.MinimoCompra, 2) != dto.MinimoCompra)
            throw new ValidationException("El mínimo de compra debe ser mayor a Q0.00, con hasta dos decimales y máximo Q99,999,999.99.");
        return (nombre, dto.MinimoCompra);
    }

    // Dos administradores pueden guardar el mismo nombre a la vez: la base decide.
    private async Task Guardar(CancellationToken ct)
    {
        try { await context.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        { throw new ZonaEntregaDuplicadaException(); }
    }
}
