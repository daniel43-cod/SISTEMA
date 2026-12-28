using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Models;
using API_SISTEMA.Services.Productos;
using API_SISTEMA.Services.Ventas;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

await using var connection = new SqliteConnection("Data Source=:memory:");
await connection.OpenAsync();
connection.CreateFunction<string, string>("btrim", s => s.Trim());
var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
await using var db = new InventoryDb(options);
await db.Database.EnsureCreatedAsync();
db.categorias.Add(new Categoria { IdCategoria = 1, nombreCategoria = "Bebidas", Estado = true });
db.Marcas.Add(new Marca { IdMarca = 1, IdCategoria = 1, Nombre = "Marca", Estado = true });
db.productos.AddRange(
    new Productos { IdProducto = 1, Nombre = "A", IdMarca = 1, Stock = 5, StockMinimo = 10, PrecioPromedioCompra = 100 },
    new Productos { IdProducto = 2, Nombre = "B", IdMarca = 1, Stock = 0, StockMinimo = 3, PrecioPromedioCompra = 10 },
    new Productos { IdProducto = 3, Nombre = "C", IdMarca = 1, Stock = 10, StockMinimo = 10, PrecioPromedioCompra = 4 },
    new Productos { IdProducto = 4, Nombre = "D", IdMarca = 1, Stock = 2, StockMinimo = null, PrecioPromedioCompra = 3 });
await db.SaveChangesAsync();
var service = new ProductoInventarioService(db);
void Check(bool ok, string name) { if (!ok) throw new Exception(name); Console.WriteLine("OK " + name); }
var first = await service.Listar(new() { TamanoPagina = 1 });
var next = await service.Listar(new() { TamanoPagina = 1, Pagina = 2 });
Check(first.Total == 4 && first.TotalProductos == 4 && first.ProductosStockBajo == 1 && first.ProductosAgotados == 1,
    "Resumen completo antes de paginar, sin inventar mínimos para productos sin umbral");
Check(first.ValorInventarioTotal == 546 && next.ValorInventarioTotal == 546 && first.Items.Single().ValorInventario == 500,
    "Denominador de participación incluye todas las páginas");
Check(first.Items.Single().StockMinimo == 10 && first.Items.Single().Categoria == "Bebidas", "Expone categoría y mínimo reales");
var low = await service.Listar(new() { EstadoStock = "bajo" });
Check(low.Total == 1 && low.ValorInventarioTotal == 500 && low.Items.Single().IdProducto == 1 && low.TotalProductos == 4,
    "Stock bajo excluye agotados y productos al mínimo; filtra antes de sumar");
var empty = await service.Listar(new() { EstadoStock = "agotado" });
Check(empty.Total == 1 && empty.Items.Single().IdProducto == 2 && empty.ValorInventarioTotal == 0, "Agotados con existencia cero");
var restock = await service.Listar(new() { EstadoStock = "reponer" });
Check(restock.Total == 2 && restock.Items.Select(i => i.IdProducto).Order().SequenceEqual(new[] { 1, 2 }) && restock.ValorInventarioTotal == 500,
    "Por reponer junta stock bajo y agotados, sin los que están al mínimo o arriba");
var filtered = await service.Listar(new() { Texto = "C", IdMarca = 1, IdCategoria = 1 });
Check(filtered.TotalProductos == 1 && filtered.ProductosStockBajo == 0 && filtered.ProductosAgotados == 0 && filtered.ValorInventarioTotal == 40,
    "Tarjetas y barras respetan búsqueda, categoría y marca");
try { await service.Listar(new() { EstadoStock = "inventado" }); throw new Exception("Filtro inválido aceptado"); }
catch (ValidationException) { Console.WriteLine("OK Rechaza estados inválidos"); }
var controller = new API_SISTEMA.Controllers.ProductosController(null!, null!, null!, null!,
    Microsoft.Extensions.Logging.Abstractions.NullLogger<API_SISTEMA.Controllers.ProductosController>.Instance);
foreach (var estado in new[] { "agotado", "bajo", "reponer" })
{
    var response = await controller.ListarInventario(service, estadoStock: estado);
    var result = (response.Result as Microsoft.AspNetCore.Mvc.OkObjectResult)?.Value as API_SISTEMA.Dtos.Productos.ProductoInventarioPaginaDto;
    Check(estado == "reponer" ? result?.Total == 2 : result?.Total == 1 && result.Items.Single().IdProducto == (estado == "agotado" ? 2 : 1),
        "Controlador recibe y reenvía estadoStock=" + estado);
}
var allResponse = await controller.ListarInventario(service);
Check(((allResponse.Result as Microsoft.AspNetCore.Mvc.OkObjectResult)?.Value as API_SISTEMA.Dtos.Productos.ProductoInventarioPaginaDto)?.Total == 4,
    "Controlador sin estadoStock conserva todos los productos");
var invalidResponse = await controller.ListarInventario(service, estadoStock: "invalido");
Check(invalidResponse.Result is Microsoft.AspNetCore.Mvc.BadRequestObjectResult, "Controlador rechaza un estado desconocido");

// Ventas para «sin movimiento», «último movimiento» y «más vendidos». Reloj fijo: 28/12/2026 12:00 (Guatemala).
var reloj = new FixedClock(new DateTimeOffset(2026, 12, 28, 18, 0, 0, TimeSpan.Zero));
db.rols.Add(new Rol { id_rol = 1, nombre = "ADMINISTRADOR", descripcion = "Prueba", estado = true });
db.usuarios.Add(new Usuario { id_usuario = 1, id_rol = 1, nombre = "Usuario", apellido = "Prueba", usuario = "prueba", telefono = "123", estado = true });
db.cliente.Add(new Cliente { id_cliente = 1, nombre = "Cliente", estado = true });
db.estado_venta.Add(new EstadoVenta { id_estado_venta = 1, descripcion = "Pagada", estado = true });
db.caja.Add(new Caja { id_caja = 1, nombre_caja = "Caja", estado = true });
db.sesioncaja.AddRange(new SesionCaja { id_sesion_caja = 1, id_caja = 1, id_usuario_apertura = 1, fecha_apertura = new DateTime(2026, 9, 1) },
    new SesionCaja { id_sesion_caja = 2, id_caja = 1, id_usuario_apertura = 1, fecha_apertura = new DateTime(2026, 12, 1) });
db.presentaciones.Add(new Presentacion { IdPresentacion = 1, Descripcion = "Unidad", Estado = true });
db.Surtidos.Add(new Surtido { IdSurtido = 1, IdMarca = 1, Nombre = "Surtido", Productos = [new() { IdProducto = 1 }, new() { IdProducto = 3 }] });
db.producto_presentaciones.AddRange(new ProductoPresentacion { id_producto_presentacion = 1, id_producto = 1, IdPresentacion = 1, unidades_equivalentes = 1, precio = 10, estado = true },
    new ProductoPresentacion { id_producto_presentacion = 2, id_producto = 2, IdPresentacion = 1, unidades_equivalentes = 1, precio = 10, estado = true },
    new ProductoPresentacion { id_producto_presentacion = 3, id_surtido = 1, IdPresentacion = 1, unidades_equivalentes = 6, precio = 30, estado = true });
API_SISTEMA.Models.Ventas Venta(int id, DateTime fecha, int sesion) => new() { id_ventas = id, fecha_venta = fecha, id_cliente = 1, id_usuario = 1, origen = "POS", id_estado_venta = 1, id_sesion_caja = sesion, subtotal = 0, total = 0 };
db.ventas.AddRange(Venta(1, new DateTime(2026, 10, 1), 1), Venta(2, new DateTime(2026, 12, 20), 2), Venta(3, new DateTime(2026, 12, 27), 2));
db.detalle_Ventas.AddRange(
    new DetalleVenta { id_detalle_venta = 1, id_venta = 1, id_producto = 2, cantidad = 3, precio = 10, subtotal = 30, id_producto_presentacion = 2, unidades_descontadas = 3 },
    new DetalleVenta { id_detalle_venta = 2, id_venta = 2, id_producto = 1, cantidad = 5, precio = 10, subtotal = 50, id_producto_presentacion = 1, unidades_descontadas = 5 },
    new DetalleVenta { id_detalle_venta = 3, id_venta = 3, id_surtido = 1, cantidad = 1, precio = 30, subtotal = 30, id_producto_presentacion = 3, unidades_descontadas = 6 });
db.DetalleVentaSurtidos.AddRange(new DetalleVentaSurtido { IdDetalleVenta = 3, IdProducto = 3, Cantidad = 4, CostoUnitarioVenta = 1 },
    new DetalleVentaSurtido { IdDetalleVenta = 3, IdProducto = 1, Cantidad = 2, CostoUnitarioVenta = 1 });
await db.SaveChangesAsync();
var withClock = new ProductoInventarioService(db, reloj);
var last = (await withClock.Listar(new() { TamanoPagina = 10 })).Items.ToDictionary(i => i.IdProducto, i => i.UltimaVenta);
Check(last[1] == new DateTime(2026, 12, 27) && last[2] == new DateTime(2026, 10, 1) && last[3] == new DateTime(2026, 12, 27) && last[4] is null,
    "Último movimiento: venta más reciente, directa o dentro de un surtido; null si nunca se vendió");
var still30 = await withClock.Listar(new() { DiasSinVenta = 30, TamanoPagina = 10 });
Check(still30.Items.Select(i => i.IdProducto).Order().SequenceEqual(new[] { 2, 4 }), "Sin movimiento 30 días: sin ventas recientes, incluye los nunca vendidos");
var still90 = await withClock.Listar(new() { DiasSinVenta = 90, TamanoPagina = 10 });
Check(still90.Items.Select(i => i.IdProducto).SequenceEqual(new[] { 4 }), "Sin movimiento 90 días: la venta de hace 88 días sí cuenta");
try { await withClock.Listar(new() { DiasSinVenta = 45 }); throw new Exception("Días inválidos aceptados"); }
catch (ValidationException) { Console.WriteLine("OK Rechaza días sin venta distintos de 30, 60 o 90"); }
var ranking = new ReporteProductosVendidosService(db, reloj);
var month = await ranking.PorMes(2026, 12, 50);
Check(month.Productos.Select(p => (p.IdProducto, p.Unidades, p.Monto)).SequenceEqual(new[] { (1, 7, 60m), (3, 4, 20m) }),
    "Más vendidos del mes: suma ventas directas y sabores de surtidos, con el monto repartido");
var session = await ranking.PorSesion(1, 10);
Check(session.Productos.Select(p => p.IdProducto).SequenceEqual(new[] { 2 }), "Más vendidos de una sesión: solo sus ventas");
var top1 = await ranking.PorSesion(2, 1);
Check(top1.Productos.Single().IdProducto == 1 && top1.Productos.Single().Nombre == "A", "Respeta el límite y trae el nombre");
Console.WriteLine("19 comprobaciones de inventario y más vendidos aprobadas; SQLite temporal.");
sealed class InventoryDb(DbContextOptions<SistemaDbContext> options) : SistemaDbContext(options)
{
    protected override void OnModelCreating(ModelBuilder b)
    {
        base.OnModelCreating(b);
        var keep = new HashSet<Type> { typeof(Productos), typeof(Marca), typeof(Categoria), typeof(ProductoPresentacion), typeof(Presentacion),
            typeof(Usuario), typeof(Rol), typeof(Cliente), typeof(API_SISTEMA.Models.Ventas), typeof(DetalleVenta), typeof(EstadoVenta),
            typeof(SesionCaja), typeof(Caja), typeof(Surtido), typeof(SurtidoProducto), typeof(DetalleVentaSurtido) };
        foreach (var e in b.Model.GetEntityTypes().ToArray())
            if (!keep.Contains(e.ClrType)) b.Ignore(e.ClrType);
    }
}
sealed class FixedClock(DateTimeOffset now) : TimeProvider { public override DateTimeOffset GetUtcNow() => now; }
