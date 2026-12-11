#!/bin/bash
# 奇遇句子后台跑。不带 --force，已写入的跳过，中断的从 partial 续写。
# 整轮非 0 退出就等 60 秒再跑一轮。

set -u
ROOT="/Users/weiyang/Projects/demo/idle-xianxia"
PY="/usr/local/bin/python3"
LOG="/tmp/encounter-prose-run.log"
PIDFILE="/tmp/encounter-prose-run.pid"

cd "$ROOT"
echo $$ > "$PIDFILE"
echo "$(date '+%Y-%m-%d %H:%M:%S') 启动 pid=$$" >> "$LOG"

attempt=0
while true; do
  attempt=$((attempt + 1))
  echo "$(date '+%Y-%m-%d %H:%M:%S') 第${attempt}轮" >> "$LOG"
  "$PY" -u tools/event-gen/encounter_prose_gen.py >> "$LOG" 2>&1
  code=$?
  if [ "$code" -eq 0 ]; then
    echo "$(date '+%Y-%m-%d %H:%M:%S') 全部写完" >> "$LOG"
    exit 0
  fi
  echo "$(date '+%Y-%m-%d %H:%M:%S') 退出码 ${code}，60秒后重试" >> "$LOG"
  sleep 60
done
