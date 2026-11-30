# HTTPS de desarrollo en PC y telefono

El frontend usa HTTPS en el puerto 5174, y la API HTTPS en localhost:7272. Se conserva 5173 para el frontend HTTP anterior: no hace falta detenerlo para probar HTTPS. El telefono solo necesita acceder al frontend; /api y /uploads pasan por el proxy de Vite y la API no se expone a la LAN.

## Configuracion actual

- PC: https://localhost:5174
- Telefono en la misma red: https://10.193.46.103:5174
- Swagger: https://localhost:7272/swagger
- Certificados locales: BACKEND/.certs, excluidos de Git.
- Herramienta oficial mkcert v1.4.4: BACKEND/.tools, excluida de Git.
- La CA local ya esta instalada en el almacen de Windows. Node usa NODE_EXTRA_CA_CERTS, manteniendo secure: true en el proxy.
- Firewall: regla SISTEMA-HTTPS-LAN-5174 para Node, solo TCP 5174, direccion local 10.193.46.103 y origen LocalSubnet.

La direccion 10.193.46.103 es la IP Wi-Fi detectada al preparar este equipo. Si cambia, regenerar el certificado para la nueva IP y revisar la regla del firewall. Las IP de VirtualBox/WSL que Vite muestra no pertenecen al certificado ni son las direcciones para el telefono.

## Iniciar nuevamente

Desde BACKEND, en una terminal:

```powershell
.\scripts\IniciarBackendHttps.ps1
```

En otra terminal:

```powershell
.\scripts\IniciarFrontendHttps.ps1
```

El script del frontend configura el certificado, la clave y NODE_EXTRA_CA_CERTS antes de iniciar Node. El API_PROXY_TARGET de este proceso apunta a https://localhost:7272; no depende del valor HTTP que pudiera existir en un .env anterior. El frontend sigue consultando /api en el mismo origen.

Comprobacion con validacion TLS normal, sin ignorar certificados:

```powershell
.\scripts\ComprobarHttpsLocal.ps1
```

La comprobacion espera 200 en frontend/Swagger y 401 en un endpoint privado sin token. No inicia sesion ni registra operaciones.

## Instalar el certificado en el telefono

1. Copiar unicamente BACKEND/.certs/rootCA.crt al telefono, por ejemplo mediante USB.
2. En Android, abrir Ajustes y buscar Instalar certificado; seleccionar Certificado de CA e instalar rootCA.crt. El dispositivo puede pedir PIN y confirmacion de confianza. Los nombres exactos dependen del fabricante.
3. Cerrar y volver a abrir el navegador; entrar a https://10.193.46.103:5174 desde la misma red Wi-Fi.
4. Confirmar que la pagina abre sin advertencia de certificado. El permiso de camara se solicitara cuando se agregue el escaner; HTTPS no lo concede automaticamente.

En iPhone, instalar el perfil del certificado y habilitar su confianza en Ajustes > General > Informacion > Ajustes de confianza de certificados. Revisar las instrucciones vigentes de Apple para el dispositivo concreto.

No transferir dev-key.pem ni rootCA-key.pem. rootCA.crt y rootCA.pem son certificados publicos equivalentes; no contienen la clave privada. No publicar el directorio .certs ni servirlo desde wwwroot/public. Al terminar de usar esta CA de desarrollo, se puede retirar su confianza del telefono desde Ajustes.

## Preparar otra IP/equipo

Usar mkcert de su repositorio oficial. Si no esta instalado globalmente, el script busca BACKEND/.tools/mkcert.exe.

```powershell
.\scripts\PrepararHttps.ps1 -LanIp 192.168.1.10 -InstallTrust
```

InstallTrust registra explicitamente la CA de desarrollo en Windows. El script limita TRUST_STORES a system y no modifica Java. Puede aparecer la confirmacion de Windows para confiar en la CA. Si la CA ya esta instalada, se puede regenerar el certificado omitiendo InstallTrust.

Si el firewall impide el acceso del telefono, ejecutar desde PowerShell como administrador:

```powershell
.\scripts\PermitirHttpsLocal.ps1 -LanIp 192.168.1.10
```

El script no cambia reglas preexistentes automaticamente. Para una IP nueva, revisar y retirar/actualizar la regla anterior de SISTEMA antes de crear la correspondiente. No abrir el puerto de la API ni desactivar el firewall.

## Alcance

Estos certificados sirven para desarrollo en equipos controlados. Nginx/Compose de produccion no se modifica con este cambio: un VPS requiere dominio y un certificado publico. El perfil https-local de .NET sigue disponible para localhost usando dotnet dev-certs, pero para LAN se usan los PEM de mkcert y el perfil https.

El webhook publico de WhatsApp es independiente; consultar whatsapp-webhook-desarrollo.md. Este cambio no modifica JWT, FEL, datos de negocio ni migraciones.

Referencias: [mkcert](https://github.com/FiloSottile/mkcert) y [HTTPS en Vite](https://vite.dev/config/server-options#server-https).
