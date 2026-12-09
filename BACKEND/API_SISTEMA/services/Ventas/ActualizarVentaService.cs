using System.ComponentModel.DataAnnotations;
using System.Data;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Ventas;
using API_SISTEMA.Models;
using API_SISTEMA.Services.Caja;
using API_SISTEMA.Utilidades;
using Microsoft.EntityFrameworkCore;

namespace API_SISTEMA.Services.Ventas;

public class ActualizarVentaService(SistemaDbContext context)
{
    private async Task<string?> Bloqueo(API_SISTEMA.Models.Ventas venta, CancellationToken ct)
    {
        if (venta.monto_pagado > 0 || await context.pagos.AnyAsync(p => p.id_venta == venta.id_ventas && p.monto > 0, ct))
            return "No puedes editar esta venta porque ya tiene un pago inicial o abonos registrados.";
        if (await context.DocumentosFel.AnyAsync(d => d.id_venta == venta.id_ventas, ct))
            return "No puedes editar esta venta porque tiene un documento FEL registrado. Revisa su certificación.";
        return null;
    }

    public async Task<EdicionVentaDto> Consultar(int idVenta, int idUsuario, CancellationToken ct = default)
    {
        await AccesoVenta.Validar(context, idVenta, idUsuario, ct);
        var permisos = new API_SISTEMA.Services.Permisos.PermisoUsuarioService(context);
        if (!await permisos.TienePermiso(idUsuario, API_SISTEMA.Utilidades.Permisos.Vender))
            throw new UnauthorizedAccessException("No tienes permiso para editar ventas.");
        var venta = await context.ventas.AsNoTracking().Include(v => v.DetalleVentas).ThenInclude(d => d.ComponentesSurtido)
            .SingleAsync(v => v.id_ventas == idVenta, ct);
        var bloqueo = await Bloqueo(venta, ct);
        return new(idVenta, venta.id_cliente, venta.observacion, venta.tipo_identificacion_receptor,
            venta.identificacion_receptor, venta.nombre_receptor, bloqueo is null, bloqueo,
            venta.DetalleVentas.OrderBy(d => d.id_detalle_venta).Select(d => new LineaEdicionVenta(d.id_producto, d.id_surtido,
                d.id_producto_presentacion, d.cantidad, d.descuento ?? 0, d.unidades_descontadas,
                d.ComponentesSurtido.Select(c => new ComponenteSurtidoVentaDto { id_producto = c.IdProducto, cantidad = c.Cantidad }).ToList())).ToList());
    }

    public async Task ModificarVenta(int idVenta, ModificarVentaDto dto, int idUsuario, CancellationToken ct = default)
    {
        if (dto is null || dto.id_cliente <= 0) throw new ValidationException("Selecciona un cliente válido.");
        var lineas = dto.detalles?.Cast<CrearDetalleVentaDto>().ToArray();
        CalcularDetallesVentaService.Validar(lineas);
        VentaReglas.Texto(dto.observacion, 100, "la observación");
        var permisos = new API_SISTEMA.Services.Permisos.PermisoUsuarioService(context);
        if (!await permisos.TienePermiso(idUsuario, API_SISTEMA.Utilidades.Permisos.Vender)) throw new UnauthorizedAccessException("No tienes permiso para vender.");
        await using var tx = await context.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
        await AccesoVenta.Validar(context, idVenta, idUsuario, ct);
        await CajaSesionActual.ParaOperacion(context, ct);
        // El bloqueo de fila también lo usa la certificación; comprobar antes de restaurar inventario.
        await context.ventas.Where(v => v.id_ventas == idVenta).ExecuteUpdateAsync(s => s.SetProperty(v => v.total, v => v.total), ct);
        var venta = await context.ventas.Include(v => v.DetalleVentas).ThenInclude(d => d.ComponentesSurtido).SingleOrDefaultAsync(v => v.id_ventas == idVenta, ct)
            ?? throw new KeyNotFoundException("La venta no existe.");
        if (await Bloqueo(venta, ct) is { } bloqueo) throw new VentaConflictoException(bloqueo);
        if (!await context.cliente.AnyAsync(c => c.id_cliente == dto.id_cliente, ct)) throw new ValidationException("El cliente no existe.");
        // Nunca reconstruir unidades históricas usando una presentación que pudo cambiar.
        if (venta.DetalleVentas.Any(d => d.unidades_descontadas <= 0 || d.precio <= 0 || d.costo_unitario_venta is null))
            throw new VentaConflictoException("Esta venta histórica no tiene el detalle original completo. Requiere revisión antes de modificarla.");
        var restaurar = venta.DetalleVentas.SelectMany(d => d.id_producto is int producto
            ? new[] { (Id: producto, Cantidad: d.unidades_descontadas) }
            : d.ComponentesSurtido.Select(c => (Id: c.IdProducto, Cantidad: c.Cantidad))).ToArray();
        if (venta.DetalleVentas.Any(d => d.id_surtido.HasValue &&
            (d.ComponentesSurtido.Count == 0 || d.ComponentesSurtido.Sum(c => (long)c.Cantidad) != d.unidades_descontadas)))
            throw new VentaConflictoException("La composición histórica del surtido está incompleta.");
        var ids = restaurar.Select(c => c.Id).Distinct().ToArray();
        var productos = await context.productos.Where(p => ids.Contains(p.IdProducto)).ToDictionaryAsync(p => p.IdProducto, ct);
       
        foreach (var grupo in restaurar.GroupBy(c => c.Id))
        {
            if (!productos.TryGetValue(grupo.Key, out var p) || p.Stock is null) throw new ValidationException("El inventario requiere revisión.");
            var stock = p.Stock.Value + grupo.Sum(c => (long)c.Cantidad);
            if (stock > int.MaxValue) throw new ValidationException("El inventario excede el límite permitido.");
            p.Stock = (int)stock;
        }
        var nuevos = await new CalcularDetallesVentaService(context).Calcular(lineas!, ct);
        var total = nuevos.Sum(d => d.subtotal);
        var receptorFiscal = ReceptorVentaReglas.ValidarOpcional(dto.tipo_identificacion_receptor, dto.identificacion_receptor, dto.nombre_receptor, total);
        var descuento = nuevos.Sum(d => d.descuento ?? 0m);
        VentaReglas.Monto(total, false); VentaReglas.Monto(total + descuento);
        var pagado = await context.pagos.Where(p => p.id_venta == idVenta).SumAsync(p => (decimal?)p.monto, ct) ?? 0m;
        if (pagado > total) throw new VentaConflictoException("El nuevo total no puede ser menor a lo ya pagado.");
        context.DetalleVentaSurtidos.RemoveRange(venta.DetalleVentas.SelectMany(d => d.ComponentesSurtido));
        context.detalle_Ventas.RemoveRange(venta.DetalleVentas);
        venta.DetalleVentas = nuevos;
        venta.id_cliente = dto.id_cliente; venta.subtotal = total + descuento; venta.descuento = descuento;
        if (receptorFiscal is not null)
        {
            venta.tipo_identificacion_receptor = receptorFiscal.Tipo;
            venta.identificacion_receptor = receptorFiscal.Identificacion;
            venta.nombre_receptor = receptorFiscal.Nombre;
        }
        venta.total = total; venta.ganancia_total = nuevos.Sum(d => d.ganancia); venta.monto_pagado = pagado;
        venta.impuesto = nuevos.Sum(d => d.impuesto ?? 0m);
        venta.saldo_pendiente = total - pagado; venta.id_estado_venta = total == pagado ? 1 : 2; venta.observacion = dto.observacion?.Trim();
        // Compara contra la existencia previa a la edición: solo avisa por productos cuyo stock cambió.
        await API_SISTEMA.Services.Notificaciones.GenerarNotificacionesStock.Preparar(context, RelojNegocio.Ahora(), ct);
        await context.SaveChangesAsync(ct); await tx.CommitAsync(ct);
    }
}
