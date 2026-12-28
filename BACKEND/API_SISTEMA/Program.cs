using API_SISTEMA.Data;
using API_SISTEMA.Services;
using API_SISTEMA.Services.Caja;



using API_SISTEMA.Services.Compras;
using API_SISTEMA.Services.Gastos;
using API_SISTEMA.Services.MovimientoCaja;
using API_SISTEMA.Services.PagoCompra;
using API_SISTEMA.Services.Permisos;
using API_SISTEMA.Services.Productos;
using API_SISTEMA.Services.Presentaciones;
using API_SISTEMA.Services.Ventas;
using API_SISTEMA.Utilidades;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using System.Text;
using API_SISTEMA.Services.CatalogoPublico;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddScoped<API_SISTEMA.Services.Fel.ConsultarEstadosFelService>();
builder.Services.AddScoped<API_SISTEMA.Services.Comprobantes.TicketPosService>();
builder.Services.AddSingleton<TimeProvider>(TimeProvider.System);
builder.Services.AddSingleton<API_SISTEMA.Services.Fel.ConsultarReceptorInfileService>();
builder.Services.AddSingleton<API_SISTEMA.Services.Fel.IConsultaReceptorFel>(services =>
    services.GetRequiredService<API_SISTEMA.Services.Fel.ConsultarReceptorInfileService>());
builder.Services.AddScoped<API_SISTEMA.Services.Fel.VerificarReceptorFelService>();
builder.Services.AddHttpClient("infile-receptores", client => client.Timeout = TimeSpan.FromSeconds(25))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
    .RedactLoggedHeaders(new[] { "Authorization" });
builder.Services.AddScoped<API_SISTEMA.Services.Ventas.EditarReceptorVentaService>();
builder.Services.AddOptions<API_SISTEMA.Services.WhatsApp.WhatsAppOptions>()
    .Bind(builder.Configuration.GetSection("WhatsApp"));
builder.Services.AddHttpClient<API_SISTEMA.Services.WhatsApp.WhatsAppClient>(client =>
    client.Timeout = TimeSpan.FromSeconds(60))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
    .RedactLoggedHeaders(new[] { "Authorization" });
builder.Services.AddScoped<API_SISTEMA.Services.WhatsApp.EnviarComprobanteWhatsAppService>();
builder.Services.AddScoped<API_SISTEMA.Services.WhatsApp.WhatsAppHistorialService>();
builder.Services.AddScoped<API_SISTEMA.Services.WhatsApp.WhatsAppWebhookService>();
builder.Services.AddSingleton<API_SISTEMA.Services.WhatsApp.WhatsAppRespuestaCola>();
builder.Services.AddOptions<API_SISTEMA.Services.CatalogoPublico.ContactoCatalogoOptions>()
    .Bind(builder.Configuration.GetSection("CatalogoContacto"));
builder.Services.AddScoped<API_SISTEMA.Services.WhatsApp.WhatsAppRespuestaAutomaticaService>();
builder.Services.AddHostedService<API_SISTEMA.Services.WhatsApp.WhatsAppRespuestaAutomaticaWorker>();
builder.Services.AddSingleton<API_SISTEMA.Services.NotificacionesPush.WebPushClaves>();
builder.Services.AddSingleton<API_SISTEMA.Services.NotificacionesPush.NotificacionPushCola>();
builder.Services.AddScoped<API_SISTEMA.Services.NotificacionesPush.SuscripcionPushService>();
builder.Services.AddScoped<API_SISTEMA.Services.NotificacionesPush.EnviarNotificacionPushService>();
builder.Services.AddHostedService<API_SISTEMA.Services.NotificacionesPush.NotificacionPushWorker>();
builder.Services.AddHttpClient(API_SISTEMA.Services.NotificacionesPush.EnviarNotificacionPushService.Cliente, client =>
    client.Timeout = TimeSpan.FromSeconds(15))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
    .RedactLoggedHeaders(new[] { "Authorization" });
builder.Services.AddSingleton<API_SISTEMA.Services.Fel.FacturaXsdValidator>(services =>
    new API_SISTEMA.Services.Fel.FacturaXsdValidator(services.GetRequiredService<IWebHostEnvironment>()));
builder.Services.AddScoped<API_SISTEMA.Services.Fel.CertificarVentaService>();
builder.Services.AddHttpClient<API_SISTEMA.Services.Fel.InfileClient>(client =>
    client.Timeout = TimeSpan.FromSeconds(60))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false })
    .RedactLoggedHeaders(new[] { "UsuarioAPI", "LlaveAPI", "UsuarioFirma", "LlaveFirma" });
builder.Services.AddOptions<API_SISTEMA.Services.Fel.InfileOptions>()
    .Bind(builder.Configuration.GetSection("Infile"))
    .Validate(o => o.Ambiente is "PRUEBAS" or "PRODUCCION",
        "Infile:Ambiente debe ser PRUEBAS o PRODUCCION.")
    .Validate(o => !o.Habilitado ||
        (!string.IsNullOrWhiteSpace(o.UsuarioApi) && !string.IsNullOrWhiteSpace(o.LlaveApi) &&
         !string.IsNullOrWhiteSpace(o.UsuarioFirma) && !string.IsNullOrWhiteSpace(o.LlaveFirma)),
        "Configura las cuatro credenciales privadas de INFILE antes de habilitar FEL.")
    .ValidateOnStart();
//agregue la coneciom del appsetings
var conexionPostgres = builder.Configuration.GetConnectionString("ConexionPostgres");
if (string.IsNullOrWhiteSpace(conexionPostgres))
    throw new InvalidOperationException("Configura ConnectionStrings:ConexionPostgres.");
builder.Services.AddDbContext<SistemaDbContext>(options =>
    options.UseNpgsql(conexionPostgres, postgres => postgres.SetPostgresVersion(18, 0)));
builder.Services.AddOptions<JwtSettings>()
    .Bind(builder.Configuration.GetSection("Jwt"))
    .Validate(settings => Encoding.UTF8.GetByteCount(settings.Key) >= 32,
        "Configura Jwt:Key con una clave aleatoria de al menos 32 bytes fuera del repositorio.")
    .Validate(settings => !string.IsNullOrWhiteSpace(settings.Issuer) &&
        !string.IsNullOrWhiteSpace(settings.Audience) && settings.DurationInMinutes > 0,
        "La configuración JWT es incompleta.")
    .ValidateOnStart();
builder.Services.AddScoped<UsuarioTokenValidator>();
builder.Services.AddRateLimiter(options =>
{
    // Protege apertura, cierre e historial contra solicitudes excesivas.
    options.AddPolicy<string, CajaRateLimitPolicy>("caja");
    options.AddPolicy<string, CompraRateLimitPolicy>("compras");
    options.AddPolicy<string, VentaRateLimitPolicy>("ventas");
    options.AddPolicy<string, LoginRateLimitPolicy>("login-interno");
    options.AddPolicy<string, UsuarioCrearRateLimitPolicy>("crear-usuarios");
    options.AddPolicy<string, UsuarioCrearRateLimitPolicy>("estado-usuarios");
    options.AddPolicy<string, ProductoConsultaRateLimitPolicy>("consulta-productos");
    options.AddPolicy<string, PedidoCatalogoRateLimitPolicy>("registro-pedidos");
});

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddControllers();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.RegistrarPedidoCatalogoService>();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.ListarPedidosCatalogoService>();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.EditarPedidoCatalogoService>();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.ConfirmarVentaPedidoService>();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.RechazarPedidoCatalogoService>();

builder.Services.AddSwaggerGen(options =>
{
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Ingresa únicamente el token JWT."
    });

    options.AddSecurityRequirement(document =>
        new OpenApiSecurityRequirement
        {
            [new OpenApiSecuritySchemeReference("Bearer", document)] = []
        });
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidAlgorithms = new[] { SecurityAlgorithms.HmacSha256 },

            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidAudience = builder.Configuration["Jwt:Audience"],

            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(
                    builder.Configuration["Jwt:Key"]
                    ?? throw new InvalidOperationException(
                        "No se encontró Jwt:Key.")))
        };
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = context => context.HttpContext.RequestServices
                .GetRequiredService<UsuarioTokenValidator>().ValidateAsync(context)
        };
    });
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});
// agregue la clase conexion

//agregue el services del usuario
builder.Services.AddScoped<CategoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.CatalogoPublico.CatalogoPublicoService>();
builder.Services.AddScoped<CrearPresentacionService>();
builder.Services.AddScoped<ListarPresentacionService>();
builder.Services.AddScoped<ActualizarPresentacionService>();
builder.Services.AddScoped<EstadoPresentacionService>();
builder.Services.AddScoped<ClienteService>();
builder.Services.AddScoped<API_SISTEMA.Services.Clientes.HistorialClienteService>();







builder.Services.AddScoped<ProductoService>();
builder.Services.AddScoped<VentaService>();
builder.Services.AddScoped<FiltrarVentasUsuarioService>();
builder.Services.AddScoped<HistorialVentasFechaService>();
builder.Services.AddScoped<ResumenVentasService>();
builder.Services.AddScoped<TotalesVentasPeriodoService>();
builder.Services.AddScoped<ReporteVentasIntervaloService>();
builder.Services.AddScoped<ReporteProductosVendidosService>();

builder.Services.AddScoped<DetalleVentaService>();
builder.Services.AddScoped<UsuarioService>();
builder.Services.AddScoped<API_SISTEMA.Services.Usuarios.UsuarioCrearService>();
builder.Services.AddScoped<API_SISTEMA.Services.Usuarios.UsuarioListarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Usuarios.UsuarioEditarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Usuarios.UsuarioEstadoService>();
builder.Services.AddScoped<RolService>();
builder.Services.AddScoped<RolPermisoService>();
builder.Services.AddScoped<PermisoService>();
builder.Services.AddScoped<ProductoPrecioService>();
builder.Services.AddScoped<LoginService>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.PresentacionAuditoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.CatalogoAuditoriaService>();
builder.Services.AddScoped<API_SISTEMA.Services.Sesiones.SesionCierreService>();
builder.Services.AddHostedService<API_SISTEMA.Services.Sesiones.SesionExpiracionWorker>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<API_SISTEMA.Security.ContextoPeticion>();
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.AuditoriaService>();
builder.Services.AddScoped<PagoService>();
builder.Services.AddScoped<EmpresaService>();
builder.Services.AddScoped<CompraService>();
builder.Services.AddScoped<API_SISTEMA.Services.Cuentas.CuentasService>();
builder.Services.AddScoped<JwtService>();
// Una misma regla de saldo para consultar y cerrar caja.
builder.Services.AddScoped<API_SISTEMA.Services.Caja.CajaSaldoService>();
builder.Services.AddScoped<CajaService>();
builder.Services.AddScoped<PagoCompraService>();
builder.Services.AddScoped<CrearGastosService>();
builder.Services.AddScoped<GastoListarService>();
builder.Services.AddScoped<AbonarSaldoVentaService>();
builder.Services.AddScoped<MovimientoCajaService>();
builder.Services.AddScoped<ListarMovimientoCajaService>();
builder.Services.AddScoped<CrearVentaService>();
builder.Services.AddScoped<PermisoService>();
builder.Services.AddScoped<PermisoUsuarioService>();
//productos
builder.Services.AddScoped<API_SISTEMA.Services.Auditoria.ProductoAuditoriaService>();
builder.Services.AddScoped<ProductoCrearService>();
builder.Services.AddScoped<API_SISTEMA.Services.Surtidos.SurtidoService>();
builder.Services.AddScoped<ProductoActualizarService>();
builder.Services.AddScoped<ProductoBuscarAdminService>();
builder.Services.AddScoped<ProductoInventarioService>();
builder.Services.AddScoped<ProductoImagenService>();
builder.Services.AddScoped<SubirImagenService>();
builder.Services.AddScoped<BuscarCodigoBarraService>();
//compras
builder.Services.AddScoped<CrearCompraService>();
builder.Services.AddScoped<ReporteComprasService>();
builder.Services.AddScoped<API_SISTEMA.Services.Notificaciones.NotificacionCostoService>();
builder.Services.AddScoped<API_SISTEMA.Services.Notificaciones.NotificacionStockService>();
builder.Services.AddScoped<API_SISTEMA.Services.PedidosCatalogo.ZonaEntregaService>();
//ventas
builder.Services.AddScoped<BuscarVentaService>();
builder.Services.AddScoped<ActualizarVentaService>();

//categoria
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.CategoriaImagenService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.CategoriaCrearService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.CategoriaActualizarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.CategoriaListarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Categoria.EstadoCategoriaService>();

//marcas
builder.Services.AddScoped<API_SISTEMA.Services.Marca.MarcaListarService>();
builder.Services.AddScoped<API_SISTEMA.Services.Marca.EstadoMarcaService>();

// Marcas: servicio de creación con una instancia por petición.
builder.Services.AddScoped<API_SISTEMA.Services.Marca.MarcaCrearService>();
builder.Services.AddScoped<API_SISTEMA.Services.Marca.MarcaImagenService>();
builder.Services.AddScoped<API_SISTEMA.Services.Marca.MarcaActualizarService>();

//catalogo publico
builder.Services.AddScoped<CatalogoPublicoService>();

//Gastos
builder.Services.AddScoped<ReporteGastosService>();

var app = builder.Build();

// Detrás de Caddy/nginx la conexión siempre llega desde el proxy. Solo se acepta X-Forwarded-For
// cuando viene de la red interna configurada, para que el límite de login y la auditoría usen
// la IP real del usuario y nadie pueda falsificarla enviando ese header desde internet.
var redProxy = builder.Configuration["Proxy:RedConfiable"];
if (!string.IsNullOrWhiteSpace(redProxy))
{
    var opcionesProxy = new ForwardedHeadersOptions
    {
        ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
    };
    opcionesProxy.KnownIPNetworks.Clear();
    opcionesProxy.KnownProxies.Clear();
    opcionesProxy.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(redProxy));
    app.UseForwardedHeaders(opcionesProxy);
}

// El puerto del túnel solo acepta el webhook: la comparación usa el puerto real, no un Host modificable.
if (app.Environment.IsDevelopment() && builder.Configuration.GetValue<int>("WhatsApp:TunnelPort") is var tunnelPort && tunnelPort > 0)
{
    app.Use(async (context, next) =>
    {
        if (context.Connection.LocalPort == tunnelPort &&
            !string.Equals(context.Request.Path.Value?.TrimEnd('/'), "/api/whatsapp/webhook", StringComparison.OrdinalIgnoreCase))
        { context.Response.StatusCode = 404; return; }
        await next(context);
    });
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}
// Las imágenes de /uploads son públicas (catálogo) y un <img> no envía el token: se sirven
// antes de la autorización para que la FallbackPolicy no les exija sesión.
app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapControllers();
app.Run();
