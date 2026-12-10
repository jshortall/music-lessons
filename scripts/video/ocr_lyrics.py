"""Reads the lyrics burned into a video: OCR on frames a few times a second, merged into
timed "screens" (a piece of text and when it was visible).

    .venv/bin/python ocr_lyrics.py video.mp4 out.json [--fps 3]

Output: [{"start": s, "end": s, "text": "..."}, ...]. Every bit of text found is kept
(titles, watermarks, verse cards too); the aligner later keeps only words that are sung.
"""
import argparse, json, re, sys
import cv2
from rapidocr_onnxruntime import RapidOCR


def norm(text):
    return re.sub(r"[^a-z0-9' ]+", " ", text.lower()).split()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("out")
    ap.add_argument("--fps", type=float, default=3)
    a = ap.parse_args()
    ocr = RapidOCR()
    cap = cv2.VideoCapture(a.video)
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30
    step = max(1, round(src_fps / a.fps))
    frames, i = [], 0
    last_small, last_text = None, ""
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            t = i / src_fps
            small = cv2.resize(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), (160, 90))
            # Skip OCR when the picture has barely changed since the last read.
            if last_small is not None and cv2.absdiff(small, last_small).mean() < 1.5:
                text = last_text
            else:
                h = frame.shape[0]
                if h < 600:  # small videos: upscale so the text is big enough to read
                    frame = cv2.resize(frame, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
                res, _ = ocr(frame)
                # Reading order: top to bottom, then left to right.
                boxes = sorted(res or [], key=lambda r: (round(r[0][0][1] / 20), r[0][0][0]))
                text = " ".join(r[1] for r in boxes if r[2] > 0.6)
                last_small, last_text = small, text
            frames.append((t, text))
        i += 1
    dur = i / src_fps
    # Merge runs of frames with the same words into screens.
    screens = []
    for t, text in frames:
        words = norm(text)
        if screens and norm(screens[-1]["text"]) == words:
            screens[-1]["end"] = t + 1 / a.fps
            continue
        screens.append({"start": round(t, 2), "end": round(t + 1 / a.fps, 2), "text": text})
    screens = [s for s in screens if s["text"].strip()]
    for s in screens:
        s["end"] = round(min(s["end"], dur), 2)
    json.dump(screens, open(a.out, "w"), indent=1)
    print(f"{len(screens)} screens from {len(frames)} frames", file=sys.stderr)


if __name__ == "__main__":
    main()
