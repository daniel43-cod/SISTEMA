using System.Security.Claims;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Compras;
using API_SISTEMA.Dtos.Notificaciones;
using API_SISTEMA.Models;
using API_SISTEMA.Security;
using API_SISTEMA.Services.Auditoria;
using API_SISTEMA.Services.Compras;
using API_SISTEMA.Services.MovimientoCaja;
using API_SISTEMA.Services.Notificaciones;
using API_SISTEMA.Services.Productos;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

try { await Run(); } catch (Exception e) { Console.Error.WriteLine(e); Environment.ExitCode = 1; }

// Requiere una base sistema_checks vacía en el clúster temporal (puerto 55438).
static async Task Run()
{
    var cs = Environment.GetEnvironmentVariable("POSTGRES_TEST_CONNECTION") ?? throw new Exception("Falta conexión de pruebas.");
    var target = new NpgsqlConnectionStringBuilder(cs);
    if (target.Host != "127.0.0.1" || target.Port != 55438 || target.Database != "sistema_checks") throw new Exception("Solo se permite la base aislada de pruebas.");
    var options = new DbContextOptionsBuilder<SistemaDbContext>().UseNpgsql(cs, p => p.SetPostgresVersion(18, 0)).Options;
    await using var db = new SistemaDbContext(options);
    var passed = 0;
    void Check(bool ok, string name) { if (!ok) throw new Exception("FALLO: " + name); passed++; Console.WriteLine("OK " + name); }
    await db.Database.MigrateAsync();
    Check(!db.Database.HasPendingModelChanges(), "La migración coincide con el modelo");
    if (await db.usuarios.AnyAsync()) throw new Exception("La base temporal debe estar vacía de usuarios.");
    await db.Database.ExecuteSqlRawAsync(await File.ReadAllTextAsync("docs/sql/datos-iniciales.sql"));

    var rolAdmin = await db.rols.Where(r => r.nombre == Roles.Administrador).Select(r => r.id_rol).SingleAsync();
    var rolVendedor = await db.rols.Where(r => r.nombre == Roles.Vendedor).Select(r => r.id_rol).SingleAsync();
    Usuario Nuevo(string nombre, int rol, string telefono, bool activo = true) => new() { id_rol = rol, nombre = nombre, apellido = "Prueba",
        usuario = nombre, telefono = telefono, password = "x", estado = activo, fecha_Creacion = RelojNegocio.Ahora() };
    Usuario yo = Nuevo("yo", rolAdmin, "1"), ana = Nuevo("ana", rolAdmin, "2"), vendedor = Nuevo("vendedor", rolVendedor, "3"), inactivo = Nuevo("inactivo", rolAdmin, "4", false);
    db.usuarios.AddRange(yo, ana, vendedor, inactivo);
    var caja = new Caja { nombre_caja = "Prueba", estado = true }; db.caja.Add(caja);
    var proveedor = new Proveedores { nombre = "Proveedor", telefono = "5", fecha_creacion = RelojNegocio.Ahora() }; db.proveedores.Add(proveedor);
    var unidad = new Presentacion { Descripcion = "Unidad", Estado = true }; var fardo = new Presentacion { Descripcion = "Fardo", Estado = true };
    db.presentaciones.AddRange(unidad, fardo);
    var categoria = new Categoria { nombreCategoria = "Bebidas", Estado = true, FechaCreacion = RelojNegocio.Ahora() };
    db.categorias.Add(categoria); await db.SaveChangesAsync();
    var marca = new Marca { Nombre = "Coca", Estado = true, IdCategoria = categoria.IdCategoria }; db.Marcas.Add(marca);
    db.sesioncaja.Add(new SesionCaja { id_caja = caja.id_caja, id_usuario_apertura = yo.id_usuario, fecha_apertura = RelojNegocio.Ahora(), monto_inicial = 1000 });
    await db.SaveChangesAsync();
    Productos Producto(string nombre) => new() { Nombre = nombre, CodigoBarra = nombre.Replace(" ", ""), IdMarca = marca.IdMarca, Stock = 0, StockMinimo = 0, PrecioPromedioCompra = 0, FechaCreacion = RelojNegocio.Ahora() };
    Productos coca = Producto("Coca 2.5"), agua = Producto("Agua"), capy = Producto("Capy");
    db.productos.AddRange(coca, agua, capy); await db.SaveChangesAsync();
    var pUnidad = new ProductoPresentacion { id_producto = coca.IdProducto, IdPresentacion = unidad.IdPresentacion, unidades_equivalentes = 1, precio = 18m, estado = true };
    var pFardo = new ProductoPresentacion { id_producto = coca.IdProducto, IdPresentacion = fardo.IdPresentacion, unidades_equivalentes = 6, precio = 90.5m, estado = true };
    // Capy: el fardo queda bajo el costo desde la primera compra (48 u. a Q40 con costo Q0.9236 por unidad).
    var pCapy = new ProductoPresentacion { id_producto = capy.IdProducto, IdPresentacion = fardo.IdPresentacion, unidades_equivalentes = 48, precio = 40m, estado = true };
    db.producto_presentaciones.AddRange(pUnidad, pFardo, pCapy);
    var surtido = new Surtido { Nombre = "Surtido gaseosas", IdMarca = marca.IdMarca };
    db.Surtidos.Add(surtido); await db.SaveChangesAsync();
    db.SurtidoProductos.Add(new SurtidoProducto { IdSurtido = surtido.IdSurtido, IdProducto = coca.IdProducto }); await db.SaveChangesAsync();

    RegistroComprasDto Dto(int cantidad, decimal total, int? producto = null) => new() { id_operacion = Guid.NewGuid(), id_proveedor = proveedor.id_proveedor,
        detalle_compra = [new() { id_producto = producto ?? coca.IdProducto, cantidad = cantidad, precio = total }] };
    async Task<int> Guardar(RegistroComprasDto dto) { await using var c = new SistemaDbContext(options); return (await new CrearCompraService(c, new MovimientoCajaService(c)).CrearCompra(dto, yo.id_usuario)).IdCompra; }
    Task<int> Comprar(int cantidad, decimal total, int? producto = null) => Guardar(Dto(cantidad, total, producto));
    async Task<List<NotificacionCostoDto>> Ver(Usuario u) { await using var c = new SistemaDbContext(options); return await new NotificacionCostoService(c).Listar(u.id_usuario); }
    async Task Eliminar(Usuario u, NotificacionCostoDto n) { await using var c = new SistemaDbContext(options); await new NotificacionCostoService(c).Eliminar(u.id_usuario, n.IdNotificacion, n.IdCompra); }
    var entorno = WebApplication.CreateBuilder().Environment;
    var http = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, yo.id_usuario.ToString())], "checks")) };
    async Task Editar(decimal precioUnidad, string nombre = "Coca 2.5", decimal precioFardo = 90.5m)
    {
        await using var c = new SistemaDbContext(options);
        var auditoria = new ProductoAuditoriaService(new CatalogoAuditoriaService(c, new ContextoPeticion(new HttpContextAccessor { HttpContext = http })));
        await new ProductoActualizarService(c, new ProductoImagenService(entorno, NullLogger<ProductoImagenService>.Instance), auditoria)
            .ActualizarProducto(coca.IdProducto, new() { codigo_barra = "Coca2.5", nombre = nombre, IdMarca = marca.IdMarca, stock_minimo = 0, presentaciones = [
                new() { id_producto_presentacion = pUnidad.id_producto_presentacion, id_presentacion = unidad.IdPresentacion, unidades_equivalentes = 1, precio = precioUnidad, estado = true },
                new() { id_producto_presentacion = pFardo.id_producto_presentacion, id_presentacion = fardo.IdPresentacion, unidades_equivalentes = 6, precio = precioFardo, estado = true }] });
    }

    await Comprar(10, 150m);
    Check((await Ver(yo)).Count == 0, "La primera compra sin precios bajo el costo no genera aviso");
    await Comprar(20, 300m);
    Check((await Ver(yo)).Count == 0, "Mismo costo con otra cantidad no genera aviso");
    await Comprar(3, 45.02m);
    var centavos = await Ver(yo);
    Check(centavos.Count == 1 && centavos[0].CostoAnterior == 15m && centavos[0].CostoNuevo == 15.006667m, "Un cambio de centavos en el total también avisa");
    await Comprar(5, 75m);
    Check((await Ver(yo)).Count == 0, "Si el costo vuelve al de partida, el aviso se quita");

    var sube = Dto(10, 155m); var idSube = await Guardar(sube);
    var aviso = (await Ver(yo)).Single();
    Check(aviso.Producto == "Coca 2.5" && aviso.CostoAnterior == 15m && aviso.CostoNuevo == 15.5m && aviso.IdCompra == idSube, "Subida de 15 a 15.5");
    Check((await Ver(ana)).Count == 1, "Cada administrador activo recibe su aviso");
    Check(await db.NotificacionesCosto.CountAsync() == 2, "Vendedor y administrador inactivo no reciben avisos");
    Check(aviso.Precios.Count == 2 && !aviso.Precios[0].BajoCosto && aviso.Precios[1] is { Unidades: 6, BajoCosto: true }, "Marca solo la presentación que no supera el costo promedio");
    Check(aviso.Surtidos.SequenceEqual(["Surtido gaseosas"]), "Indica el surtido que contiene el producto");
    Check(await Guardar(sube) == idSube && await db.NotificacionesCosto.CountAsync() == 2, "Reintentar la misma compra no duplica avisos");

    var visto = aviso;
    await Comprar(10, 145m);
    aviso = (await Ver(yo)).Single();
    Check(aviso.CostoAnterior == 15m && aviso.CostoNuevo == 14.5m, "Otro cambio actualiza el mismo aviso desde el costo de partida");
    await Eliminar(yo, visto);
    Check((await Ver(yo)).Count == 1, "Eliminar una versión anterior no borra el cambio nuevo");
    await Eliminar(ana, aviso);
    Check((await Ver(yo)).Count == 1, "Un administrador no puede eliminar el aviso de otro");
    await Eliminar(yo, aviso);
    Check((await Ver(yo)).Count == 0 && (await Ver(ana)).Count == 1, "Eliminar quita solo el aviso propio");
    await Comprar(10, 150m);
    Check((await Ver(ana)).Count == 0, "Volver al costo de partida quita el aviso pendiente");
    Check((await Ver(yo)).Single() is { CostoAnterior: 14.5m, CostoNuevo: 15m }, "Después de eliminar, el siguiente cambio parte de la última compra");

    await Comprar(10, 160m);
    await Comprar(10, 50m, agua.IdProducto); await Comprar(10, 60m, agua.IdProducto);
    Check((await Ver(yo)).Count == 2 && (await Ver(ana)).Count == 2, "Avisos independientes por producto");
    await Editar(18m, "Coca 2.5 L");
    Check((await Ver(yo)).Count == 2, "Guardar otro dato sin cambiar precios conserva el aviso");
    await Editar(19m);
    Check((await Ver(yo)).Count == 2 && (await Ver(ana)).Count == 2, "Cambiar un precio con otra presentación aún bajo el costo conserva el aviso");
    await Editar(19m, precioFardo: 95m);
    Check((await Ver(yo)).Single().Producto == "Agua" && (await Ver(ana)).Single().Producto == "Agua", "Cambiar el precio quita el aviso de ese producto para todos");

    await Comprar(144, 133m, capy.IdProducto);
    var primera = (await Ver(yo)).Single(n => n.Producto == "Capy");
    Check(primera.CostoAnterior == primera.CostoNuevo && primera.CostoNuevo == 0.923611m && primera.Precios.Single() is { Unidades: 48, BajoCosto: true },
        "La primera compra avisa si deja precios bajo el costo");
    Check((await Ver(ana)).Any(n => n.Producto == "Capy"), "El aviso de precios bajo el costo llega a cada administrador");
    await Comprar(144, 133m, capy.IdProducto);
    Check((await Ver(yo)).Count(n => n.Producto == "Capy") == 1, "Mismo costo con precios bajo el costo conserva un solo aviso");

    var antes = await db.registroCompras.CountAsync();
    await db.Database.ExecuteSqlRawAsync("ALTER TABLE public.notificacion_costo ADD CONSTRAINT fallo_prueba CHECK (costo_nuevo < 100)");
    try { await Comprar(1, 500m); throw new Exception("Se esperaba un fallo"); } catch (DbUpdateException) { }
    finally { await db.Database.ExecuteSqlRawAsync("ALTER TABLE public.notificacion_costo DROP CONSTRAINT fallo_prueba"); }
    Check(await db.registroCompras.CountAsync() == antes, "Compra y avisos se guardan o revierten juntos");
    Console.WriteLine($"{passed} comprobaciones de avisos de costo aprobadas.");
}
