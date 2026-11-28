#!/usr/bin/env bash
# 把本机工作区同步到局域网 OpenCloud，并确认那边的应用还能打开。
# OpenCloud 与生产共用 dengxian_mvp，这里不跑 Alembic，也不改库。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${OPENCLOUD_DEST:-openclaw:/home/lovecactus/projects/idle-xianxia/}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=8)

cd "$ROOT"

echo "== sync =="
rsync -a \
  --exclude '.git/' \
  --exclude 'node_modules/' \
  --exclude '.venv/' \
  --exclude '__pycache__/' \
  --exclude '*.pyc' \
  --exclude '.DS_Store' \
  --exclude 'character_designer.db' \
  --exclude 'mvp/dist/' \
  --exclude 'mvp/tests/breakthrough-pill.test.ts' \
  --exclude 'design-docs/graph/' \
  -e "ssh -o BatchMode=yes -o ConnectTimeout=8" \
  ./ "$DEST"
echo "sync_exit=0"

echo "== app =="
"${SSH[@]}" openclaw "bash -s" <<'EOF'
set -uo pipefail
fail=0
check() {
  local name="$1" url="$2" code
  code="$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "$url" || true)"
  [[ -n "$code" ]] || code="000"
  echo "$name $code"
  [[ "$code" == "200" ]] || fail=1
}
check app_3210 http://127.0.0.1:3210/
check admin_3210 http://127.0.0.1:3210/admin
exit "$fail"
EOF
