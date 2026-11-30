using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Ventas;
using API_SISTEMA.Models;
using API_SISTEMA.Services.Ventas;
using API_SISTEMA.Services.MovimientoCaja;
using API_SISTEMA.Services.Permisos;
using API_SISTEMA.Utilidades;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using System.ComponentModel.DataAnnotations;

static class EdicionVentasChecks
{
    public static async Task Ejecutar(Action<bool, string> check)
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(); connection.CreateFunction<string, string>("btrim", s => s.Trim());
        var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
        await using (var db = new CheckDb(options))
        {
            await db.Database.EnsureCreatedAsync();
            db.rols.AddRange(new Rol { id_rol = 1, nombre = Roles.Vendedor, descripcion = "test", estado = true }, new Rol { id_rol = 2, nombre = Roles.Administrador, descripcion = "test", estado = true });
            for (var i = 1; i <= 4; i++) db.usuarios.Add(new Usuario { id_usuario = i, id_rol = i == 3 ? 2 : 1, nombre = "Usuario", apellido = "Test", usuario = "usuario" + i, telefono = "1234567" + i, estado = i != 4 });
            db.tabla_Permisos.Add(new TablaPermiso { id_permiso = 1, nombre = "Vender", descripcion = "test", estado = true });
            db.rol_Permisocs.AddRange(new RolPermiso { id_rol = 1, id_permiso = 1 }, new RolPermiso { id_rol = 2, id_permiso = 1 });
            db.categorias.Add(new Categoria { IdCategoria = 1, nombreCategoria = "Test", Estado = true });
            db.Marcas.Add(new Marca { IdMarca = 1, IdCategoria = 1, Nombre = "Test", Estado = true });
            db.presentaciones.Add(new Presentacion { IdPresentacion = 1, Descripcion = "Unidad", Estado = true });
            for (var i = 1; i <= 2; i++)
            {
                db.productos.Add(new Productos { IdProducto = i, IdMarca = 1, Nombre = "Producto" + i, Stock = 100, PrecioPromedioCompra = 1 });
                db.producto_presentaciones.Add(new ProductoPresentacion { id_producto_presentacion = i, id_producto = i, IdPresentacion = 1, unidades_equivalentes = 1, precio = 10, estado = true });
                db.cliente.Add(new Cliente { id_cliente = i, nombre = "Cliente" + i, estado = true });
            }
            db.estado_venta.AddRange(new EstadoVenta { id_estado_venta = 1, descripcion = "Pagada", estado = true }, new EstadoVenta { id_estado_venta = 2, descripcion = "Pendiente", estado = true });
            db.caja.Add(new Caja { id_caja = 1, nombre_caja = "Test", estado = true });
            db.sesioncaja.Add(new SesionCaja { id_sesion_caja = 1, id_caja = 1, id_usuario_apertura = 3, fecha_apertura = RelojNegocio.Ahora() });
            db.tipomovimientocaja.Add(new TipoMovimientoCaja { id_tipo_movimiento = TiposMovimientoCaja.Venta, nombre_movimiento = "Venta", naturaleza = "ENTRADA" });
            await db.SaveChangesAsync();
        }
        async Task<Ventas> Crear(decimal pago = 0)
        {
            await using var db = new CheckDb(options);
            return await new CrearVentaService(db, new MovimientoCajaService(db), new PermisoUsuarioService(db)).CrearVenta(new()
            { id_operacion = Guid.NewGuid(), id_cliente = 1, detalles = [new() { id_producto = 1, id_producto_presentacion = 1, cantidad = 2 }], pago = pago > 0 ? new() { monto = pago, metodo_pago = "EFECTIVO" } : null }, 1);
        }
        ModificarVentaDto Datos(int cantidad = 3) => new() { id_cliente = 2, observacion = "Editada", detalles = [new() { id_producto = 2, id_producto_presentacion = 2, cantidad = cantidad, descuento = 1 }] };
        async Task Rechazar<T>(int venta, int usuario, string name) where T : Exception
        {
            await using var db = new CheckDb(options);
            try { await new ActualizarVentaService(db).ModificarVenta(venta, Datos(), usuario); throw new Exception("Se aceptó " + name); }
            catch (T) { check(true, name); }
        }
        var editable = await Crear();
        await using (var db = new CheckDb(options))
        {
            var service = new ActualizarVentaService(db);
            var data = await service.Consultar(editable.id_ventas, 1);
            check(data.PuedeEditar && data.Detalles.Single().UnidadesDescontadas == 2, "Edición: sin pagos ni FEL habilitada y conserva unidades originales");
            await service.ModificarVenta(editable.id_ventas, Datos(), 1);
        }
        await using (var db = new CheckDb(options))
        {
            var sale = await db.ventas.Include(v => v.DetalleVentas).SingleAsync(v => v.id_ventas == editable.id_ventas);
            check(sale.id_cliente == 2 && sale.total == 29 && sale.saldo_pendiente == 29 && sale.monto_pagado == 0 && sale.DetalleVentas.Single().id_producto == 2,
                "Edición: vendedor modifica cliente, productos, cantidad y descuento sin crear pago");
            check((await db.productos.SingleAsync(p => p.IdProducto == 1)).Stock == 100 && (await db.productos.SingleAsync(p => p.IdProducto == 2)).Stock == 97, "Edición: restaura stock original y descuenta el nuevo");
            await new ActualizarVentaService(db).ModificarVenta(editable.id_ventas, Datos(4), 3);
            check((await db.ventas.SingleAsync(v => v.id_ventas == editable.id_ventas)).total == 39, "Edición: administrador modifica venta ajena");
        }
        await Rechazar<UnauthorizedAccessException>(editable.id_ventas, 2, "Edición: otro vendedor no puede modificarla");
        await Rechazar<UnauthorizedAccessException>(editable.id_ventas, 4, "Edición: usuario inactivo rechazado");
        await Rechazar<KeyNotFoundException>(int.MaxValue, 1, "Edición: venta inexistente rechazada");
        foreach (var monto in new[] { 1m, 20m })
        {
            var paid = await Crear(monto);
            await using (var db = new CheckDb(options)) check(!(await new ActualizarVentaService(db).Consultar(paid.id_ventas, 1)).PuedeEditar, "Edición: pago inicial parcial/completo bloquea consulta");
            await Rechazar<VentaConflictoException>(paid.id_ventas, 1, "Edición: pago inicial bloquea guardado");
        }
        var later = await Crear();
        await using (var db = new CheckDb(options))
        {
            db.pagos.Add(new Pagos { id_venta = later.id_ventas, id_usuario = 1, id_sesion_caja = 1, monto = 2, metodo_pago = "EFECTIVO", fecha_pago = RelojNegocio.Ahora() });
            await db.SaveChangesAsync();
        }
        await Rechazar<VentaConflictoException>(later.id_ventas, 1, "Edición: abono real bloquea aunque el monto acumulado esté desactualizado");
        foreach (var estado in new[] { "CERTIFICADA", "EN_PROCESO", "POR_CONFIRMAR", "PENDIENTE" })
        {
            var fel = await Crear();
            await using (var db = new CheckDb(options)) { db.DocumentosFel.Add(new DocumentoFel { id_venta = fel.id_ventas, id_usuario = 1, estado = estado, fecha_emision = DateTimeOffset.UtcNow,
                uuid = estado == "CERTIFICADA" ? Guid.NewGuid().ToString() : null, serie = estado == "CERTIFICADA" ? "SERIE" : null, numero = estado == "CERTIFICADA" ? "1" : null,
                xml_certificado = estado == "CERTIFICADA" ? "<fixture />" : null, fecha_certificacion = estado == "CERTIFICADA" ? DateTimeOffset.UtcNow : null }); await db.SaveChangesAsync(); }
            await Rechazar<VentaConflictoException>(fel.id_ventas, 1, "Edición: FEL " + estado + " bloquea guardado");
        }
        var failed = await Crear();
        int? stock;
        await using (var db = new CheckDb(options)) stock = (await db.productos.SingleAsync(p => p.IdProducto == 1)).Stock;
        await using (var db = new CheckDb(options))
        {
            try { await new ActualizarVentaService(db).ModificarVenta(failed.id_ventas, Datos(999999), 1); throw new Exception("Stock inválido permitido"); }
            catch (ValidationException) { check(true, "Edición: stock insuficiente rechazado"); }
        }
        await using (var db = new CheckDb(options)) check((await db.productos.SingleAsync(p => p.IdProducto == 1)).Stock == stock && (await db.ventas.SingleAsync(v => v.id_ventas == failed.id_ventas)).id_cliente == 1,
            "Edición: error revierte inventario y datos de venta");
        var agregar = await Crear();
        await using (var db = new CheckDb(options))
        {
            var cambio = new ModificarVentaDto { id_cliente = 1, detalles = [
                new() { id_producto = 1, id_producto_presentacion = 1, cantidad = 2 },
                new() { id_producto = 2, id_producto_presentacion = 2, cantidad = 1 }] };
            await new ActualizarVentaService(db).ModificarVenta(agregar.id_ventas, cambio, 1);
        }
        await using (var db = new CheckDb(options))
        {
            check(await db.detalle_Ventas.CountAsync(d => d.id_venta == agregar.id_ventas) == 2
                && (await db.ventas.SingleAsync(v => v.id_ventas == agregar.id_ventas)).total == 30,
                "Edición: agrega otro producto que no estaba en la venta");
            await new ActualizarVentaService(db).ModificarVenta(agregar.id_ventas, Datos(1), 1);
        }
        await using (var db = new CheckDb(options)) check(await db.detalle_Ventas.CountAsync(d => d.id_venta == agregar.id_ventas) == 1
            && (await db.detalle_Ventas.SingleAsync(d => d.id_venta == agregar.id_ventas)).id_producto == 2,
            "Edición: elimina un producto original y conserva solo el agregado");
    }
}
