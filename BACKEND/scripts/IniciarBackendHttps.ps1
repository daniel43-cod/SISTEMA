param()
$ErrorActionPreference = 'Stop'
$workspace = Split-Path $PSScriptRoot -Parent
foreach ($name in @('dev-cert.pem', 'dev-key.pem')) {
    if (-not (Test-Path -LiteralPath (Join-Path $workspace ".certs/$name"))) {
        throw 'Primero prepara los certificados con scripts/PrepararHttps.ps1.'
    }
}
Push-Location $workspace
try { dotnet run --project API_SISTEMA --launch-profile https }
finally { Pop-Location }
