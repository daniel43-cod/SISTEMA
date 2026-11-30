#!/usr/bin/env bash
# Restaura la base de datos y las fotos desde un respaldo. REEMPLAZA los datos actuales.
#
#   ./despliegue/restaurar.sh --ultimo-s3                 descarga el respaldo más reciente de S3
#   ./despliegue/restaurar.sh db-20261130-030000.dump [uploads-20261130-030000.tar.gz]
#
# El sistema queda detenido durante la restauración (el backend se apaga y vuelve a iniciar).
set -euo pipefail
trap 'echo "[$(date "+%F %T")] ERROR: la restauración falló en la línea $LINENO" >&2' ERR

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Solo en Git Bash (Windows): Docker necesita la ruta como C:/... (en Linux no hace nada).
if command -v cygpath > /dev/null; then RAIZ="$(cygpath -m "$RAIZ")"; export MSYS_NO_PATHCONV=1; fi
ENV_FILE="${ENV_FILE:-$RAIZ/.env}"
# "|| true": una variable opcional ausente no debe cerrar el script (set -e + pipefail).
leer_env() { { grep -E "^$1=" "$ENV_FILE" 2>/dev/null || true; } | tail -1 | cut -d= -f2- | tr -d '\r'; }
S3_BUCKET="${S3_BUCKET:-$(leer_env S3_BUCKET)}"
BASE="$(leer_env POSTGRES_DB)"; BASE="${BASE:-sistema_desarrollo}"
ROL="$(leer_env POSTGRES_USER)"; ROL="${ROL:-sistema_app}"
compose() { docker compose --project-directory "$RAIZ" --env-file "$ENV_FILE" "$@"; }
log() { echo "[$(date '+%F %T')] $*"; }
fallo() { log "ERROR: $*"; exit 1; }

[[ $# -ge 1 ]] || fallo "Uso: $0 --ultimo-s3 | archivo.dump [fotos.tar.gz]"

if [[ "$1" == "--ultimo-s3" ]]; then
  [[ -n "$S3_BUCKET" ]] || fallo "Configura S3_BUCKET"
  TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
  ultimo_db="$(aws s3 ls "s3://$S3_BUCKET/postgres/" | awk '{print $4}' | grep '^db-' | sort | tail -1)"
  [[ -n "$ultimo_db" ]] || fallo "No hay respaldos en s3://$S3_BUCKET/postgres/"
  fotos_nombre="uploads-${ultimo_db#db-}"; fotos_nombre="${fotos_nombre%.dump}.tar.gz"
  log "Descargando $ultimo_db ..."
  aws s3 cp "s3://$S3_BUCKET/postgres/$ultimo_db" "$TMP/$ultimo_db" --only-show-errors
  DUMP="$TMP/$ultimo_db"; FOTOS=""
  if aws s3 cp "s3://$S3_BUCKET/uploads/$fotos_nombre" "$TMP/$fotos_nombre" --only-show-errors 2>/dev/null; then FOTOS="$TMP/$fotos_nombre"; fi
else
  DUMP="$1"; FOTOS="${2:-}"
fi
[[ -s "$DUMP" ]] || fallo "No existe o está vacío: $DUMP"

compose cp "$DUMP" postgres:/tmp/restaurar.dump > /dev/null || fallo "No se pudo copiar el respaldo al contenedor"
compose exec -T postgres pg_restore --list /tmp/restaurar.dump > /dev/null || fallo "El archivo no es un respaldo válido de PostgreSQL"

echo
echo "  Se va a REEMPLAZAR la base '$BASE' con: $(basename "$DUMP")"
[[ -n "$FOTOS" ]] && echo "  y las fotos con: $(basename "$FOTOS")"
echo "  Los datos actuales se perderán."
if [[ "${CONFIRMAR:-}" != "RESTAURAR" ]]; then
  read -r -p "  Escribe RESTAURAR para continuar: " respuesta
  [[ "$respuesta" == "RESTAURAR" ]] || fallo "Cancelado."
fi

log "Deteniendo el backend..."
compose stop backend

log "Restaurando la base..."
compose exec -T postgres pg_restore -U postgres -d "$BASE" --clean --if-exists --no-owner --no-privileges \
  --role="$ROL" --single-transaction --exit-on-error /tmp/restaurar.dump || { compose start backend; fallo "pg_restore falló; la base quedó como estaba (transacción única)."; }
compose exec -T postgres rm -f /tmp/restaurar.dump

if [[ -n "$FOTOS" ]]; then
  log "Restaurando las fotos..."
  gzip -t "$FOTOS" || fallo "El paquete de fotos está dañado"
  compose run --rm -T --no-deps --user root --entrypoint sh backend -c \
    'tar -C /app/wwwroot/uploads --overwrite -xf - && chown -R "$APP_UID" /app/wwwroot/uploads' \
    < <(gunzip -c "$FOTOS")
fi

log "Iniciando el backend..."
compose start backend
log "Restauración completa."
