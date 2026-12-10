#!/usr/bin/env bash
# Turns a sing-along video (lyrics on screen) into files the app imports: an UltraStar chart,
# the music without the singer, and the singer on their own (played as the guide).
#
#   scripts/video/video2song.sh VIDEO "Title" ["Artist"]
#
# Output: ~/Music/Music Lessons songs/<Title>/  (<Title>.txt, "<Title> - music.mp3", "<Title> - singer.mp3")
# Work files, kept so a chart can be rebuilt quickly: ~/Music/Music Lessons songs/.work/<Title>/
#   words.json    what was heard (faster-whisper); delete it to transcribe again
#   patches.txt   optional, one "old words => new words" per row ("/" and "+" mark line breaks)
#   lines.txt     optional, the lyrics one line per row: line breaks go exactly there
# Re-running skips the slow steps that are done (separation, OCR, transcription) and rebuilds the chart.
# Needs the venv: cd scripts/video && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python \
#   torch torchaudio "demucs==4.0.1" faster-whisper librosa soundfile rapidocr-onnxruntime opencv-python-headless
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
PY="$here/.venv/bin/python"
video=$(realpath "$1"); title=$2; artist=${3:-}
dest="$HOME/Music/Music Lessons songs/$title"
work="$HOME/Music/Music Lessons songs/.work/$title"
mkdir -p "$dest" "$work"

if [ ! -f "$work/audio/vocals.wav" ]; then
  echo "• separating the singer (slow)"
  ffmpeg -v error -y -i "$video" -vn -ac 2 -ar 44100 "$work/audio.wav"
  "$PY" -I "$here/separate.py" "$work" "$work/audio.wav" >/dev/null
  rm -f "$work/audio.wav"
fi
[ -f "$work/ocr.json" ] || { echo "• reading the on-screen lyrics (slow)"; "$PY" -I "$here/ocr_lyrics.py" "$video" "$work/ocr.json"; }
[ -f "$work/words.json" ] || { echo "• transcribing (slow)"; "$PY" -I "$here/make_song.py" transcribe "$work/audio/vocals.wav" "$work/ocr.json" "$work/words.json"; }

patches=()
if [ -f "$work/patches.txt" ]; then
  while IFS= read -r p; do [ -n "$p" ] && patches+=(--patch "$p"); done < "$work/patches.txt"
fi
echo "• spelling from the screen"
"$PY" -I "$here/make_song.py" fix "$work/words.json" "$work/ocr.json" "$work/fixed.json" "${patches[@]}"
lines=(); [ -f "$work/lines.txt" ] && lines=(--lines "$work/lines.txt")
echo "• notes and chart"
"$PY" -I "$here/make_song.py" chart "$work/audio/vocals.wav" "$work/fixed.json" "$work/ocr.json" "$dest/$title.txt" \
  --title "$title" --artist "$artist" --mp3 "$title - music.mp3" --vocals-mp3 "$title - singer.mp3" "${lines[@]}"
[ -f "$dest/$title - music.mp3" ] || ffmpeg -v error -y -i "$work/audio/music.wav" -b:a 160k "$dest/$title - music.mp3"
[ -f "$dest/$title - singer.mp3" ] || ffmpeg -v error -y -i "$work/audio/vocals.wav" -ac 1 -b:a 96k "$dest/$title - singer.mp3"
echo "Done: $dest"
