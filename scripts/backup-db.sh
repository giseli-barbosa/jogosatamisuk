# scripts/backup-db.sh
# Backup consistente do SQLite do Jogos Atamis (seguro com WAL ativo).
# Invocação: sh scripts/backup-db.sh
# Cron sugerido: 0 4 * * * /bin/sh /caminho/jogos-atamis/scripts/backup-db.sh
#
# Modos:
#   Produção (padrão): lê do volume Docker nomeado jogos-atamis_jogos-db
#   Desenvolvimento:   defina DB_PATH=/caminho/para/dev.db
#
# Variáveis opcionais:
#   VOLUME_NAME     (padrão: jogos-atamis_jogos-db)
#   BACKUP_DIR      (padrão: ./backup)
#   RETENTION_DAYS  (padrão: 14)
#   DB_PATH         (se definido, faz backup deste arquivo em vez do volume)
#   ALPINE_IMAGE    (padrão: alpine:3.20)

set -eu

VOLUME_NAME="${VOLUME_NAME:-jogos-atamis_jogos-db}"
BACKUP_DIR="${BACKUP_DIR:-./backup}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
ALPINE_IMAGE="${ALPINE_IMAGE:-alpine:3.20}"
DB_PATH="${DB_PATH:-}"

log() { printf '[backup-db] %s\n' "$1"; }
die() { printf '[backup-db] ERRO: %s\n' "$1" >&2; exit 1; }

command -v docker >/dev/null 2>&1 || die "docker não encontrado no PATH"

mkdir -p "$BACKUP_DIR" || die "não foi possível criar $BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"

LOCK_DIR="$BACKUP_DIR/.lock"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  die "outro backup já está em andamento (lock: $LOCK_DIR)"
fi
cleanup() { rmdir "$LOCK_DIR" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT_NAME="jogos-${STAMP}.db"
OUT_PATH="/backup/${OUT_NAME}"

if [ -n "$DB_PATH" ]; then
  [ -f "$DB_PATH" ] || die "DB_PATH não existe: $DB_PATH"
  DB_DIR="$(cd "$(dirname "$DB_PATH")" && pwd)"
  DB_FILE="$(basename "$DB_PATH")"
  MOUNT_ARG="${DB_DIR}:/data"
  SRC_PATH="/data/${DB_FILE}"
  log "modo desenvolvimento: $DB_PATH"
else
  docker volume inspect "$VOLUME_NAME" >/dev/null 2>&1 || die "volume não existe: $VOLUME_NAME"
  MOUNT_ARG="${VOLUME_NAME}:/data"
  SRC_PATH="/data/jogos.db"
  log "modo produção: volume $VOLUME_NAME"
fi

log "gerando backup ${OUT_NAME}.gz"
docker run --rm \
  -e SRC="$SRC_PATH" \
  -e OUT="$OUT_PATH" \
  -v "$MOUNT_ARG" \
  -v "$BACKUP_DIR:/backup" \
  "$ALPINE_IMAGE" sh -c '
    set -eu
    apk add --no-cache sqlite >/dev/null 2>&1
    sqlite3 "$SRC" ".backup $OUT"
    RESULT="$(sqlite3 "$OUT" "PRAGMA integrity_check;")"
    if [ "$RESULT" != "ok" ]; then
      printf "integrity_check falhou: %s\n" "$RESULT" >&2
      rm -f "$OUT"
      exit 1
    fi
    gzip -f "$OUT"
  ' || die "falha ao gerar/validar o backup"

FINAL="$BACKUP_DIR/${OUT_NAME}.gz"
[ -f "$FINAL" ] || die "arquivo final não encontrado: $FINAL"
SIZE="$(wc -c < "$FINAL" | tr -d ' ')"
log "backup ok: $FINAL (${SIZE} bytes)"

log "removendo backups com mais de ${RETENTION_DAYS} dias"
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'jogos-*.db.gz' -mtime "+${RETENTION_DAYS}" -exec rm -f {} + 2>/dev/null || true

log "concluído"
exit 0