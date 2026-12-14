using System.Data;
using API_SISTEMA.Data;
using API_SISTEMA.Models;
using API_SISTEMA.Security;
using API_SISTEMA.Services.Auditoria;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.PedidosCatalogo;

// Rechaza un pedido pendiente del catálogo: sale de la lista de pendientes pero queda guardado como
// "Rechazado" (no se borra). El pedido no reserva inventario, así que no hay existencias que devolver.
public sealed class RechazarPedidoCatalogoService(SistemaDbContext context, ContextoPeticion peticion,
    CatalogoAuditoriaService auditoria)
{
    public async Task Rechazar(int idPedido, CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();
        if (idPedido <= 0) throw new KeyNotFoundException("El pedido no existe.");
        var idUsuario = peticion.IdUsuario ?? throw new UnauthorizedAccessException("Usuario no identificado.");
        if (!await context.usuarios.AnyAsync(u => u.id_usuario == idUsuario && u.estado && u.rol.estado && u.rol.nombre == Roles.Administrador, ct))
            throw new UnauthorizedAccessException("Solo un administrador puede rechazar pedidos.");

        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        var pedido = await context.PedidosCatalogo.SingleOrDefaultAsync(p => p.IdPedido == idPedido, ct)
            ?? throw new KeyNotFoundException("El pedido no existe.");
        // Reintento después de una respuesta perdida: ya quedó rechazado, no es un error.
        if (pedido.Estado == EstadoPedidoCatalogo.Rechazado) return;
        if (pedido.Estado != EstadoPedidoCatalogo.Pendiente)
            throw new PedidoCatalogoEdicionConflictoException(pedido.Estado == EstadoPedidoCatalogo.ConvertidoAVenta
                ? "El pedido ya fue convertido en venta; no se puede rechazar."
                : "Solo se pueden rechazar pedidos pendientes.");

        pedido.Estado = EstadoPedidoCatalogo.Rechazado;
        await auditoria.Agregar("PEDIDO_RECHAZADO", "pedido_catalogo", idPedido,
            new Dictionary<string, object?> { ["estado"] = nameof(EstadoPedidoCatalogo.Pendiente) },
            new Dictionary<string, object?> { ["estado"] = nameof(EstadoPedidoCatalogo.Rechazado) }, ct);
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
