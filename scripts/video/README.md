# Songs from sing-along videos

`video2song.sh VIDEO "Title" ["Artist"]` turns a video with the lyrics on screen into three files the app
imports together (Grown-ups → Add songs → choose all three):

- `<Title>.txt`: UltraStar chart (notes, lyrics, timing)
- `<Title> - music.mp3`: the song without the singer
- `<Title> - singer.mp3`: the singer on their own; the Guide button turns it loud / soft / off

Output goes to `~/Music/Music Lessons songs/<Title>/`, work files to `…/.work/<Title>/`. About 10–15 minutes
per song on the M2 (mostly the first three steps); re-runs skip finished steps and take seconds.

How it works:

1. `separate.py`: Demucs (htdemucs) splits the singer from the music.
2. `ocr_lyrics.py`: RapidOCR reads the on-screen lyrics three times a second → timed "screens".
3. `make_song.py transcribe`: faster-whisper (medium.en) on the singer track gives timed words; the on-screen
   lyrics are its prompt (cleaned: no ALL CAPS or glued words, which it would copy).
4. `make_song.py fix`: lines the words up with the screen and takes the screen's spelling (not for ALL-CAPS
   captions, where it only checks). Drops lone hallucinated words ("You"). `patches.txt` fixes what's left.
5. `make_song.py chart`: pYIN pitch tracking + onsets find every sung note; the words are fitted onto them in
   order (a word stays within the time its screen was up). Short slides merge, lines sung an octave apart
   are moved to one octave, line breaks follow the screens, punctuation or `lines.txt`.

Check every chart before importing: whisper mishears some words, and the notes are from pitch tracking, so
fast runs and harmonies can be rough. Read the chart's lines against the video before importing.

Personal use only: the files hold the original recordings and lyrics. They go into the family's private
Storage, never into the app bundle.

Setup (once): `uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python torch torchaudio
"demucs==4.0.1" faster-whisper librosa soundfile rapidocr-onnxruntime opencv-python-headless`.
Python 3.12 because the ML libraries have no 3.15 builds yet; demucs 4.0.1 because 4.1 needs a Rust build
that fails here. The venv is ~4 GB (pip's torch pulls CUDA libraries the Mac can't use).
