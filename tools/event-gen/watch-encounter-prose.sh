#!/bin/bash
# 每小时看一次奇遇生成。进程还在就只记一笔。不在、又没写完，就 nohup 拉起。

set -u
ROOT="/Users/weiyang/Projects/demo/idle-xianxia"
PY="/usr/local/bin/python3"
RUN="$ROOT/tools/event-gen/run-encounter-prose.sh"
JSON="$ROOT/tools/event-gen/out/encounter-prose.json"
LOG="/tmp/encounter-prose-run.log"
WATCH="/tmp/encounter-prose-watch.log"
PIDFILE="/tmp/encounter-prose-run.pid"
LOCK="/tmp/encounter-prose-watch.lockdir"

if ! mkdir "$LOCK" 2>/dev/null; then
  exit 0
fi
trap 'rmdir "$LOCK"' EXIT

stamp() { date '+%Y-%m-%d %H:%M:%S'; }

alive() {
  [ -n "${1:-}" ] && kill -0 "$1" 2>/dev/null
}

status_line() {
  "$PY" - "$JSON" << 'PY'
import json, sys
from pathlib import Path
need = [
    "赤灵狐", "热泉石沿", "断脉石台", "雾林浅径", "泉井石栏", "干裂土坪", "无影谷口", "乱石滩",
    "火折", "冷面玉简", "长明灯", "汲水瓶", "镇土印", "空铃", "混沌珠", "青囊",
    "白灵狐", "墨鳞蛟", "金背鼠", "土鸣", "空羽", "混沌兽", "青林鹿",
]
path = Path(sys.argv[1])
data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
have = [name for name in need if name in data]
missing = [name for name in need if name not in data]
print(f"{len(have)}/23")
print("缺 " + ("、".join(missing) if missing else "无"))
PY
}

pid=""
if [ -f "$PIDFILE" ]; then
  pid="$(tr -d '[:space:]' < "$PIDFILE")"
fi

progress="$(status_line | tr '\n' ' ')"
if alive "$pid" || pgrep -f 'tools/event-gen/encounter_prose_gen.py' >/dev/null 2>&1; then
  echo "$(stamp) 在跑 pid=${pid:-未知} $progress" >> "$WATCH"
  exit 0
fi

missing="$(status_line | tail -n 1)"
if [ "$missing" = "缺 无" ]; then
  echo "$(stamp) 23条都在，不再启动" >> "$WATCH"
  exit 0
fi

echo "$(stamp) 未在跑，$progress ，重新启动" >> "$WATCH"
nohup "$RUN" >> "$LOG" 2>&1 &
echo $! > "$PIDFILE"
echo "$(stamp) 已启动 pid=$!" >> "$WATCH"
