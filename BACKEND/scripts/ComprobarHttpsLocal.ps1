param([ValidateRange(1024,65535)][int]$Port = 5174)
$ErrorActionPreference = 'Stop'
$workspace = Split-Path $PSScriptRoot -Parent
$lanFile = Join-Path $workspace '.certs/lan-ip.txt'
$targets = @("https://localhost:$Port/", 'https://localhost:7272/swagger/index.html')
if (Test-Path -LiteralPath $lanFile) {
    $lanIp = (Get-Content -LiteralPath $lanFile -Raw).Trim()
    $targets += "https://${lanIp}:$Port/"
}
# Usa el almacen de confianza de Windows; no omite errores TLS.
foreach ($target in $targets) {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $target -TimeoutSec 10
    if ($response.StatusCode -ne 200) { throw "Respuesta inesperada de $target" }
    Write-Output "HTTPS validado: $target (200)"
}
try {
    $response = Invoke-WebRequest -UseBasicParsing -Uri "https://localhost:$Port/api/Cliente/listar" -TimeoutSec 10
    throw "El endpoint privado respondio $($response.StatusCode) sin autenticacion."
} catch {
    if ($null -eq $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 401) { throw }
    Write-Output 'Proxy HTTPS validado: endpoint privado protegido (401).'
}
