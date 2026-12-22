#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

mkdir -p "$dist_root/server" "$dist_root/pages" "$dist_root/.openai"
# Keep the Worker self-contained for both Sites ESM and Pages advanced mode.
(
  printf '/* Bundled bitmap subsets from Noto Sans SC and GNU Unifont.\n'
  cat "$project_root/third-party/NOTO.md" "$project_root/third-party/OFL-NotoSansSC.txt" \
      "$project_root/third-party/UNIFONT.md" "$project_root/third-party/OFL-Unifont.txt" \
      "$project_root/third-party/EMOJI.md" "$project_root/third-party/Apache-2.0.txt"
  printf '\n*/\n'
  cat "$project_root/worker/glyphs.js" "$project_root/worker/smooth-glyphs.js" "$project_root/worker/emoji-glyphs.js"
  sed '1,3{/^import /d;}' "$project_root/worker/png.js"
  sed '1{/^import /d;}' "$project_root/worker/index.js"
) > "$dist_root/server/index.js"
cp "$dist_root/server/index.js" "$dist_root/pages/_worker.js"
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"

echo "Built $dist_root/server/index.js and $dist_root/pages/_worker.js"
