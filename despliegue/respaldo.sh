#!/usr/bin/env bash
# Respaldo completo del sistema: base de datos + fotos subidas.
#
#   ./despliegue/respaldo.sh               respalda y sube a S3 (necesita S3_BUCKET en el .env)
#   ./despliegue/respaldo.sh --solo-local  respalda solo en el disco del servidor (pruebas)
#
# Variables (en el .env del proyecto o en el entorno):
#   S3_BUCKET          nombre del bucket, p. ej. pos-respaldos-minegocio
#   RESPALDO_DIR       carpeta local de respaldos (por defecto /var/backups/pos)
#   RESPALDO_DIAS      días que se conservan en el disco del servidor (por defecto 7)
#   HEALTHCHECK_URL    opcional: URL que se llama si el respaldo terminó bien (aviso si deja de llegar)
#
# Programado con cron todos los días a las 3:00 (ver despliegue/README.md).
set -euo pipefail
# Si algo falla, decirlo siempre (nunca terminar en silencio).
trap 'echo "[$(date "+%F %T")] ERROR: el respaldo falló en la línea $LINENO" >&2' ERR

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Solo en Git Bash (Windows): Docker necesita la ruta como C:/... (en Linux no hace nada).
if command -v cygpath > /dev/null; then RAIZ="$(cygpath -m "$RAIZ")"; export MSYS_NO_PATHCONV=1; fi
ENV_FILE="${ENV_FILE:-$RAIZ/.env}"
SOLO_LOCAL=false
[[ "${1:-}" == "--solo-local" ]] && SOLO_LOCAL=true

# Lee una variable del .env sin ejecutarlo (la cadena de conexión tiene ; y = que romperían "source").
# "|| true": una variable opcional ausente no debe cerrar el script (set -e + pipefail).
leer_env() { { grep -E "^$1=" "$ENV_FILE" 2>/dev/null || true; } | tail -1 | cut -d= -f2- | tr -d '\r'; }
S3_BUCKET="${S3_BUCKET:-$(leer_env S3_BUCKET)}"
HEALTHCHECK_URL="${HEALTHCHECK_URL:-$(leer_env HEALTHCHECK_URL)}"
BASE="$(leer_env POSTGRES_DB)"; BASE="${BASE:-sistema_desarrollo}"
DESTINO="${RESPALDO_DIR:-/var/backups/pos}"
DIAS="${RESPALDO_DIAS:-7}"
FECHA="$(date -u +%Y%m%d-%H%M%S)"

compose() { docker compose --project-directory "$RAIZ" --env-file "$ENV_FILE" "$@"; }
log() { echo "[$(date '+%F %T')] $*"; }
fallo() { log "ERROR: $*"; exit 1; }

[[ -f "$ENV_FILE" ]] || fallo "No existe $ENV_FILE"
if ! $SOLO_LOCAL; then
  [[ -n "$S3_BUCKET" ]] || fallo "Configura S3_BUCKET en $ENV_FILE o usa --solo-local"
  command -v aws >/dev/null || fallo "Falta la AWS CLI (aws)"
fi

mkdir -p "$DESTINO"
chmod 700 "$DESTINO"   # contiene datos de clientes y hashes de contraseñas
umask 077

DUMP="$DESTINO/db-$FECHA.dump"
FOTOS="$DESTINO/uploads-$FECHA.tar.gz"
trap 'rm -f "$DUMP.tmp" "$FOTOS.tmp"' EXIT

# 1. Base de datos. pg_dump toma una foto consistente aunque el sistema esté en uso.
log "Respaldando la base '$BASE'..."
# Se escribe en un archivo dentro del contenedor (no por tubería) para que incluya su índice interno.
compose exec -T postgres pg_dump -U postgres -d "$BASE" -Fc -f /tmp/respaldo.dump || fallo "pg_dump falló"
# Comprobar que el archivo se puede leer antes de darlo por bueno.
compose exec -T postgres pg_restore --list /tmp/respaldo.dump > /dev/null || fallo "El respaldo generado está dañado"
compose cp postgres:/tmp/respaldo.dump "$DUMP.tmp" > /dev/null || fallo "No se pudo copiar el respaldo"
compose exec -T postgres rm -f /tmp/respaldo.dump
mv "$DUMP.tmp" "$DUMP"

# 2. Fotos subidas (no están en la base de datos).
log "Respaldando las fotos..."
compose exec -T backend tar -C /app/wwwroot/uploads -cf - . | gzip > "$FOTOS.tmp" || fallo "No se pudieron empaquetar las fotos"
gzip -t "$FOTOS.tmp" || fallo "El paquete de fotos está dañado"
mv "$FOTOS.tmp" "$FOTOS"

log "Generado: $(du -h "$DUMP" | cut -f1) base, $(du -h "$FOTOS" | cut -f1) fotos"

# 3. Copia fuera del servidor. S3 conserva 30 días (regla de ciclo de vida del bucket).
if ! $SOLO_LOCAL; then
  log "Subiendo a s3://$S3_BUCKET ..."
  aws s3 cp "$DUMP"  "s3://$S3_BUCKET/postgres/$(basename "$DUMP")"  --only-show-errors || fallo "No se pudo subir la base a S3"
  aws s3 cp "$FOTOS" "s3://$S3_BUCKET/uploads/$(basename "$FOTOS")" --only-show-errors || fallo "No se pudieron subir las fotos a S3"
fi

# 4. En el disco del servidor solo se guardan los últimos días.
find "$DESTINO" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +"$DIAS" -delete

# 5. Aviso de "todo bien". Si deja de llegar, el servicio de monitoreo avisa por correo.
if [[ -n "$HEALTHCHECK_URL" ]]; then curl -fsS -m 10 --retry 3 "$HEALTHCHECK_URL" > /dev/null || log "Aviso: no se pudo notificar al monitoreo"; fi

log "Respaldo completo."
