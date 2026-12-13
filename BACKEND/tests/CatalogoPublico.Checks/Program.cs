using API_SISTEMA.Data;
using API_SISTEMA.Models;
using API_SISTEMA.Services.CatalogoPublico;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

await using var connection = new SqliteConnection("Data Source=:memory:");
await connection.OpenAsync();
var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
await using var db = new PublicDbContext(options);
await db.Database.EnsureCreatedAsync();
db.categorias.Add(new Categoria { IdCategoria = 1, nombreCategoria = "Bebidas", Estado = true });
db.Marcas.AddRange(
    new Marca { IdMarca = 1, Nombre = "Marca activa", IdCategoria = 1, Estado = true },
    new Marca { IdMarca = 2, Nombre = "Marca inactiva", IdCategoria = 1, Estado = false },
    new Marca { IdMarca = 3, Nombre = "Marca vacía", IdCategoria = 1, Estado = true });
db.presentaciones.AddRange(
    new Presentacion { IdPresentacion = 1, Descripcion = "Unidad", Estado = true },
    new Presentacion { IdPresentacion = 2, Descripcion = "Caja", Estado = true },
    new Presentacion { IdPresentacion = 3, Descripcion = "Oculta", Estado = false });
db.productos.AddRange(
    new Productos { IdProducto = 1, Nombre = "Agua", IdMarca = 1, Stock = 5 },
    new Productos { IdProducto = 2, Nombre = "Jugo", IdMarca = 1, Stock = 0 },
    new Productos { IdProducto = 3, Nombre = "Sin presentaciones públicas", IdMarca = 1, Stock = 20 });
db.producto_presentaciones.AddRange(
    new ProductoPresentacion { id_producto_presentacion = 1, id_producto = 1, IdPresentacion = 1, estado = true, unidades_equivalentes = 1, precio = 5 },
    new ProductoPresentacion { id_producto_presentacion = 2, id_producto = 1, IdPresentacion = 2, estado = true, unidades_equivalentes = 12, precio = 50 },
    new ProductoPresentacion { id_producto_presentacion = 3, id_producto = 1, IdPresentacion = 3, estado = true, unidades_equivalentes = 1, precio = 2 },
    new ProductoPresentacion { id_producto_presentacion = 4, id_producto = 2, IdPresentacion = 1, estado = true, unidades_equivalentes = 1, precio = 6 },
    new ProductoPresentacion { id_producto_presentacion = 5, id_producto = 3, IdPresentacion = 1, estado = false, unidades_equivalentes = 1, precio = 6 });
await db.SaveChangesAsync();
var service = new CatalogoPublicoService(db);
var passed = 0;
void Check(bool condition, string message)
{
    if (!condition) throw new Exception(message);
    Console.WriteLine("OK: " + message);
    passed++;
}
var first = await service.ListarProductosPorMarca(1, 1, 1);
Check(first is { HayMas: true } && first.Productos.Single().Nombre == "Agua", "Paginación ordenada y siguiente página");
Check(first!.Productos.Single().Marca == "Marca activa", "Producto incluye el nombre de su marca");
var presentations = first!.Productos.Single().Presentaciones;
Check(presentations.Count == 2 && presentations[0].Disponible && !presentations[1].Disponible,
    "Presentaciones activas y disponibilidad por equivalencia");
Check(presentations[0].Precio == 5 && presentations[1].Precio == 50, "Precios de venta por presentación");
var second = await service.ListarProductosPorMarca(1, 2, 1);
Check(second is { HayMas: false } && second.Productos.Single().Nombre == "Jugo" &&
    !second.Productos.Single().Presentaciones.Single().Disponible, "Agotados visibles y presentaciones inactivas excluidas");
Check((await service.ListarProductosPorMarca(3))!.Productos.Count == 0, "Marca activa sin productos devuelve lista vacía");
Check(await service.ListarProductosPorMarca(2) is null && await service.ListarProductosPorMarca(999) is null,
    "Marcas inactivas o inexistentes no disponibles");
Check((await service.ListarCategorias()).Single().Marcas.SequenceEqual(["Marca activa", "Marca vacía"]),
    "Categorías incluyen solo los nombres de sus marcas activas, en orden");
// (Esta base de prueba no incluye la tabla de surtidos; solo se comprueba la validación.)
try { await service.ListarSurtidos(0); throw new Exception("Aceptó página de surtidos inválida"); }
catch (ArgumentOutOfRangeException) { Check(true, "Apartado de surtidos rechaza página inválida"); }
var marcasCategoria = (await service.ListarMarcasPorCategoria(1))!;
Check(marcasCategoria.Single(m => m.IdMarca == 1).Productos.SequenceEqual(["Agua", "Jugo"]) &&
    marcasCategoria.Single(m => m.IdMarca == 3).Productos.Count == 0,
    "Marcas incluyen de ejemplo solo productos visibles, los de nombre más corto primero");
Check((await service.BuscarProductos("  AGU ")).Productos.Select(p => p.Nombre).SequenceEqual(["Agua"]),
    "Búsqueda por parte del nombre sin distinguir mayúsculas");
Check((await service.BuscarProductos("activa jugo")).Productos.Single().Nombre == "Jugo",
    "Búsqueda exige todas las palabras y considera el nombre de la marca");
var buscada = await service.BuscarProductos("marca", 1, 1);
Check(buscada.HayMas && buscada.Productos.Single().Nombre == "Agua" &&
    (await service.BuscarProductos("marca", 2, 1)) is { HayMas: false } segunda && segunda.Productos.Single().Nombre == "Jugo",
    "Búsqueda paginada y ordenada por nombre");
Check((await service.BuscarProductos("presentaciones")).Productos.Count == 0,
    "Búsqueda excluye productos sin presentaciones públicas");
Check((await service.BuscarProductos("agua")).Productos.Single().Presentaciones.Count == 2,
    "Búsqueda devuelve solo las presentaciones públicas");
foreach (var invalido in new[] { "", " a ", new string('x', 101), "a b c d e f g" })
{
    try { await service.BuscarProductos(invalido); throw new Exception("Aceptó búsqueda inválida: " + invalido); }
    catch (ArgumentException ex) when (ex is not ArgumentOutOfRangeException) { }
}
Check(true, "Búsqueda rechaza textos vacíos, muy cortos, muy largos o con demasiadas palabras");
var catalogoIA = new API_SISTEMA.Services.IA.CatalogoIAService(db);
using (var datos = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarProductosPorCategoria("Bebidas", default)))
{
    var productos = datos.RootElement.GetProperty("productos").EnumerateArray().ToArray();
    Check(productos.Length == 1 && productos[0].GetProperty("nombre").GetString() == "Agua" &&
        productos[0].GetProperty("presentacion").GetString() == "Unidad",
        "Productos por categoría excluye agotados, cajas sin stock suficiente y presentaciones inactivas");
}
using (var datos = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarProductosPorCategoria("Limpieza", default)))
    Check(datos.RootElement.GetProperty("productos").GetArrayLength() == 0,
        "Productos por categoría no mezcla categorías que no coinciden");
using (var datosIA = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarProductos("Agua", default)))
{
    var opciones = datosIA.RootElement.GetProperty("productos").EnumerateArray().ToArray();
    Check(opciones.Length == 2 && opciones[0].GetProperty("disponible").GetBoolean() &&
        !opciones[1].GetProperty("disponible").GetBoolean(), "IA distingue unidad disponible de caja agotada");
}
(await db.productos.SingleAsync(p => p.IdProducto == 1)).Stock = 0;
await db.SaveChangesAsync();
using (var datosIA = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarProductos("Agua", default)))
    Check(datosIA.RootElement.GetProperty("productos").EnumerateArray().All(p =>
        !p.GetProperty("disponible").GetBoolean() && p.GetProperty("presentacionesDisponibles").GetInt32() == 0),
        "IA recibe agotado en todas las presentaciones con stock cero");
(await db.categorias.SingleAsync()).Estado = false;
using (var marcasIA = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarMarcasPorCategoria("Bebidas", default)))
{
    var marcas = marcasIA.RootElement.GetProperty("categorias").EnumerateArray().Single().GetProperty("marcas");
    Check(marcas.GetArrayLength() == 2 && marcas.EnumerateArray().All(m => m.GetString() != "Marca inactiva"),
        "Consulta IA de categoría devuelve solo sus marcas activas");
}
await db.SaveChangesAsync();
using (var marcasIA = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarMarcasPorCategoria("Bebidas", default)))
    Check(marcasIA.RootElement.GetProperty("categorias").GetArrayLength() == 0, "Consulta IA excluye categoría inactiva");
using (var datos = System.Text.Json.JsonDocument.Parse(await catalogoIA.BuscarProductosPorCategoria("Bebidas", default)))
    Check(datos.RootElement.GetProperty("productos").GetArrayLength() == 0,
        "Productos por categoría excluye categorías inactivas");
Check(await service.ListarProductosPorMarca(1) is null, "Categoría inactiva bloquea productos de sus marcas");
Check((await service.BuscarProductos("agua")).Productos.Count == 0, "Búsqueda excluye productos de categorías inactivas");
try { await service.ListarProductosPorMarca(1, 0); throw new Exception("Aceptó página inválida"); }
catch (ArgumentOutOfRangeException) { Check(true, "Página inválida rechazada"); }

var contactos = ContactoCatalogo.Leer(new ContactoCatalogoOptions {
    Numeros = " Ventas:3264 3544 ; 55551234;Malo:123;Ventas otra vez:+502 3264-3544;Internacional:+1 202 555 0123",
    Mensaje = "  Hola, vengo del catálogo.  " });
Check(contactos.Contactos.Select(c => (c.Etiqueta, c.Numero, c.Mostrar)).SequenceEqual(new[] {
    ("Ventas", "50232643544", "3264 3544"), ("WhatsApp", "50255551234", "5555 1234"), ("Internacional", "12025550123", "+12025550123") }),
    "Contactos del catálogo: normaliza, omite inválidos y repetidos");
Check(contactos.Mensaje == "Hola, vengo del catálogo.", "Mensaje del contacto sin espacios sobrantes");
var vacio = ContactoCatalogo.Leer(new ContactoCatalogoOptions());
Check(vacio.Contactos.Count == 0 && vacio.Mensaje is null, "Sin configuración no hay contactos ni mensaje");
Check(ContactoCatalogo.Leer(new ContactoCatalogoOptions { Numeros = string.Join(';', Enumerable.Range(0, 9).Select(i => $"N{i}:5555 12{i}0")) }).Contactos.Count == 5,
    "Máximo cinco contactos");
Console.WriteLine($"{passed} comprobaciones aprobadas, con base temporal.");

sealed class PublicDbContext(DbContextOptions<SistemaDbContext> options) : SistemaDbContext(options)
{
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        var keep = new[] { typeof(Productos), typeof(Marca), typeof(Categoria), typeof(ProductoPresentacion), typeof(Presentacion) };
        foreach (var entity in builder.Model.GetEntityTypes().ToArray())
            if (!keep.Contains(entity.ClrType)) builder.Ignore(entity.ClrType);
        builder.Entity<Productos>().Ignore(p => p.DetalleVentas).Ignore(p => p.ProductoPrecios);
        // Estos fixtures incluyen presentaciones históricas inválidas para probar su filtrado.
        foreach (var constraint in builder.Entity<ProductoPresentacion>().Metadata.GetCheckConstraints().ToArray())
            builder.Entity<ProductoPresentacion>().Metadata.RemoveCheckConstraint(constraint.Name);
    }
}
