param([string]$LanIp = '', [ValidateRange(1024,65535)][int]$Port = 5174, [string]$ApiTarget = 'https://localhost:7272')
$ErrorActionPreference = 'Stop'
$workspace = Split-Path $PSScriptRoot -Parent
$frontend = Join-Path (Split-Path $workspace -Parent) 'Front-End.web/Front-End'
$certFolder = Join-Path $workspace '.certs'
foreach ($file in @('dev-cert.pem', 'dev-key.pem', 'rootCA.pem')) {
    if (-not (Test-Path -LiteralPath (Join-Path $certFolder $file))) { throw 'Primero ejecuta scripts/PrepararHttps.ps1.' }
}
if (-not $LanIp -and (Test-Path -LiteralPath (Join-Path $certFolder 'lan-ip.txt'))) { $LanIp = (Get-Content -LiteralPath (Join-Path $certFolder 'lan-ip.txt') -Raw).Trim() }
if ($ApiTarget -notmatch '^https?://(localhost|127\.0\.0\.1)(:\d+)?/?$') { throw 'ApiTarget debe apuntar a la API local de esta computadora.' }
# Node valida la API HTTPS usando la CA; no se desactiva la validacion TLS.
$env:NODE_EXTRA_CA_CERTS = Join-Path $certFolder 'rootCA.pem'
$env:DEV_HTTPS_CERT = Join-Path $certFolder 'dev-cert.pem'
$env:DEV_HTTPS_KEY = Join-Path $certFolder 'dev-key.pem'
$env:API_PROXY_TARGET = $ApiTarget
Write-Output "PC: https://localhost:$Port"
if ($LanIp) { Write-Output "Telefono (misma red): https://${LanIp}:$Port" }
Push-Location $frontend
try { npm run dev -- --port $Port } finally { Pop-Location }
