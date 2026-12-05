#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
game_port=8790
data_dir="$PWD/.evm-rainport-assembly"
log_file="$data_dir/server.log"
local_url="http://127.0.0.1:$game_port/"
mkdir -p "$data_dir"

game_ready() {
  curl --noproxy '*' --fail --silent --max-time 2 -D - -o /dev/null "$local_url" |
    grep -iq '^x-rainport-mode: ethereum-multiplayer'
}

(
  flock --nonblock 9 || exit 0
  if game_ready; then
    exit 0
  fi

  nohup env RAINPORT_LEDGER=evm RAINPORT_RPC_URL= RAINPORT_OPEN_BROWSER=0 \
    PORT="$game_port" RPC_PORT=8558 RAINPORT_DATA="$data_dir" \
    node play.mjs </dev/null >>"$log_file" 2>&1 9>&- &
  game_pid=$!

  for ((attempt=1; attempt<=120; attempt++)); do
    if game_ready; then
      echo "弯道档案已启动。请从 Ports 面板打开 $game_port 端口。"
      exit 0
    fi
    if ! kill -0 "$game_pid" 2>/dev/null; then
      tail -n 15 "$log_file"
      exit 1
    fi
    sleep 1
  done

  echo "游戏还在启动。启动日志位于 $log_file" >&2
) 9>"$data_dir/start.lock"
