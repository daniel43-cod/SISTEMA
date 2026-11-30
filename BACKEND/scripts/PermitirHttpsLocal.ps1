[CmdletBinding(SupportsShouldProcess = $true)]
param([Parameter(Mandatory = $true)][string]$LanIp, [ValidateRange(1024,65535)][int]$Port = 5174)
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Ejecuta este script desde PowerShell como administrador para crear la regla del firewall.'
}
$ip = $null
if (-not [Net.IPAddress]::TryParse($LanIp, [ref]$ip) -or $ip.AddressFamily -ne [Net.Sockets.AddressFamily]::InterNetwork -or [Net.IPAddress]::IsLoopback($ip)) {
    throw 'LanIp debe ser la IPv4 de esta PC en la red local.'
}
$nodePath = (Get-Command node -ErrorAction Stop).Source
$name = "SISTEMA-HTTPS-LAN-$Port"
if (Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue) {
    Write-Output "La regla $name ya existe. No se modifica automaticamente."
    return
}
if ($PSCmdlet.ShouldProcess("Node en ${LanIp}:$Port, solo LocalSubnet", 'Permitir HTTPS local en el firewall')) {
    New-NetFirewallRule -Name $name -DisplayName "SISTEMA HTTPS desarrollo LAN $Port" -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -LocalAddress $LanIp -RemoteAddress LocalSubnet -Program $nodePath -Profile Any | Out-Null
    Write-Output "Regla $name creada. La API no se expone a la red."
}
