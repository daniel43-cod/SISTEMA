<#
.SYNOPSIS
  Levanta el sistema completo en Docker (igual que en producción) usando una copia de tu base local.

.DESCRIPTION
  1. Exporta tu base PostgreSQL local con pg_dump (solo lectura: no la modifica).
  2. Genera .env.docker-local con contraseñas aleatorias (la primera vez).
  3. Construye las imágenes y levanta los contenedores: postgres, backend, frontend y caddy.
  4. Carga la copia en el PostgreSQL del contenedor (solo si está vacío, o con -Recargar).
  5. Copia las imágenes de wwwroot/uploads al volumen del backend.
  Al terminar, la app queda en http://localhost.

.EXAMPLE
  .\BACKEND\scripts\ProbarDockerLocal.ps1
  .\BACKEND\scripts\ProbarDockerLocal.ps1 -Recargar          # vuelve a copiar tu base local
  .\BACKEND\scripts\ProbarDockerLocal.ps1 -BaseLocal mi_base -UsuarioLocal postgres
#>
param(
    # Nombre real de la base local de desarrollo (con una sola "r").
    [string]$BaseLocal = 'sistema_desarollo',
    [string]$UsuarioLocal = 'postgres',
    [string]$HostLocal = '127.0.0.1',
    [int]$PuertoLocal = 5432,
    # Ruta de un .dump ya generado: se usa en lugar de exportar de nuevo (no pide contraseña).
    [string]$Respaldo,
    [switch]$Recargar
)

# 'Continue': en Windows PowerShell 5.1, con 'Stop' cualquier aviso que docker o pg_isready escriban
# en stderr (por ejemplo "el contenedor aún está iniciando") detiene el script aunque no sea un error.
# Los fallos reales se detectan con $LASTEXITCODE y se detienen con throw.
$ErrorActionPreference = 'Continue'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..') -ErrorAction Stop).Path
$envFile = Join-Path $raiz '.env.docker-local'
$carpetaRespaldos = Join-Path $raiz 'respaldos'
$uploadsLocal = Join-Path $raiz 'BACKEND\API_SISTEMA\wwwroot\uploads'

function Write-Paso([string]$texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }
function Invoke-Compose {
    & docker compose --project-directory $raiz --env-file $envFile @args
    if ($LASTEXITCODE -ne 0) { throw "Falló: docker compose $args" }
}
function New-Secreto([int]$bytes) {
    $buffer = New-Object byte[] $bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($buffer); $rng.Dispose()
    return $buffer
}

# --- 0. Requisitos -------------------------------------------------------------------------
Write-Paso 'Comprobando Docker'
& docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker no está encendido. Abre Docker Desktop, espera a que diga "Engine running" y vuelve a ejecutar.' }

# --- 1. Respaldo de la base local ---------------------------------------------------------
if ($Respaldo) {
    $dump = (Resolve-Path $Respaldo -ErrorAction Stop).Path
    if ((Get-Item $dump).Length -eq 0) { throw "El respaldo $dump está vacío." }
    Write-Paso "Usando el respaldo existente $dump"
} else {
    $pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1
    if (-not $pgDump) { throw 'No se encontró pg_dump.exe en C:\Program Files\PostgreSQL\.' }
    Write-Paso "Exportando la base local '$BaseLocal' (no se modifica)"
    New-Item -ItemType Directory -Force $carpetaRespaldos | Out-Null
    $dump = Join-Path $carpetaRespaldos ("local-{0:yyyyMMdd-HHmmss}.dump" -f (Get-Date))
    Write-Host "PostgreSQL pedirá la contraseña del usuario '$UsuarioLocal'."
    & $pgDump.FullName -h $HostLocal -p $PuertoLocal -U $UsuarioLocal -d $BaseLocal -Fc -f $dump
    if ($LASTEXITCODE -ne 0) {
        Remove-Item $dump -ErrorAction SilentlyContinue   # no dejar archivos vacíos
        throw 'pg_dump falló. Revisa el nombre de la base, el usuario y la contraseña.'
    }
}
Write-Host ("Respaldo: {0} ({1:N0} KB)" -f $dump, ((Get-Item $dump).Length / 1KB))

# --- 2. Variables de entorno de Docker ----------------------------------------------------
if (-not (Test-Path $envFile)) {
    Write-Paso 'Generando .env.docker-local con contraseñas aleatorias'
    # Hexadecimal: sin caracteres como ; o = que romperían la cadena de conexión.
    $claveApp = -join ((New-Secreto 24) | ForEach-Object { $_.ToString('x2') })
    $claveAdmin = -join ((New-Secreto 24) | ForEach-Object { $_.ToString('x2') })
    $jwt = [Convert]::ToBase64String((New-Secreto 48))
    $contenido = @"
# Generado por ProbarDockerLocal.ps1. Solo para pruebas locales; no se sube a git.
POSTGRES_DB=sistema_desarrollo
POSTGRES_USER=sistema_app
POSTGRES_PASSWORD=$claveApp
POSTGRES_ADMIN_PASSWORD=$claveAdmin
POSTGRES_CONNECTION_STRING=Host=postgres;Port=5432;Database=sistema_desarrollo;Username=sistema_app;Password=$claveApp
JWT_KEY=$jwt
# http://localhost es un contexto seguro: el service worker funciona sin certificado.
DOMINIO=http://localhost
"@
    # UTF-8 sin BOM: Docker Compose no reconoce la primera línea si lleva BOM.
    [System.IO.File]::WriteAllText($envFile, $contenido, (New-Object System.Text.UTF8Encoding $false))
}

# --- 3. Imágenes y contenedores -----------------------------------------------------------
# Volúmenes externos (base y fotos): crearlos si no existen. No se borran con "down -v".
foreach ($volumen in 'pos_postgres_data', 'pos_uploads') {
    & docker volume inspect $volumen 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) {
        & docker volume create $volumen | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el volumen $volumen." }
    }
}

Write-Paso 'Construyendo imágenes y levantando contenedores (la primera vez tarda varios minutos)'
Invoke-Compose up -d --build

Write-Paso 'Esperando a PostgreSQL'
$listo = $false
for ($i = 0; $i -lt 60; $i++) {
    & docker compose --project-directory $raiz --env-file $envFile exec -T postgres pg_isready -U postgres 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $listo = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $listo) { throw 'PostgreSQL no respondió. Revisa: docker compose logs postgres' }

# --- 4. Cargar la base --------------------------------------------------------------------
$tablas = (& docker compose --project-directory $raiz --env-file $envFile exec -T postgres `
    psql -U postgres -d sistema_desarrollo -tAc "select count(*) from information_schema.tables where table_schema='public'").Trim()
if ($tablas -ne '0' -and -not $Recargar) {
    Write-Paso "La base del contenedor ya tiene $tablas tablas: no se recarga (usa -Recargar para reemplazarla)"
} else {
    Write-Paso 'Cargando la copia en el PostgreSQL del contenedor'
    Invoke-Compose cp $dump postgres:/tmp/carga.dump
    # --clean reemplaza lo existente; --role hace que las tablas pertenezcan al usuario de la aplicación.
    & docker compose --project-directory $raiz --env-file $envFile exec -T postgres `
        pg_restore -U postgres -d sistema_desarrollo --clean --if-exists --no-owner --no-privileges --role=sistema_app /tmp/carga.dump
    if ($LASTEXITCODE -ne 0) { Write-Warning 'pg_restore terminó con advertencias; revisa los mensajes de arriba.' }
    Invoke-Compose exec -T postgres rm -f /tmp/carga.dump
}

# --- 5. Imágenes subidas ------------------------------------------------------------------
if (Test-Path $uploadsLocal) {
    Write-Paso 'Copiando imágenes de productos, marcas y categorías'
    Invoke-Compose cp "$uploadsLocal\." backend:/app/wwwroot/uploads
    # El backend corre sin root: los archivos deben ser suyos para poder reemplazarlos.
    Invoke-Compose exec -T -u root backend sh -c 'chown -R "$APP_UID" /app/wwwroot/uploads'
}

Write-Paso 'Reiniciando el backend'
Invoke-Compose restart backend

Write-Host "`nListo. Abre http://localhost" -ForegroundColor Green
Write-Host 'Ver logs:      docker compose --env-file .env.docker-local logs -f backend'
Write-Host 'Detener:       docker compose --env-file .env.docker-local down'
Write-Host 'La base y las fotos del contenedor están en volúmenes externos: "down -v" no las borra.'
Write-Host 'Borrarlas a propósito: docker volume rm pos_postgres_data pos_uploads (tu PostgreSQL de Windows no se toca)'
