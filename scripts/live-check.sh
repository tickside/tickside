#!/bin/sh
# Runs the contract tests against the real sources (`pnpm test:live`) and, when one fails, shows a
# macOS notification and keeps the output, so a source that changed its format is found before a
# user meets it (ADR 0022). Meant for a daily launchd job; docs/architecture/data-layer.md
# 「主動發現格式改變」 says how to install one.
set -u
repo="$(cd "$(dirname "$0")/.." && pwd)"
log_dir="${HOME}/Library/Logs/tickside"
mkdir -p "$log_dir"
log="$log_dir/live-check-$(date +%Y%m%d-%H%M).log"
cd "$repo" || exit 1
# launchd starts with a bare PATH: mise provides the project's Node and pnpm.
export PATH="${HOME}/.local/share/mise/shims:${HOME}/Library/pnpm:/opt/homebrew/bin:/usr/local/bin:${PATH}"
# Offline (asleep, no Wi-Fi): every test would fail for that, not for a changed format. Skip.
if ! curl -sS -o /dev/null --max-time 15 https://www.twse.com.tw/ 2>>"$log"; then
  echo "offline: skipped" >>"$log"
  exit 0
fi
# Plain text: the count below reads the failed lines.
export NO_COLOR=1 FORCE_COLOR=0
if pnpm test:live >>"$log" 2>&1; then
  find "$log_dir" -name 'live-check-*.log' -mtime +14 -delete
  exit 0
fi
failed="$(grep -cE '^ +(×|✗)' "$log")"
if [ "$failed" -gt 0 ]; then
  message="${failed} 個契約測試失敗：資料來源可能改了格式。紀錄在 ${log}"
else
  message="契約測試沒有跑完（不是測試失敗，可能是環境問題）。紀錄在 ${log}"
fi
osascript -e "display notification \"${message}\" with title \"tickside\"" >/dev/null 2>&1
exit 1
