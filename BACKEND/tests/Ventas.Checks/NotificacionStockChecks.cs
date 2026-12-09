using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Notificaciones;
using API_SISTEMA.Dtos.Ventas;
using API_SISTEMA.Models;
using API_SISTEMA.Services.MovimientoCaja;
using API_SISTEMA.Services.Notificaciones;
using API_SISTEMA.Services.Permisos;
using API_SISTEMA.Services.Ventas;
using API_SISTEMA.Utilidades;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

// Avisos de stock bajo o agotado: se generan con ventas nuevas y ediciones de venta.
static class NotificacionStockChecks
{
    public static async Task Ejecutar(Action<bool, string> check)
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(); connection.CreateFunction<string, string>("btrim", s => s.Trim());
        var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
        const int vendedor = 1, admin = 2, otroAdmin = 3, adminInactivo = 4;
        const int conMinimo = 1, sinMinimo = 2, paraEditar = 3;
        await using (var db = new CheckDb(options))
        {
            await db.Database.EnsureCreatedAsync();
            db.rols.AddRange(new Rol { id_rol = 1, nombre = Roles.Vendedor, descripcion = "test", estado = true },
                new Rol { id_rol = 2, nombre = Roles.Administrador, descripcion = "test", estado = true });
            foreach (var (id, rol, activo) in new[] { (vendedor, 1, true), (admin, 2, true), (otroAdmin, 2, true), (adminInactivo, 2, false) })
                db.usuarios.Add(new Usuario { id_usuario = id, id_rol = rol, nombre = "Usuario", apellido = "Test", usuario = "stock" + id, telefono = "555" + id, estado = activo });
            db.tabla_Permisos.Add(new TablaPermiso { id_permiso = 1, nombre = "Vender", descripcion = "test", estado = true });
            db.rol_Permisocs.AddRange(new RolPermiso { id_rol = 1, id_permiso = 1 }, new RolPermiso { id_rol = 2, id_permiso = 1 });
            db.categorias.Add(new Categoria { IdCategoria = 1, nombreCategoria = "Test", Estado = true });
            db.Marcas.Add(new Marca { IdMarca = 1, IdCategoria = 1, Nombre = "Test", Estado = true });
            db.presentaciones.Add(new Presentacion { IdPresentacion = 1, Descripcion = "Unidad", Estado = true });
            foreach (var (id, stock, minimo) in new[] { (conMinimo, 10, (int?)5), (sinMinimo, 2, null), (paraEditar, 20, 10) })
            {
                db.productos.Add(new Productos { IdProducto = id, IdMarca = 1, Nombre = "Producto" + id, Stock = stock, StockMinimo = minimo, PrecioPromedioCompra = 1 });
                db.producto_presentaciones.Add(new ProductoPresentacion { id_producto_presentacion = id, id_producto = id, IdPresentacion = 1, unidades_equivalentes = 1, precio = 10, estado = true });
            }
            db.cliente.Add(new Cliente { id_cliente = 1, nombre = "Cliente", estado = true });
            db.estado_venta.AddRange(new EstadoVenta { id_estado_venta = 1, descripcion = "Pagada", estado = true }, new EstadoVenta { id_estado_venta = 2, descripcion = "Pendiente", estado = true });
            db.caja.Add(new Caja { id_caja = 1, nombre_caja = "Test", estado = true });
            db.sesioncaja.Add(new SesionCaja { id_sesion_caja = 1, id_caja = 1, id_usuario_apertura = admin, fecha_apertura = RelojNegocio.Ahora() });
            db.tipomovimientocaja.Add(new TipoMovimientoCaja { id_tipo_movimiento = TiposMovimientoCaja.Venta, nombre_movimiento = "Venta", naturaleza = "ENTRADA" });
            await db.SaveChangesAsync();
        }
        async Task<int> Vender(int producto, int cantidad)
        {
            await using var db = new CheckDb(options);
            return (await new CrearVentaService(db, new MovimientoCajaService(db), new PermisoUsuarioService(db)).CrearVenta(new()
            { id_operacion = Guid.NewGuid(), id_cliente = 1, detalles = [new() { id_producto = producto, id_producto_presentacion = producto, cantidad = cantidad }] }, vendedor)).id_ventas;
        }
        async Task Editar(int venta, int cantidad, string? observacion = null)
        {
            await using var db = new CheckDb(options);
            await new ActualizarVentaService(db).ModificarVenta(venta, new() { id_cliente = 1, observacion = observacion,
                detalles = [new() { id_producto = paraEditar, id_producto_presentacion = paraEditar, cantidad = cantidad }] }, vendedor);
        }
        async Task<List<NotificacionStockDto>> Ver(int usuario) { await using var db = new CheckDb(options); return await new NotificacionStockService(db).Listar(usuario); }
        async Task Eliminar(int usuario, NotificacionStockDto aviso, int? version = null)
        { await using var db = new CheckDb(options); await new NotificacionStockService(db).Eliminar(usuario, aviso.IdNotificacion, version ?? aviso.Version); }
        async Task<int> Total() { await using var db = new CheckDb(options); return await db.NotificacionesStock.CountAsync(); }

        await Vender(conMinimo, 4);
        check((await Ver(admin)).Count == 0, "Stock: arriba del mínimo no avisa");
        await Vender(conMinimo, 1);
        var aviso = (await Ver(admin)).SingleOrDefault();
        check(aviso is { IdProducto: conMinimo, Producto: "Producto1", Stock: 5, StockMinimo: 5, Agotado: false, Version: 1 }, "Stock: quedar igual al mínimo avisa");
        check((await Ver(otroAdmin)).Count == 1 && await Total() == 2, "Stock: avisa a cada administrador activo; no a vendedores ni administradores inactivos");
        check((await Ver(vendedor)).Count == 0 && (await Ver(adminInactivo)).Count == 0, "Stock: vendedor y administrador inactivo sin avisos");

        await Vender(conMinimo, 1);
        var visto = aviso!;
        aviso = (await Ver(admin)).Single();
        check(aviso is { Stock: 4, Version: 2, Agotado: false } && aviso.IdNotificacion == visto.IdNotificacion, "Stock: otra venta bajo el mínimo actualiza el mismo aviso");
        await Eliminar(admin, visto);
        check((await Ver(admin)).Count == 1, "Stock: eliminar una versión anterior no borra el cambio nuevo");
        await Eliminar(otroAdmin, aviso);
        check((await Ver(admin)).Count == 1, "Stock: un administrador no elimina el aviso de otro");
        await Eliminar(admin, aviso);
        check((await Ver(admin)).Count == 0 && (await Ver(otroAdmin)).Count == 1, "Stock: eliminar quita solo el aviso propio");

        await Vender(conMinimo, 1);
        check((await Ver(admin)).SingleOrDefault() is { Stock: 3, Version: 1 }, "Stock: después de eliminarlo, la siguiente venta bajo el mínimo vuelve a avisar");
        await Vender(conMinimo, 3);
        aviso = (await Ver(admin)).Single();
        check(aviso is { Stock: 0, Agotado: true, Version: 2 }, "Stock: llegar a 0 cambia el mismo aviso a agotado");
        check((await Ver(otroAdmin)).Single() is { Agotado: true, Version: 4 }, "Stock: el aviso no eliminado de otro administrador también pasa a agotado");

        await Vender(sinMinimo, 2);
        check((await Ver(admin)).All(a => a.IdProducto != sinMinimo), "Stock: sin mínimo configurado no avisa ni en 0");

        var venta = await Vender(paraEditar, 5);
        check((await Ver(admin)).All(a => a.IdProducto != paraEditar), "Stock: venta que deja 15 con mínimo 10 no avisa");
        await Editar(venta, 12);
        var editado = (await Ver(admin)).FirstOrDefault(a => a.IdProducto == paraEditar);
        check(editado is { Stock: 8, StockMinimo: 10, Version: 1 }, "Stock: editar una venta que deja el producto bajo el mínimo avisa");
        check((await Ver(admin))[0].IdProducto == paraEditar, "Stock: el aviso más reciente va primero");
        await Editar(venta, 12, "Solo cambia la observación");
        check((await Ver(admin)).Single(a => a.IdProducto == paraEditar).Version == 1, "Stock: editar sin cambiar existencias no vuelve a avisar");

        // Si la venta falla, el aviso tampoco se guarda.
        var antes = await Total();
        try { await Vender(paraEditar, 100); check(false, "Stock: venta sin existencias rechazada"); }
        catch (System.ComponentModel.DataAnnotations.ValidationException) { }
        check(await Total() == antes, "Stock: una venta rechazada no genera avisos");
    }
}
