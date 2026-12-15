#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! curl -fsS http://127.0.0.1:4174/examples >/dev/null 2>&1; then
  node tools/studio.js &
  server=$!
  trap 'kill "$server" 2>/dev/null' EXIT
  for attempt in {1..50}; do
    curl -fsS http://127.0.0.1:4174/examples >/dev/null 2>&1 && break
    sleep 0.1
  done
fi
open -na "Google Chrome" --args --app=http://127.0.0.1:4174/
if [[ -n "$server" ]]; then wait "$server"; fi
