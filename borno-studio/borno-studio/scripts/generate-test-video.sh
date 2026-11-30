#!/usr/bin/env bash
# Generates a lightweight 5-second 720p H.264 + AAC test video with audio tone
# for testing video import, Bengali subtitle synchronization, and MP4 export.
set -euo pipefail

OUT="${1:-public/samples/test-video.mp4}"
mkdir -p "$(dirname "$OUT")"

ffmpeg -y \
  -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=5" \
  -f lavfi -i "sine=frequency=440:duration=5" \
  -c:v libx264 -preset fast -crf 26 -pix_fmt yuv420p \
  -c:a aac -b:a 96k \
  -movflags +faststart \
  "$OUT"

echo "Generated synthetic test video at: $OUT"
