#!/bin/bash
# 后台循环播放 Carefree。play 脱离当前终端，stop 只停这一首。
set -euo pipefail

TRACK="/tmp/dengxian-carefree.mp3"
PIDFILE="/tmp/dengxian-carefree.pid"
VOLUME="0.3"

stop_track() {
  if [[ -f "$PIDFILE" ]]; then
    local pid
    pid="$(cat "$PIDFILE" 2>/dev/null || true)"
    if [[ -n "${pid}" ]]; then
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$PIDFILE"
  fi
  pkill -f "$TRACK" 2>/dev/null || true
}

play_track() {
  if [[ ! -f "$TRACK" ]]; then
    echo "找不到 $TRACK" >&2
    exit 1
  fi
  if pgrep -f "$TRACK" >/dev/null 2>&1; then
    echo "已在循环：$TRACK"
    exit 0
  fi
  python3 - "$TRACK" "$PIDFILE" "$VOLUME" << 'PY'
import os, sys
track, pidfile, volume = sys.argv[1:]
if os.fork() > 0:
    os._exit(0)
os.setsid()
if os.fork() > 0:
    os._exit(0)
fd = os.open("/tmp/dengxian-carefree.log", os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
os.dup2(fd, 1)
os.dup2(fd, 2)
os.close(0)
cmd = (
    f"echo $$ > {pidfile}; "
    f"while true; do /usr/bin/afplay -v {volume} {track}; done"
)
os.execv("/bin/bash", ["bash", "-c", cmd])
PY
  echo "开始循环：$TRACK ，音量 $VOLUME"
}

case "${1:-}" in
  play) play_track ;;
  stop) stop_track; echo "已停止" ;;
  *)
    echo "用法: tools/carefree.sh play|stop" >&2
    exit 2
    ;;
esac
