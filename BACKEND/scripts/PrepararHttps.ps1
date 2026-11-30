param([Parameter(Mandatory = $true)][string]$LanIp, [string]$MkcertPath = '', [switch]$InstallTrust)
$ErrorActionPreference = 'Stop'
$workspace = Split-Path $PSScriptRoot -Parent
$certFolder = Join-Path $workspace '.certs'
$ip = $null
if (-not [System.Net.IPAddress]::TryParse($LanIp, [ref]$ip) -or $ip.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork -or [System.Net.IPAddress]::IsLoopback($ip)) {
    throw 'LanIp debe ser la direccion IPv4 de esta PC en la red del telefono.'
}
if (-not $MkcertPath) {
    $localTool = Join-Path $workspace '.tools/mkcert.exe'
    if (Test-Path -LiteralPath $localTool) { $MkcertPath = $localTool }
    elseif (Get-Command mkcert -ErrorAction SilentlyContinue) { $MkcertPath = (Get-Command mkcert).Source }
    else { throw 'Instala mkcert desde https://github.com/FiloSottile/mkcert o coloca el ejecutable oficial en BACKEND/.tools/mkcert.exe.' }
}
if ($InstallTrust) {
    # Registra explicitamente la CA local como confiable en esta computadora.
    # Java no participa en esta aplicacion: no modificar su almacen de certificados.
    $previousStores = $env:TRUST_STORES
    try {
        $env:TRUST_STORES = 'system'
        & $MkcertPath -install
        if ($LASTEXITCODE -ne 0) { throw 'No se pudo instalar la autoridad local.' }
    } finally { $env:TRUST_STORES = $previousStores }
}
[IO.Directory]::CreateDirectory($certFolder) | Out-Null
& $MkcertPath -cert-file (Join-Path $certFolder 'dev-cert.pem') -key-file (Join-Path $certFolder 'dev-key.pem') localhost 127.0.0.1 ::1 $LanIp
if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el certificado.' }
$authorityFolder = & $MkcertPath -CAROOT
if ($LASTEXITCODE -ne 0) { throw 'No se pudo localizar la autoridad.' }
# Solo el certificado publico; nunca copiar rootCA-key.pem.
Copy-Item -LiteralPath (Join-Path $authorityFolder 'rootCA.pem') -Destination (Join-Path $certFolder 'rootCA.pem')
Copy-Item -LiteralPath (Join-Path $certFolder 'rootCA.pem') -Destination (Join-Path $certFolder 'rootCA.crt')
Set-Content -LiteralPath (Join-Path $certFolder 'lan-ip.txt') -Value $LanIp -Encoding ASCII
Write-Output "Certificados preparados en $certFolder. Instala solo rootCA.pem en el telefono de prueba."
Write-Output "Frontend: https://${LanIp}:5174. No transfieras claves privadas al telefono."
