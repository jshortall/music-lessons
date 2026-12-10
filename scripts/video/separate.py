"""Splits songs into the singer's voice and everything else, with Demucs (htdemucs).

    .venv/bin/python separate.py out_dir song.wav [song2.wav ...]

Writes out_dir/<name>/vocals.wav and out_dir/<name>/music.wav. Saves with soundfile
(torchaudio's own saving needs torchcodec, which isn't installed).
"""
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
import torch
from demucs.apply import apply_model
from demucs.pretrained import get_model


def main():
    out_dir = Path(sys.argv[1])
    model = get_model("htdemucs")
    model.eval()
    torch.set_num_threads(8)
    for path in map(Path, sys.argv[2:]):
        dest = out_dir / path.stem
        if (dest / "vocals.wav").exists():
            print("skip", path.stem, flush=True)
            continue
        audio, sr = sf.read(path, dtype="float32", always_2d=True)
        assert sr == model.samplerate, f"{path}: expected {model.samplerate} Hz"
        wav = torch.from_numpy(audio.T.copy())
        ref = wav.mean(0)
        mean, std = ref.mean(), ref.std() + 1e-8
        with torch.no_grad():
            out = apply_model(model, ((wav - mean) / std)[None], segment=7, overlap=0.25, split=True, device="cpu")[0]
        out = out * std + mean
        stems = dict(zip(model.sources, out))
        vocals = stems["vocals"]
        music = sum(v for k, v in stems.items() if k != "vocals")
        dest.mkdir(parents=True, exist_ok=True)
        sf.write(dest / "vocals.wav", vocals.numpy().T, sr)
        sf.write(dest / "music.wav", music.numpy().T, sr)
        print("done", path.stem, flush=True)


if __name__ == "__main__":
    main()
