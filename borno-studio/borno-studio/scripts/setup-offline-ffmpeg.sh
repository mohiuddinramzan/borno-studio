#!/usr/bin/env bash
# Copies @ffmpeg/core ESM assets from node_modules into public/ffmpeg/
# so Borno Studio can transcode H.264/AAC MP4 completely offline (including Termux).
set -euo pipefail

SRC_DIR="node_modules/@ffmpeg/core/dist/esm"
DEST_DIR="public/ffmpeg"

if [ ! -f "$SRC_DIR/ffmpeg-core.js" ] || [ ! -f "$SRC_DIR/ffmpeg-core.wasm" ]; then
  echo "Error: $SRC_DIR not found. Run 'npm install' first." >&2
  exit 1
fi

mkdir -p "$DEST_DIR"
cp "$SRC_DIR/ffmpeg-core.js" "$DEST_DIR/ffmpeg-core.js"
cp "$SRC_DIR/ffmpeg-core.wasm" "$DEST_DIR/ffmpeg-core.wasm"

echo "Copied FFmpeg.wasm core assets to $DEST_DIR/ for offline MP4 export."
