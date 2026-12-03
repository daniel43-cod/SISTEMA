using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text;
using API_SISTEMA.Controllers;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.Productos;
using API_SISTEMA.Models;
using API_SISTEMA.Services;
using API_SISTEMA.Services.Productos;
using API_SISTEMA.Services.Presentaciones;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;

// JWT de prueba; la validación de cuentas/credenciales se cubre en Auth.Checks.
const string key = "producto-consulta-tests-key-at-least-32-bytes";
await using var connection = new SqliteConnection("Data Source=:memory:");
await connection.OpenAsync();
var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
var builder = WebApplication.CreateBuilder();
builder.Logging.ClearProviders();
builder.WebHost.UseUrls("http://127.0.0.1:0");
builder.Services.AddScoped<SistemaDbContext>(_ => new CatalogoDbContext(options));
builder.Services.AddScoped<ProductoService>();
builder.Services.AddScoped<ProductoActualizarService>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<API_SISTEMA.Security.ContextoPeticion>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.CatalogoAuditoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.ProductoAuditoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.PresentacionAuditoriaService>();
builder.Services.AddSingleton<ProductoImagenService>();
builder.Services.AddScoped<ProductoBuscarAdminService>();
builder.Services.AddScoped<CrearPresentacionService>();
builder.Services.AddScoped<ListarPresentacionService>();
builder.Services.AddScoped<ActualizarPresentacionService>();
builder.Services.AddScoped<EstadoPresentacionService>();
builder.Services.AddScoped<API_SISTEMA.Services.Marca.EstadoMarcaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Marca.MarcaListarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.EstadoCategoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.CategoriaListarService>();
builder.Services.AddControllers().AddApplicationPart(typeof(ProductosController).Assembly).AddControllersAsServices();
builder.Services.AddTransient<MarcasController>(sp => new MarcasController(null!,
    sp.GetRequiredService<ILogger<MarcasController>>(),
    sp.GetRequiredService<API_SISTEMA.Services.Marca.MarcaListarService>(), null!));
builder.Services.AddTransient<CategoriaController>(sp => new CategoriaController(null!, null!,
    sp.GetRequiredService<ILogger<CategoriaController>>(), null!,
    sp.GetRequiredService<API_SISTEMA.Services.Categoria.CategoriaListarService>()));
builder.Services.AddTransient<ProductosController>(sp => new ProductosController(
    sp.GetRequiredService<ProductoService>(), null!, null!, null!,
    sp.GetRequiredService<ILogger<ProductosController>>()));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidateAudience = true, ValidateLifetime = true,
        ValidateIssuerSigningKey = true, ValidIssuer = "checks", ValidAudience = "checks",
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256], ClockSkew = TimeSpan.Zero
    };
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(o => o.AddPolicy<string, ProductoConsultaRateLimitPolicy>("consulta-productos"));
await using var app = builder.Build();
app.UseRouting(); app.UseAuthentication(); app.UseAuthorization(); app.UseRateLimiter(); app.MapControllers();
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<SistemaDbContext>();
    await db.Database.EnsureCreatedAsync();
    db.rols.Add(new Rol { id_rol = 1, nombre = "ADMINISTRADOR", descripcion = "Prueba", estado = true });
    db.usuarios.Add(new Usuario { id_usuario = 1, id_rol = 1, nombre = "Admin", apellido = "Prueba", usuario = "admin", telefono = "55551234", estado = true });
    var categoria = new Categoria { IdCategoria = 1, nombreCategoria = "Bebidas", Estado = true };
    var marca = new Marca { IdMarca = 1, Nombre = "Marca A", Estado = true, Categoria = categoria };
    var unidad = new Presentacion { IdPresentacion = 1, Descripcion = "Unidad", Estado = true };
    var caja = new Presentacion { IdPresentacion = 2, Descripcion = "Caja", Estado = true };
    var producto = new Productos { IdProducto = 1, Nombre = "Agua", CodigoBarra = "001", Marca = marca, Stock = 25, CostoUnitario = 777m };
    db.AddRange(categoria, marca, unidad, caja, producto,
        new Productos { IdProducto = 2, Nombre = "Agua 2", CodigoBarra = "002", Marca = marca, Stock = null },
        new ProductoPresentacion { id_producto_presentacion = 1, Producto = producto, Presentacion = unidad, estado = true, unidades_equivalentes = 1, precio = 5 },
        new ProductoPresentacion { id_producto_presentacion = 2, Producto = producto, Presentacion = caja, estado = true, unidades_equivalentes = 12, precio = 50 },
        new ProductoPresentacion { id_producto_presentacion = 3, Producto = producto, Presentacion = caja, estado = false, unidades_equivalentes = 0, precio = 50 });
    await db.SaveChangesAsync();
}
await app.StartAsync();
try
{
    var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
    using var client = new HttpClient { BaseAddress = new Uri(address) };
    var passed = 0;
    void Check(bool success, string name) { if (!success) throw new Exception(name); passed++; Console.WriteLine("OK: " + name); }
    void Login(string role)
    {
        var jwt = new JwtSecurityToken("checks", "checks", [new Claim(ClaimTypes.Role, role), new Claim(ClaimTypes.NameIdentifier, "1")],
            expires: DateTime.UtcNow.AddMinutes(5), signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256));
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(jwt));
    }
    foreach (var url in new[] { "/api/Productos/listar", "/api/Productos/1" })
        Check((await client.GetAsync(url)).StatusCode == HttpStatusCode.Unauthorized, "Anónimo bloqueado: " + url);
    foreach (var role in new[] { "VENDEDOR", "CLIENTE" })
    {
        Login(role);
        foreach (var url in new[] { "/api/Productos/listar", "/api/Productos/1" })
            Check((await client.GetAsync(url)).StatusCode == HttpStatusCode.Forbidden, role + " bloqueado: " + url);
    }
    Login("ADMINISTRADOR");
    var pageResponse = await client.GetAsync("/api/Productos/listar?tamanoPagina=1");
    var page = (await pageResponse.Content.ReadFromJsonAsync<ProductoPaginaDto>())!;
    Check(pageResponse.IsSuccessStatusCode && page.Total == 2 && page.Items.Count == 1 && page.Items[0].IdProducto == 1,
        "Una fila por producto, conteo y orden estable");
    Check(pageResponse.Headers.CacheControl?.NoStore == true, "Respuesta sin almacenamiento en caché");
    var second = (await client.GetFromJsonAsync<ProductoPaginaDto>("/api/Productos/listar?tamanoPagina=1&pagina=2"))!;
    Check(second.Items.Single().IdProducto == 2 && second.Items[0].StockUnidades == 0, "Segunda página, producto sin presentaciones y stock nulo");
    var filtered = (await client.GetFromJsonAsync<ProductoPaginaDto>("/api/Productos/listar?texto=001&idMarca=1&idCategoria=1"))!;
    Check(filtered.Total == 1 && filtered.Items.Single().IdProducto == 1, "Filtros por código, marca y categoría");
    foreach (var query in new[] { "pagina=0", "pagina=100001", "tamanoPagina=101", "tamanoPagina=-1", "idMarca=0", "idCategoria=-1", "pagina=abc", "texto=" + new string('x', 101) })
        Check((await client.GetAsync("/api/Productos/listar?" + query)).StatusCode == HttpStatusCode.BadRequest, "Entrada inválida: " + query[..Math.Min(35, query.Length)]);
    var injection = (await client.GetFromJsonAsync<ProductoPaginaDto>("/api/Productos/listar?texto=" + Uri.EscapeDataString("' OR 1=1 --")))!;
    Check(injection.Total == 0, "Texto SQL tratado como búsqueda literal");
    var detailResponse = await client.GetAsync("/api/Productos/1");
    var detailBody = await detailResponse.Content.ReadAsStringAsync();
    if (!detailResponse.IsSuccessStatusCode) throw new Exception(detailBody);
    var detail = (await detailResponse.Content.ReadFromJsonAsync<ProductoDetalleDto>())!;
    Check(detail.Marca == "Marca A" && detail.Categoria == "Bebidas" && detail.Presentaciones.Count == 3 &&
        detail.Presentaciones.Single(p => p.IdProductoPresentacion == 2).PresentacionesDisponibles == 2 &&
        detail.Presentaciones.Single(p => p.IdProductoPresentacion == 3).PresentacionesDisponibles == 0,
        "Detalle, equivalencias y presentación inactiva sin división por cero");
    Check(!detailBody.Contains("costo", StringComparison.OrdinalIgnoreCase) && !detailBody.Contains("777"), "Sin costos internos");
    Check((await client.GetAsync("/api/Productos/0")).StatusCode == HttpStatusCode.BadRequest, "ID inválido");
    Check((await client.GetAsync("/api/Productos/999")).StatusCode == HttpStatusCode.NotFound, "Producto inexistente");
    var edit = new ActualizarProductoDto { codigo_barra = "001", nombre = "Agua", IdMarca = 1, stock_minimo = 3 };
    client.DefaultRequestHeaders.Authorization = null;
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.Unauthorized, "Edición anónima bloqueada");
    Login("VENDEDOR");
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.Forbidden, "Edición de vendedor bloqueada");
    Login("ADMINISTRADOR");
    var respuestaEdicion = await client.PutAsJsonAsync("/api/Productos/1", edit);
    Check(respuestaEdicion.IsSuccessStatusCode, "Conserva nombre y código propios: " + respuestaEdicion.StatusCode + " " + await respuestaEdicion.Content.ReadAsStringAsync());
    edit.UrlImagen = "https://example.com/producto.png";
    var imageResponse = await client.PutAsJsonAsync("/api/Productos/1", edit);
    Check(imageResponse.IsSuccessStatusCode && (await imageResponse.Content.ReadFromJsonAsync<ProductoResumenDto>())!.Imagen == edit.UrlImagen,
        "Edición guarda enlace de imagen");
    edit.UrlImagen = null;
    imageResponse = await client.PutAsJsonAsync("/api/Productos/1", edit);
    Check((await imageResponse.Content.ReadFromJsonAsync<ProductoResumenDto>())!.Imagen == "https://example.com/producto.png",
        "Omitir imagen conserva la anterior");
    edit.UrlImagen = "http://example.com/insegura.png";
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest,
        "Edición rechaza enlace sin HTTPS");
    edit.UrlImagen = null;
    using (var multipart = new MultipartFormDataContent())
    {
        multipart.Add(new StringContent("001"), "codigo_barra");
        multipart.Add(new StringContent("Agua"), "nombre");
        multipart.Add(new StringContent("1"), "IdMarca");
        multipart.Add(new StringContent("3"), "stock_minimo");
        using var pixels = new SixLabors.ImageSharp.Image<SixLabors.ImageSharp.PixelFormats.Rgba32>(2, 2);
        using var bytes = new MemoryStream();
        await pixels.SaveAsync(bytes, new SixLabors.ImageSharp.Formats.Png.PngEncoder());
        multipart.Add(new ByteArrayContent(bytes.ToArray()), "Imagen", "producto.png");
        imageResponse = await client.PutAsync("/api/Productos/1/con-imagen", multipart);
        var uploaded = imageResponse.IsSuccessStatusCode
            ? (await imageResponse.Content.ReadFromJsonAsync<ProductoResumenDto>())!.Imagen : null;
        Check(uploaded?.StartsWith("/uploads/productos/") == true, "Edición multipart reemplaza imagen con archivo validado");
        using var scope = app.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<ProductoImagenService>().Eliminar(uploaded!);
    }
    edit.QuitarImagen = true;
    imageResponse = await client.PutAsJsonAsync("/api/Productos/1", edit);
    Check(imageResponse.IsSuccessStatusCode && (await imageResponse.Content.ReadFromJsonAsync<ProductoResumenDto>())!.Imagen == null,
        "Edición permite quitar imagen");
    edit.QuitarImagen = false;
    edit.codigo_barra = " 002 ";
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.Conflict, "Código duplicado rechazado");
    edit.codigo_barra = "001"; edit.nombre = " agua 2 ";
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.Conflict, "Nombre duplicado rechazado sin distinguir mayúsculas y bordes");
    edit.nombre = "Agua"; edit.IdMarca = 999;
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "Marca inexistente bloqueada");
    edit.IdMarca = 1;
    Check((await client.PutAsJsonAsync("/api/Productos/999", edit)).StatusCode == HttpStatusCode.NotFound, "Edición inexistente");
    Check((await client.PutAsJsonAsync("/api/Productos/1", new { codigo_barra = "001", nombre = "Agua", idMarca = 1, stock_minimo = 3, stock = 999 })).StatusCode == HttpStatusCode.BadRequest, "No acepta modificar stock por edición");
    edit.nombre = "Agua renovada"; edit.codigo_barra = "ABC01";
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).IsSuccessStatusCode, "Actualización válida");
    edit.codigo_barra = " aBc01 "; edit.nombre = "Otro";
    Check((await client.PutAsJsonAsync("/api/Productos/2", edit)).StatusCode == HttpStatusCode.Conflict, "Código duplicado alfanumérico sin distinguir mayúsculas");
    var updated = (await client.GetFromJsonAsync<ProductoDetalleDto>("/api/Productos/1"))!;
    Check(updated.Nombre == "Agua renovada" && updated.CodigoBarra == "ABC01" && updated.StockMinimo == 3 &&
        updated.StockUnidades == 25 && updated.Presentaciones.Count == 3, "Guarda edición y conserva stock y presentaciones");
    edit.codigo_barra = "ABC01"; edit.nombre = "Agua renovada";
    edit.presentaciones = [new() { id_producto_presentacion = 1, id_presentacion = 1, unidades_equivalentes = 2, precio = 8.50m, estado = true }];
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).IsSuccessStatusCode, "Edita equivalencia y precio y desactiva omitidas");
    updated = (await client.GetFromJsonAsync<ProductoDetalleDto>("/api/Productos/1"))!;
    Check(updated.Presentaciones.Count == 3 && updated.Presentaciones.Single(p => p.IdProductoPresentacion == 1).Precio == 8.50m &&
        updated.Presentaciones.Single(p => p.IdProductoPresentacion == 1).UnidadesEquivalentes == 2 &&
        !updated.Presentaciones.Single(p => p.IdProductoPresentacion == 2).Activa, "Conserva IDs y registros desactivados");
    edit.presentaciones[0].id_producto_presentacion = 999;
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "ID ajeno o inexistente rechazado");
    edit.presentaciones[0].id_producto_presentacion = 1;
    edit.presentaciones[0].id_presentacion = 2;
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "No cambia identidad histórica de presentación");
    edit.presentaciones[0].id_presentacion = 1; edit.presentaciones[0].precio = 8.501m;
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "Precio con más de dos decimales rechazado");
    edit.presentaciones[0].precio = 8.5m;
    edit.presentaciones.Add(edit.presentaciones[0]);
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "Presentaciones repetidas rechazadas");
    edit.presentaciones.RemoveAt(1);
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<SistemaDbContext>();
        db.presentaciones.Add(new Presentacion { IdPresentacion = 3, Descripcion = "Paquete", Estado = true });
        db.producto_presentaciones.Add(new ProductoPresentacion { id_producto = 2, IdPresentacion = 3, estado = true, unidades_equivalentes = 1, precio = 5 });
        await db.SaveChangesAsync();
        edit.presentaciones[0].id_producto_presentacion = await db.producto_presentaciones.Where(p => p.id_producto == 2).Select(p => p.id_producto_presentacion).SingleAsync();
    }
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).StatusCode == HttpStatusCode.BadRequest, "No edita presentación de otro producto");
    edit.presentaciones[0].id_producto_presentacion = 1;
    edit.presentaciones.Add(new() { id_presentacion = 3, unidades_equivalentes = 6, precio = 25, estado = true });
    Check((await client.PutAsJsonAsync("/api/Productos/1", edit)).IsSuccessStatusCode, "Agrega presentación nueva");
    updated = (await client.GetFromJsonAsync<ProductoDetalleDto>("/api/Productos/1"))!;
    Check(updated.Presentaciones.Count == 4 && updated.Presentaciones.Single(p => p.IdPresentacion == 3).PresentacionesDisponibles == 4,
        "Nueva asociación con ID y disponibilidad");
    client.DefaultRequestHeaders.Authorization = null;
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Unauthorized, "Estado anónimo bloqueado");
    Login("VENDEDOR");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Forbidden, "Estado vendedor bloqueado");
    Check((await client.GetAsync("/api/Presentaciones/administracion")).StatusCode == HttpStatusCode.Forbidden, "Listado administrativo vendedor bloqueado");
    Login("ADMINISTRADOR");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { })).StatusCode == HttpStatusCode.BadRequest, "Estado obligatorio");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/0/estado", new { estado = false })).StatusCode == HttpStatusCode.BadRequest, "ID de estado inválido");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/999/estado", new { estado = false })).StatusCode == HttpStatusCode.NotFound, "Estado inexistente");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = false, descripcion = "Cambio" })).StatusCode == HttpStatusCode.BadRequest, "Estado rechaza campos ajenos");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = false })).IsSuccessStatusCode, "Desactivación por administrador");
    var activeCatalog = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Presentaciones.PresentacionRespuestaDto>>("/api/Presentaciones");
    var adminCatalog = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Presentaciones.PresentacionRespuestaDto>>("/api/Presentaciones/administracion");
    Check(activeCatalog!.All(p => p.IdPresentacion != 1) && adminCatalog!.Any(p => p.IdPresentacion == 1 && !p.Estado), "Inactivas visibles solo en catálogo administrativo");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = false })).IsSuccessStatusCode, "Desactivación repetida idempotente");
    Check((await client.PatchAsJsonAsync("/api/Presentaciones/1/estado", new { estado = true })).IsSuccessStatusCode, "Reactivación por administrador");
    Login("VENDEDOR");
    Check((await client.GetAsync("/api/Productos/buscar-administracion?nombre=Agua")).StatusCode == HttpStatusCode.Forbidden, "Búsqueda administrativa bloquea vendedor");
    Login("ADMINISTRADOR");
    foreach (var query in new[] { "", "nombre=ab", "nombre=Agua&codigoBarra=001", "codigoBarra=a%20b", "nombre=" + new string('x', 201) })
        Check((await client.GetAsync("/api/Productos/buscar-administracion?" + query)).StatusCode == HttpStatusCode.BadRequest, "Búsqueda valida entrada: " + query[..Math.Min(25, query.Length)]);
    var suggestions = (await client.GetFromJsonAsync<List<ProductoSugerenciaDto>>("/api/Productos/buscar-administracion?nombre=Agua"))!;
    Check(suggestions.Count > 0 && suggestions.Count <= 10 && suggestions.Select(p => p.IdProducto).Distinct().Count() == suggestions.Count,
        "Sugerencias únicas por producto");
    var byCode = (await client.GetFromJsonAsync<List<ProductoSugerenciaDto>>("/api/Productos/buscar-administracion?codigoBarra=ABC01"))!;
    Check(byCode.Single().IdProducto == 1, "Código exacto devuelve producto");
    Check((await client.GetFromJsonAsync<List<ProductoSugerenciaDto>>("/api/Productos/buscar-administracion?codigoBarra=ABC"))!.Count == 0,
        "Código parcial no coincide");
    client.DefaultRequestHeaders.Authorization = null;
    Check((await client.GetAsync("/api/Productos/nombres")).StatusCode == HttpStatusCode.Unauthorized, "Nombres bloquea anónimo");
    foreach (var role in new[] { "VENDEDOR", "CLIENTE" })
    {
        Login(role);
        Check((await client.GetAsync("/api/Productos/nombres")).StatusCode == HttpStatusCode.Forbidden, "Nombres bloquea " + role);
    }
    Login("ADMINISTRADOR");
    var namesResponse = await client.GetAsync("/api/Productos/nombres");
    var namesJson = System.Text.Json.JsonDocument.Parse(await namesResponse.Content.ReadAsStringAsync());
    Check(namesResponse.IsSuccessStatusCode && namesResponse.Headers.CacheControl?.NoStore == true &&
        namesJson.RootElement.GetArrayLength() == 2 && namesJson.RootElement.EnumerateArray().All(p =>
            p.EnumerateObject().Count() == 2 && p.TryGetProperty("idProducto", out _) && p.TryGetProperty("nombre", out _)),
        "Lista completa de nombres e IDs sin otros datos y sin caché HTTP");
    HttpResponseMessage? limited = null;
    for (var i = 0; i < 61; i++)
    {
        limited = await client.GetAsync("/api/Productos/999");
        if (limited.StatusCode == HttpStatusCode.TooManyRequests) break;
    }
    Check(limited!.StatusCode == HttpStatusCode.TooManyRequests && limited.Headers.RetryAfter is not null,
        "Límite compartido de consultas con HTTP 429 y Retry-After");
    // Otra cuenta tiene una partición independiente y permite probar errores SQL.
    var independent = new JwtSecurityToken("checks", "checks", [new Claim(ClaimTypes.Role, "ADMINISTRADOR"), new Claim(ClaimTypes.NameIdentifier, "2")],
        expires: DateTime.UtcNow.AddMinutes(5), signingCredentials: new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key)), SecurityAlgorithms.HmacSha256));
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", new JwtSecurityTokenHandler().WriteToken(independent));
    using (var scope = app.Services.CreateScope())
        await scope.ServiceProvider.GetRequiredService<SistemaDbContext>().Database.ExecuteSqlRawAsync("DROP TABLE productos");
    foreach (var url in new[] { "/api/Productos/listar", "/api/Productos/1" })
    {
        var failure = await client.GetAsync(url);
        var body = await failure.Content.ReadAsStringAsync();
        Check(failure.StatusCode == HttpStatusCode.InternalServerError && body.Contains("traceId") && !body.Contains("SQLite"), "Error interno controlado: " + url);
    }
    client.DefaultRequestHeaders.Authorization = null;
    Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Unauthorized, "Categoría bloquea anónimo");
    Login("VENDEDOR");
    Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Forbidden, "Categoría bloquea vendedor");
    Check((await client.GetAsync("/api/Categoria/administracion")).StatusCode == HttpStatusCode.Forbidden, "Categorías administrativas bloquean vendedor");
    Login("ADMINISTRADOR");
    foreach (var payload in new object[] { new { }, new { estado = (bool?)null }, new { estado = "false" }, new { estado = false, nombre = "Cambio" } })
        Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", payload)).StatusCode == HttpStatusCode.BadRequest, "Categoría rechaza estado inválido o campos ajenos");
    Check((await client.PatchAsJsonAsync("/api/Categoria/0/estado", new { estado = false })).StatusCode == HttpStatusCode.BadRequest, "Categoría rechaza ID inválido");
    Check((await client.PatchAsJsonAsync("/api/Categoria/999/estado", new { estado = false })).StatusCode == HttpStatusCode.NotFound, "Categoría inexistente devuelve 404");
    Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", new { estado = false })).IsSuccessStatusCode, "Administrador desactiva categoría");
    Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", new { estado = false })).IsSuccessStatusCode, "Desactivar categoría es idempotente");
    var categoriasActivas = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Categoria.RespuestaCategoriaDto>>("/api/Categoria");
    var categoriasAdmin = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Categoria.RespuestaCategoriaDto>>("/api/Categoria/administracion");
    Check(categoriasActivas!.All(c => c.IdCategoria != 1) && categoriasAdmin!.Any(c => c.IdCategoria == 1 && !c.Estado), "Categoría inactiva visible solo en listado administrativo");
    Check((await client.PatchAsJsonAsync("/api/Categoria/1/estado", new { estado = true })).IsSuccessStatusCode, "Administrador reactiva categoría");
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<SistemaDbContext>();
        var categoria = await db.categorias.SingleAsync(c => c.IdCategoria == 1);
        Check(categoria.Estado && categoria.nombreCategoria == "Bebidas" && await db.Marcas.AnyAsync(m => m.IdMarca == 1), "Cambio de estado conserva nombre y marca asociada");
    }
    client.DefaultRequestHeaders.Authorization = null;
    Check((await client.PatchAsJsonAsync("/api/Marcas/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Unauthorized, "Marca bloquea anónimo");
    Check((await client.GetAsync("/api/Marcas/administracion")).StatusCode == HttpStatusCode.Unauthorized, "Listado de marcas bloquea anónimo");
    Login("VENDEDOR");
    Check((await client.PatchAsJsonAsync("/api/Marcas/1/estado", new { estado = false })).StatusCode == HttpStatusCode.Forbidden, "Marca bloquea vendedor");
    Check((await client.GetAsync("/api/Marcas/administracion")).StatusCode == HttpStatusCode.Forbidden, "Listado de marcas bloquea vendedor");
    Login("ADMINISTRADOR");
    foreach (var payload in new object[] { new { }, new { estado = (bool?)null }, new { estado = "false" }, new { estado = false, nombre = "Cambio" } })
        Check((await client.PatchAsJsonAsync("/api/Marcas/1/estado", payload)).StatusCode == HttpStatusCode.BadRequest, "Marca rechaza estado inválido o campos ajenos");
    Check((await client.PatchAsJsonAsync("/api/Marcas/0/estado", new { estado = false })).StatusCode == HttpStatusCode.BadRequest, "Marca rechaza ID inválido");
    Check((await client.PatchAsJsonAsync("/api/Marcas/999/estado", new { estado = false })).StatusCode == HttpStatusCode.NotFound, "Marca inexistente devuelve 404");
    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<SistemaDbContext>();
        var marca = await db.Marcas.SingleAsync(m => m.IdMarca == 1);
        marca.UrlImagen = "https://example.com/marca.webp";
        await db.SaveChangesAsync();
    }
    var estadoMarca = await client.PatchAsJsonAsync("/api/Marcas/1/estado", new { estado = false });
    var marcaDesactivada = await estadoMarca.Content.ReadFromJsonAsync<API_SISTEMA.Dtos.Marcas.RespuestaMarcaDto>();
    Check(estadoMarca.IsSuccessStatusCode && marcaDesactivada is { Estado: false, IdCategoria: 1, UrlImagen: "https://example.com/marca.webp" }, "Administrador desactiva marca conservando imagen y categoría");
    Check((await client.PatchAsJsonAsync("/api/Marcas/1/estado", new { estado = false })).IsSuccessStatusCode, "Desactivación de marca idempotente");
    var marcasActivas = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Marcas.RespuestaMarcaDto>>("/api/Marcas");
    var marcasAdmin = await client.GetFromJsonAsync<List<API_SISTEMA.Dtos.Marcas.RespuestaMarcaDto>>("/api/Marcas/administracion");
    Check(marcasActivas!.All(m => m.IdMarca != 1) && marcasAdmin!.Any(m => m.IdMarca == 1 && !m.Estado), "Marca inactiva visible en listado administrativo");
    var reactivacion = await client.PatchAsJsonAsync("/api/Marcas/1/estado", new { estado = true });
    Check(reactivacion.IsSuccessStatusCode && (await reactivacion.Content.ReadFromJsonAsync<API_SISTEMA.Dtos.Marcas.RespuestaMarcaDto>())!.Estado, "Administrador reactiva marca");
    Console.WriteLine($"{passed} comprobaciones aprobadas, sin PostgreSQL real.");
}
finally { await app.StopAsync(); }

sealed class CatalogoDbContext(DbContextOptions<SistemaDbContext> options) : SistemaDbContext(options)
{
    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);
        var keep = new[] { typeof(Productos), typeof(Marca), typeof(Categoria), typeof(ProductoPresentacion), typeof(Presentacion), typeof(Usuario), typeof(Rol), typeof(AuditoriaEvento), typeof(AuditoriaEventoDetalle), typeof(NotificacionCosto) };
        foreach (var entity in builder.Model.GetEntityTypes().ToArray())
            if (!keep.Contains(entity.ClrType)) builder.Ignore(entity.ClrType);
        builder.Entity<Productos>().Ignore(p => p.DetalleVentas).Ignore(p => p.ProductoPrecios);
        foreach (var type in new[] { typeof(AuditoriaEvento), typeof(AuditoriaEventoDetalle) })
            foreach (var constraint in builder.Entity(type).Metadata.GetCheckConstraints().ToArray())
                builder.Entity(type).Metadata.RemoveCheckConstraint(constraint.Name);
        // Estos fixtures incluyen presentaciones históricas inválidas para probar su filtrado.
        foreach (var constraint in builder.Entity<ProductoPresentacion>().Metadata.GetCheckConstraints().ToArray())
            builder.Entity<ProductoPresentacion>().Metadata.RemoveCheckConstraint(constraint.Name);
    }
}
