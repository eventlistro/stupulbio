#!/usr/bin/env bash
# Pregătește media pentru scroll-scrubbing. Sursele sunt în media-src/ (copii, originalele rămân în Downloads).
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=media-src
OUT=public/media
mkdir -p "$OUT/video" "$OUT/poster" "$OUT/frames"
for f in "$SRC"/*.mp4; do
  b=$(basename "$f" .mp4)
  # mobil 720x1280, desktop 1280x720 (rezoluție nativă)
  echo "→ $b"
  # H.264: fiecare cadru keyframe (-g 1) ca seek-ul la scroll să fie instant, fără audio
  ffmpeg -v error -y -i "$f" -an -c:v libx264 -preset veryslow -crf 26 -g 1 -keyint_min 1 -sc_threshold 0 \
    -pix_fmt yuv420p -profile:v high -movflags +faststart "$OUT/video/$b.mp4"
  # VP9 WebM
  ffmpeg -v error -y -i "$f" -an -c:v libvpx-vp9 -b:v 0 -crf 47 -g 1 -row-mt 1 -deadline good -cpu-used 2 \
    -pix_fmt yuv420p "$OUT/video/$b.webm"
  # Poster din primul cadru
  ffmpeg -v error -y -i "$f" -frames:v 1 -q:v 3 "$OUT/poster/$b.jpg"
  TMP=$(mktemp -d)
  ffmpeg -v error -y -i "$f" -frames:v 1 "$TMP/p.png"
  cwebp -quiet -q 78 "$TMP/p.png" -o "$OUT/poster/$b.webp"
  # Secvență de cadre (pentru motorul canvas, iOS/Safari): un cadru din două → 61 cadre
  mkdir -p "$OUT/frames/$b"; rm -f "$OUT/frames/$b"/*.webp
  case "$b" in *-mobil) SCALE="540:960";; *) SCALE="1280:720";; esac
  ffmpeg -v error -y -i "$f" -vf "select='not(mod(n\,2))',scale=$SCALE:flags=lanczos" -fps_mode vfr "$TMP/%03d.png"
  for png in "$TMP"/[0-9]*.png; do cwebp -quiet -q 62 -m 6 "$png" -o "$OUT/frames/$b/$(basename "$png" .png).webp"; done
  rm -rf "$TMP"
done
echo; echo "Dimensiuni (octeți):"; for x in "$OUT"/video/* "$OUT"/poster/*; do printf "%9d  %s\n" "$(stat -f%z "$x")" "$x"; done; du -sh "$OUT"/frames/*
