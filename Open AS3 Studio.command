#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
umask 077
launch_dir=$(mktemp -d "${TMPDIR:-/tmp}/as3-studio.XXXXXX") || exit 1
launch_file="$launch_dir/open.html"
AS3_STUDIO_LAUNCH_FILE="$launch_file" node tools/studio.js &
server=$!
cleanup() {
  kill "$server" 2>/dev/null
  wait "$server" 2>/dev/null
  rm -f "$launch_file"
  rmdir "$launch_dir" 2>/dev/null
}
trap cleanup EXIT
for attempt in {1..100}; do
  [[ -f "$launch_file" ]] && break
  if ! kill -0 "$server" 2>/dev/null; then
    wait "$server"
    exit $?
  fi
  sleep 0.05
done
if [[ ! -f "$launch_file" ]]; then
  echo "Studio did not provide a launch page." >&2
  exit 1
fi
open -na "Google Chrome" --args --app="file://$launch_file" || exit 1
wait "$server"
