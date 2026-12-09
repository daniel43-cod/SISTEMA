using System.ComponentModel.DataAnnotations;
using API_SISTEMA.Data;
using API_SISTEMA.Dtos.PedidosCatalogo;
using API_SISTEMA.Models;
using API_SISTEMA.Services.PedidosCatalogo;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

// Zonas de entrega desde Pedidos: listar activas, crear y editar.
static class ZonaEntregaChecks
{
    public static async Task Ejecutar(Action<bool, string> check)
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync(); connection.CreateFunction<string, string>("btrim", s => s.Trim());
        var options = new DbContextOptionsBuilder<SistemaDbContext>().UseSqlite(connection).Options;
        await using (var db = new CheckDb(options))
        {
            await db.Database.EnsureCreatedAsync();
            db.ZonasEntrega.AddRange(new ZonaEntrega { IdZonaEntrega = 1, Nombre = "Centro", MinimoCompra = 100, Estado = true },
                new ZonaEntrega { IdZonaEntrega = 2, Nombre = "Antigua", MinimoCompra = 300, Estado = false });
            await db.SaveChangesAsync();
        }
        async Task<T> Usar<T>(Func<ZonaEntregaService, Task<T>> accion) { await using var db = new CheckDb(options); return await accion(new ZonaEntregaService(db)); }
        async Task Rechaza<T>(Func<ZonaEntregaService, Task> accion, string nombre) where T : Exception
        {
            try { await Usar(async s => { await accion(s); return 0; }); check(false, nombre); }
            catch (T) { check(true, nombre); }
        }
        GuardarZonaEntregaDto Dto(string nombre, decimal minimo) => new() { Nombre = nombre, MinimoCompra = minimo };

        var lista = await Usar(s => s.ListarActivas());
        check(lista.Count == 1 && lista[0] is { Nombre: "Centro", MinimoCompra: 100 }, "Zonas: lista solo las activas");

        var nueva = await Usar(s => s.Crear(Dto("  Mixco  ", 150.5m)));
        check(nueva is { Nombre: "Mixco", MinimoCompra: 150.5m } && nueva.IdZonaEntrega > 0, "Zonas: crea con nombre sin espacios sobrantes");
        lista = await Usar(s => s.ListarActivas());
        check(lista.Select(z => z.Nombre).SequenceEqual(["Centro", "Mixco"]), "Zonas: la nueva queda activa y ordenada por nombre");
        await using (var db = new CheckDb(options))
            check((await db.ZonasEntrega.SingleAsync(z => z.IdZonaEntrega == nueva.IdZonaEntrega)).Estado, "Zonas: la zona creada aparece en el catálogo (activa)");

        await Rechaza<ZonaEntregaDuplicadaException>(s => s.Crear(Dto("Centro", 50)), "Zonas: rechaza nombre idéntico");
        await Rechaza<ZonaEntregaDuplicadaException>(s => s.Crear(Dto("Antigua", 50)), "Zonas: rechaza nombre de una zona inactiva");
        var minuscula = await Usar(s => s.Crear(Dto("centro", 50)));
        check(minuscula.Nombre == "centro", "Zonas: solo nombres idénticos cuentan como repetidos");

        foreach (var (dto, nombre) in new[] { (Dto("", 10), "nombre vacío"), (Dto("   ", 10), "solo espacios"), (Dto(new string('x', 101), 10), "más de 100 caracteres"),
            (Dto("Zona\n1", 10), "caracteres de control"), (Dto("Zona X", 0), "mínimo Q0"), (Dto("Zona X", -5), "mínimo negativo"),
            (Dto("Zona X", 10.005m), "más de dos decimales"), (Dto("Zona X", 100000000m), "mínimo demasiado alto") })
            await Rechaza<ValidationException>(s => s.Crear(dto), "Zonas: rechaza " + nombre);

        var editada = await Usar(s => s.Editar(nueva.IdZonaEntrega, Dto("Mixco Norte", 175m)));
        check(editada is { Nombre: "Mixco Norte", MinimoCompra: 175m }, "Zonas: edita nombre y mínimo");
        check((await Usar(s => s.Editar(1, Dto("Centro", 120m)))).MinimoCompra == 120m, "Zonas: editar conservando el mismo nombre no es duplicado");
        await Rechaza<ZonaEntregaDuplicadaException>(s => s.Editar(1, Dto("Mixco Norte", 120m)), "Zonas: editar a un nombre ajeno se rechaza");
        await Rechaza<KeyNotFoundException>(s => s.Editar(2, Dto("Antigua", 400m)), "Zonas: no edita zonas inactivas");
        await Rechaza<KeyNotFoundException>(s => s.Editar(999, Dto("Otra", 10m)), "Zonas: zona inexistente");
        await Rechaza<ValidationException>(s => s.Editar(1, Dto("Centro", 0m)), "Zonas: editar valida el mínimo");
    }
}
