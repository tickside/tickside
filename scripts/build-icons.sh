#!/usr/bin/env bash
# Regenerates public/icon/*.png from design/icon.svg. Requires rsvg-convert (brew install librsvg).
set -euo pipefail
cd "$(dirname "$0")/.."
for size in 16 32 48 128; do
  rsvg-convert -w "$size" -h "$size" design/icon.svg -o "public/icon/$size.png"
done
