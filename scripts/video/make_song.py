"""Turns a separated vocal track (plus OCR'd on-screen lyrics) into an UltraStar chart.

Stage 1, timed words (faster-whisper, word timestamps; the on-screen lyrics are the prompt):
    .venv/bin/python make_song.py transcribe vocals.wav ocr.json words.json
  words.json is a list of {"w", "start", "end"}: check and fix the words by hand, and add
  "br": true to a word to start a new lyric line there.

Stage 1b, spelling from the screen (optional, needs OCR):
    .venv/bin/python make_song.py fix words.json ocr.json fixed.json
  Lines the transcribed words up with the on-screen words and takes the screen's spelling where
  they differ (keeping the audio timing). Drops lone words far from any others (whisper often
  hallucinates "You" or "Thank you" in silence).

Stage 2, notes (pYIN pitch tracking on the vocals) and the chart:
    .venv/bin/python make_song.py chart vocals.wav words.json ocr.json out.txt --title T --artist A \\
        [--mp3 music.mp3] [--vocals vocals.mp3]

Pitches are rounded to semitones after correcting the recording's overall tuning. A word sung
over several pitches becomes one note per pitch: the word, then "~" notes (UltraStar style).
Words with no clear pitch become freestyle notes (shown, not scored).
"""
import argparse, json, re, sys
import numpy as np

BPM = 600  # UltraStar beat = 60 / (BPM * 4) s = 25 ms
BEAT = 60 / (BPM * 4)


def letters(s):
    return re.sub(r"[^a-z']", "", s.lower())


def stable_screens(ocr, min_dur=0.8):
    """On-screen lyrics that stayed up long enough to be real (not mid-animation). Neighbouring reads that
    are nearly the same (a flickering logo, one misread letter) count as one screen, shown as the reading
    that was on screen longest."""
    from difflib import SequenceMatcher
    merged = []
    for s in ocr:
        L = letters(s["text"])
        if len(L) < 3:
            continue
        if merged:
            m = merged[-1]
            P = letters(m["best"])
            if s["start"] - m["end"] < 0.5 and (L in P or P in L or SequenceMatcher(None, L, P).ratio() >= 0.8):
                m["end"] = s["end"]
                m["seen"][s["text"]] = m["seen"].get(s["text"], 0) + s["end"] - s["start"]
                m["best"] = max(m["seen"], key=m["seen"].get)
                continue
        merged.append({"start": s["start"], "end": s["end"], "best": s["text"], "seen": {s["text"]: s["end"] - s["start"]}})
    return [{"start": m["start"], "end": m["end"], "text": m["best"]} for m in merged if m["end"] - m["start"] >= min_dur]


def transcribe(a):
    from faster_whisper import WhisperModel
    ocr = json.load(open(a.ocr)) if a.ocr != "-" else []
    screens = stable_screens(ocr)
    # The prompt steers spelling, but whisper also copies its style: no glued OCR runs, no ALL CAPS.
    seen, prompt_words = set(), []
    for s in screens:
        toks = [clean(t) for t in s["text"].split()]
        toks = [t for t in toks if t and len(letters(t)) <= 12]
        t = normal_case(" ".join(toks))
        if t and t.lower() not in seen:
            seen.add(t.lower())
            prompt_words.append(t)
    prompt = ". ".join(prompt_words)[-800:] or None
    model = WhisperModel(a.model, device="cpu", compute_type="int8", cpu_threads=8)
    import librosa
    audio, _ = librosa.load(a.vocals, sr=16000, mono=True)  # passed as samples: faster-whisper's own decoder (PyAV) is a mismatched version
    segs, _ = model.transcribe(
        audio, language="en", word_timestamps=True, beam_size=5,
        condition_on_previous_text=False, initial_prompt=prompt, vad_filter=False,
    )
    words = []
    for seg in segs:
        for w in seg.words or []:
            text = w.word.strip()
            if text:
                words.append({"w": text, "start": round(w.start, 3), "end": round(w.end, 3)})
    json.dump(words, open(a.out, "w"), indent=0)
    print(f"{len(words)} words", file=sys.stderr)


PROPER = {w.lower(): w for w in "Jesus Christ God Lord Bethlehem Savior Saviour Mary Joseph Israel Emmanuel Immanuel Christmas Hallelujah Gloria He His Him I I'm I'll".split()}


def normal_case(text):
    """'FOLLOW THE STAR TO BETHLEHEM' -> 'follow the star to Bethlehem' (only for text that is all caps)."""
    if sum(c.isupper() for c in text) <= 0.6 * max(1, sum(c.isalpha() for c in text)):
        return text
    return " ".join(PROPER.get(re.sub(r"[^\w']", "", w.lower()), w.lower()) if re.sub(r"[^\w']", "", w.lower()) in PROPER else w.lower() for w in text.split())


def clean(word):
    return re.sub(r"^[^\w']+|[^\w']+$", "", word)


def fix(a):
    from difflib import SequenceMatcher
    words = json.load(open(a.words))
    screens = stable_screens(json.load(open(a.ocr)))
    # Lone words: more than 4 s from both neighbours.
    keep = []
    for i, w in enumerate(words):
        gap_before = w["start"] - words[i - 1]["end"] if i else 99
        gap_after = words[i + 1]["start"] - w["end"] if i + 1 < len(words) else 99
        if min(gap_before, gap_after) > 4:
            print(f"dropped lone word {w['w']!r} at {w['start']:.1f}s", file=sys.stderr)
            continue
        keep.append(w)
    words = keep
    toks = [(clean(t), (s["start"], s["end"])) for s in screens for t in s["text"].split()]
    toks = [x for x in toks if x[0] and len(letters(x[0])) <= 14]  # long runs are words OCR glued together
    ocr_words = [t for t, _ in toks]
    # Each matched word remembers when its lyric screen was up, so the chart can keep it there.
    scr = lambda j: {"scr": [round(toks[j][1][0], 2), round(toks[j][1][1], 2)]}
    A = [letters(w["w"]) for w in words]
    B = [letters(t) for t in ocr_words]
    # ALL-CAPS captions only check the words; the transcription's normal casing is kept.
    caps = sum(t.isupper() for t in ocr_words if len(t) > 1) > 0.6 * max(1, sum(len(t) > 1 for t in ocr_words))
    spelled = lambda j, i=None: (words[i]["w"] if i is not None else ocr_words[j].lower()) if caps else ocr_words[j]
    out, changes = [], 0
    for op, i1, i2, j1, j2 in SequenceMatcher(None, A, B, autojunk=False).get_opcodes():
        if op == "equal":
            for i, j in zip(range(i1, i2), range(j1, j2)):
                out.append({**words[i], "w": spelled(j, i), **scr(j)})
            continue
        if op == "replace" and (i2 - i1) <= 3 and (j2 - j1) <= 3:
            src, dst = "".join(A[i1:i2]), "".join(B[j1:j2])
            glued = (j2 - j1) < (i2 - i1) and (src == dst or any(len(B[j]) > 8 for j in range(j1, j2)))
            if src == dst and (j2 - j1) < (i2 - i1):  # the screen glued words together: keep the transcription's words
                for i in range(i1, i2):
                    out.append({**words[i], **scr(j1)})
                continue
            if not glued and SequenceMatcher(None, src, dst).ratio() >= 0.4:
                # Spread the screen's words over the time the transcribed ones took.
                t0, t1 = words[i1]["start"], words[i2 - 1]["end"]
                n = j2 - j1
                for k, j in enumerate(range(j1, j2)):
                    out.append({"w": spelled(j), "start": round(t0 + (t1 - t0) * k / n, 3), "end": round(t0 + (t1 - t0) * (k + 1) / n, 3), **scr(j)})
                print(f"  {' '.join(w['w'] for w in words[i1:i2])!r} -> {' '.join(ocr_words[j1:j2])!r}", file=sys.stderr)
                changes += 1
                continue
        out.extend(words[i1:i2])  # sung but not on screen (or too different): keep what was heard
    for w in out:
        if re.search(r"[,.?!;:]['\"]?$", w["w"]):
            w["p"] = True  # ends a phrase: a good place for a line break when there's no screen to go by
        w["w"] = clean(w["w"]) or w["w"]
        if len(w["w"]) > 1 and w["w"].isupper():
            w["w"] = normal_case(w["w"]) if letters(w["w"]) in PROPER else w["w"].lower()
    # A screen matched to the wrong repeat of a chorus would pull the word away: only keep screens
    # that were up within a few seconds of when the word was heard.
    for w in out:
        if "scr" in w and not (w["scr"][0] - 8 <= w["start"] <= w["scr"][1] + 8):
            del w["scr"]
    for spec in a.patch or []:
        out = apply_patch(out, spec)
    json.dump(out, open(a.out, "w"), indent=0)
    print(f"{changes} corrections, {len(out)} words", file=sys.stderr)


def apply_patch(words, spec):
    """--patch "who makes the open => who makes the orphan": replaces every run of words matching the
    left side (letters only, any case) with the right side, spread over the same time. An empty right
    side deletes the words. In the right side, "/" before a word forces a line break, "+" prevents one:
    "glory This is => glory / This is"."""
    old, new = (x.split() for x in spec.split("=>"))
    key = [letters(w) for w in old]
    out, i, hits = [], 0, 0
    while i < len(words):
        if [letters(w["w"]) for w in words[i:i + len(key)]] == key:
            run = words[i:i + len(key)]
            t0, t1 = run[0]["start"], run[-1]["end"]
            # "/" before a word forces a line break there, "+" keeps it on the same line.
            flags, toks = [], []
            for w in new:
                if w in ("/", "+"):
                    flags.append(w)
                else:
                    toks.append((w, flags))
                    flags = []
            same = [letters(w) for w, _ in toks] == key  # only line marks: keep the exact timings
            for k, (w, fl) in enumerate(toks):
                base = run[k] if same else {**run[min(k, len(run) - 1)],
                                            "start": round(t0 + (t1 - t0) * k / len(toks), 3), "end": round(t0 + (t1 - t0) * (k + 1) / len(toks), 3)}
                item = {**base, "w": w if not same else run[k]["w"]}
                item.pop("br", None); item.pop("nobr", None)
                if "/" in fl:
                    item["br"] = True
                if "+" in fl:
                    item["nobr"] = True
                out.append(item)
            i += len(key)
            hits += 1
        else:
            out.append(words[i])
            i += 1
    print(f"  patch {spec!r}: {hits} place(s)", file=sys.stderr)
    return out


def track_pitch(path):
    import librosa
    y, sr = librosa.load(path, sr=22050, mono=True)
    hop = 256
    f0, voiced, prob = librosa.pyin(y, fmin=75, fmax=1000, sr=sr, frame_length=2048, hop_length=hop)
    times = librosa.times_like(f0, sr=sr, hop_length=hop)
    midi = np.where(voiced, 69 + 12 * np.log2(np.where(np.isfinite(f0), f0, 1) / 440), np.nan)
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0][: len(midi)]
    midi[rms < 0.005] = np.nan
    # Syllable onsets, so repeated notes on one pitch ("It's Christ-mas") still split.
    onsets = librosa.onset.onset_detect(y=y, sr=sr, hop_length=hop, backtrack=True, units="time", delta=0.08)
    return times, midi, np.asarray(onsets)


def segments(t, m, min_len=0.07, jump=0.75):
    """Splits a stretch of pitch frames into steady notes. Returns [[start, end, midi]]."""
    if len(m) < 3:
        return []
    k = 5  # median filter: removes octave blips and vibrato peaks
    pad = np.pad(m, k // 2, mode="edge")
    m = np.array([np.median(pad[i:i + k]) for i in range(len(m))])
    segs, start = [], 0
    for i in range(1, len(m) + 1):
        if i == len(m) or (abs(m[i] - np.median(m[start:i])) > jump
                           and (i + 3 >= len(m) or abs(np.median(m[i:i + 4]) - np.median(m[start:i])) > jump)):
            segs.append([t[start], t[i - 1] + 0.0116, float(np.median(m[start:i]))])
            start = i
    changed = True  # merge tiny pieces into the neighbour closest in pitch
    while changed and len(segs) > 1:
        changed = False
        for j, s in enumerate(segs):
            if s[1] - s[0] < min_len:
                nb = [x for x in (j - 1, j + 1) if 0 <= x < len(segs)]
                n = min(nb, key=lambda x: abs(segs[x][2] - s[2]))
                segs[n] = [min(segs[n][0], s[0]), max(segs[n][1], s[1]), segs[n][2]]
                del segs[j]
                changed = True
                break
    out = []
    for s in segs:
        if out and round(out[-1][2]) == round(s[2]):
            out[-1][1] = s[1]
        else:
            out.append(list(s))
    return out


def sung_notes(times, midi, onsets):
    """Every note in the vocal track: voiced runs, split at pitch changes and at syllable onsets."""
    ok = ~np.isnan(midi)
    notes, i, n = [], 0, len(midi)
    while i < n:
        if not ok[i]:
            i += 1
            continue
        j = i
        while j + 1 < n and (ok[j + 1] or (j + 3 < n and ok[j + 2:j + 4].any() and not ok[j + 1] and times[j + 2] - times[j] < 0.06)):
            j += 1
        sel = np.arange(i, j + 1)
        sel = sel[ok[sel]]
        for s, e, m in segments(times[sel], midi[sel]):
            # Split at onsets well inside the note.
            cuts = [o for o in onsets if s + 0.09 < o < e - 0.09]
            bounds = [s, *cuts, e]
            for a, b in zip(bounds, bounds[1:]):
                notes.append([a, b, m])
        i = j + 1
    notes = [x for x in notes if x[1] - x[0] >= 0.06]
    # Octave slips: a note far from what's around it (within 3 s) moves by octaves toward it.
    mids = np.array([x[2] for x in notes])
    st = np.array([x[0] for x in notes])
    for k, x in enumerate(notes):
        near = mids[(np.abs(st - x[0]) < 3) & (np.arange(len(notes)) != k)]
        if len(near) >= 3:
            ref = float(np.median(near))
            x[2] = x[2] + 12 * round((ref - x[2]) / 12)
    return notes


def align(words, notes):
    """Gives each word its first note, in order, so first notes sit close to the transcribed start times.
    A word may also be skipped (no matching note: it becomes freestyle). Returns first-note index or None per word."""
    INF = 1e18
    W, N = len(words), len(notes)
    SKIP = 1.2
    starts = np.array([x[0] for x in notes])
    # cost[i][j]: best cost for words[:i+1] with word i on note j; skip handled by carrying best-so-far.
    best = np.full((W + 1, N + 1), INF)  # best[i][j]: words[:i] placed, all first notes < j
    choice = {}
    best[0, :] = 0
    for i in range(1, W + 1):
        w = words[i - 1]
        run_min, run_arg = INF, None
        for j in range(N + 1):
            # word i-1 skipped: same frontier as previous words
            cand = best[i - 1, j] + SKIP
            how = ("skip", None)
            if j > 0:
                # word i-1 starts at note j-1; previous words used notes < j-1
                d = min(abs(starts[j - 1] - w["start"]), 3.0)
                if "scr" in w:
                    if w["scr"][0] - 1.0 <= starts[j - 1] <= w["scr"][1] + 0.5:
                        d *= 0.3  # its lyric screen is up: the transcribed time is only a weak hint
                    else:
                        d += 2.5  # sung while a different lyric screen was showing
                c = best[i - 1, j - 1] + d
                if c < run_min:
                    run_min, run_arg = c, j - 1
                if run_min < cand:
                    cand, how = run_min, ("note", run_arg)
            best[i, j] = cand
            choice[(i, j)] = how
    out, j = [None] * W, N
    for i in range(W, 0, -1):
        how, k = choice[(i, j)]
        if how == "note":
            out[i - 1] = k
            j = k
    return out


def smooth(group, short=0.15):
    """Within one word: slides and ornaments shorter than `short` join the neighbouring note
    (kids can't follow a dozen tiny bars); the longer note keeps its pitch."""
    if len(group) < 2 or group[0][2] is None:
        return group
    changed = True
    while changed and len(group) > 1:
        changed = False
        for j, g in enumerate(group):
            if g[1] - g[0] < short:
                nb = [x for x in (j - 1, j + 1) if 0 <= x < len(group)]
                n = max(nb, key=lambda x: group[x][1] - group[x][0])
                group[n] = [min(group[n][0], g[0]), max(group[n][1], g[1]), group[n][2]]
                del group[j]
                changed = True
                break
    out = []
    for g in group:  # neighbours that now share a pitch become one note
        if out and out[-1][2] == g[2] if g[2] is None else out and round(out[-1][2]) == round(g[2]):
            out[-1][1] = g[1]
        else:
            out.append(g)
    return out


def tidy_lines(out, manual=frozenset()):
    """Line breaks a word off: a last word sung straight into the next line (after a pause) moves to it,
    and a one-word line joins the nearer neighbouring line. `out` rows: [start, end, midi, text, break, free]."""
    def words():  # (index of first note, start, end of last note) per word
        res = []
        for k, n in enumerate(out):
            if n[3] != "~":
                res.append([k, n[0], n[1]])
            else:
                res[-1][2] = n[1]
        return res
    W = words()
    for a, b in zip(range(len(W)), range(1, len(W))):
        if b + 1 < len(W) and out[W[b + 1][0]][4] and not out[W[b][0]][4]:
            before, after = W[b][1] - W[a][2], W[b + 1][1] - W[b][2]
            if before > 0.5 and after < 0.3 and not {W[b][0], W[b + 1][0]} & manual:
                out[W[b + 1][0]][4] = False
                out[W[b][0]][4] = True
    W = words()
    starts = [i for i, w in enumerate(W) if out[w[0]][4] or i == 0]
    for li, i in enumerate(starts):
        j = starts[li + 1] if li + 1 < len(starts) else len(W)
        if j - i != 1 or W[i][0] in manual or (j < len(W) and W[j][0] in manual):
            continue
        gap_before = W[i][1] - W[i - 1][2] if i > 0 else 99
        gap_after = W[j][1] - W[i][2] if j < len(W) else 99
        if gap_after < gap_before and j < len(W):
            out[W[j][0]][4] = False  # join the next line
        elif i > 0:
            out[W[i][0]][4] = False  # join the previous line


def line_starts_from_file(words, path):
    """Indexes of the words that start each line in a lyrics file (one line per row), matched in order."""
    from difflib import SequenceMatcher
    rows = [r.split() for r in open(path) if r.strip()]
    B, starts_b = [], set()
    for r in rows:
        starts_b.add(len(B))
        B += [letters(t) for t in r]
    A = [letters(w["w"]) for w in words]
    blocks = SequenceMatcher(None, A, B, autojunk=False).get_matching_blocks()
    out = set()
    for b in sorted(starts_b):
        for blk in blocks:
            if blk.b <= b < blk.b + blk.size:
                out.add(blk.a + b - blk.b)
                break
            if blk.b > b and blk.size:
                out.add(blk.a)
                break
    return out


def chart(a):
    words = json.load(open(a.words))
    if a.lines:
        starts = line_starts_from_file(words, a.lines)
        for i, w in enumerate(words):
            w.pop("br", None); w.pop("nobr", None)
            w["br" if i in starts else "nobr"] = True
    ocr = json.load(open(a.ocr)) if a.ocr != "-" else []
    screens = stable_screens(ocr)
    times, midi, onsets = track_pitch(a.vocals)
    voiced = midi[~np.isnan(midi)]
    tuning = float(np.median(voiced - np.round(voiced))) if len(voiced) else 0.0
    notes = sung_notes(times, midi - tuning, onsets)
    first = align(words, notes)
    print(f"tuning {tuning * 100:+.0f} cents, {len(notes)} sung notes, {sum(f is None for f in first)} of {len(words)} words unmatched", file=sys.stderr)

    def screen_at(t):
        for i, s in enumerate(screens):
            if s["start"] - 0.6 <= t < s["end"]:
                return i
        return None

    # A word owns its first note and the following notes up to the next word, while the voice keeps going
    # (gaps under 0.35 s): those become "~" (the word sung over several notes).
    out = []  # [start, end, midi, text, line_break, freestyle]
    nexts = [None] * len(words)
    nxt = len(notes)
    for i in range(len(words) - 1, -1, -1):
        nexts[i] = nxt
        if first[i] is not None:
            nxt = first[i]
    prev_screen, line_words, last_end = None, 0, -1.0
    manual = set()  # first-note indices of words with a hand-set line mark
    for i, w in enumerate(words):
        if first[i] is None:
            s0 = max(w["start"], last_end + 0.02)
            group = [[s0, max(s0 + 0.15, w["end"]), None]]
        else:
            group = [notes[first[i]]]
            for k in range(first[i] + 1, nexts[i]):
                if notes[k][0] - group[-1][1] > 0.35 or notes[k][0] - group[0][0] > 3.0:
                    break
                group.append(notes[k])
        group = smooth([list(g) for g in group])
        t0 = group[0][0]
        scr = screen_at(t0)
        pw = words[i - 1] if i else None
        if w.get("br") or w.get("nobr") or not out:
            brk = bool(w.get("br"))
        elif "scr" in w and pw is not None and "scr" in pw:
            # Both words came from the screen: a new line exactly where the lyric screen changes
            # (or a long screen gets a break at a long pause).
            brk = (w["scr"] != pw["scr"] or (t0 - out[-1][1] > 1.6 and line_words >= 4)
                   or (line_words >= 8 and t0 - out[-1][1] > 0.4))
        else:
            # No screen: break after the transcription's punctuation, at long pauses, or when a line gets long.
            brk = ((scr is not None and prev_screen is not None and scr != prev_screen and "scr" not in w)
                   or (pw is not None and pw.get("p") and line_words >= 3)
                   or t0 - out[-1][1] > 1.6 or line_words >= 10)
        if scr is not None:
            prev_screen = scr
        line_words = 1 if brk else line_words + 1
        if w.get("br") or w.get("nobr"):
            manual.add(len(out))
        for j, (s, e, m) in enumerate(group):
            out.append([s, e, None if m is None else round(m), w["w"] if j == 0 else "~", brk and j == 0, m is None])
        last_end = group[-1][1]
    for i, n in enumerate(out):  # freestyle notes borrow a neighbour's pitch
        if n[2] is None:
            near = [x[2] for x in out[max(0, i - 3): i + 4] if x[2] is not None]
            n[2] = near[0] if near else 60

    tidy_lines(out, manual)
    # Whole lines sung an octave apart (a man and a child taking turns) move by octaves to the song's middle.
    allp = [n[2] for n in out if not n[5]]
    mid = float(np.median(allp)) if allp else 60
    starts = [k for k, n in enumerate(out) if n[4] or k == 0] + [len(out)]
    for a0, a1 in zip(starts, starts[1:]):
        ps = [n[2] for n in out[a0:a1] if not n[5]]
        if ps:
            sh = 12 * round((mid - float(np.median(ps))) / 12)
            for n in out[a0:a1]:
                n[2] += sh
    # Single notes more than an octave from the middle are tracking slips: fold them back.
    for n in out:
        while n[2] - mid > 13:
            n[2] -= 12
        while mid - n[2] > 13:
            n[2] += 12
    pitches = [n[2] for n in out if not n[5]]
    center = int(np.median(pitches)) if pitches else 60
    shift = -12 * round((center - 62) / 12)  # keep the chart around middle C; the app moves it per kid anyway
    lines = [f"#TITLE:{a.title}", f"#ARTIST:{a.artist}", f"#BPM:{BPM}", "#GAP:0"]
    if a.mp3:
        lines.append(f"#MP3:{a.mp3}")
    if a.vocals_mp3:
        lines.append(f"#VOCALS:{a.vocals_mp3}")
    lines.append("#CREATOR:music-lessons scripts/video (automatic)")
    last_beat = -1
    for i, (s, e, m, text, brk, free) in enumerate(out):
        b0 = max(round(s / BEAT), last_beat)
        b1 = max(b0 + 1, round(e / BEAT))
        if brk and i:
            lines.append(f"- {b0}")
        last_of_word = i + 1 == len(out) or out[i + 1][3] != "~"
        if (brk or i == 0) and text != "~":
            text = text[:1].upper() + text[1:]  # every lyric line starts with a capital
        lines.append(f"{'F' if free else ':'} {b0} {b1 - b0} {m + shift - 60} {text}{' ' if last_of_word else ''}")
        last_beat = b1
    lines.append("E")
    open(a.out, "w").write("\n".join(lines) + "\n")
    print(f"{len(out)} notes, {sum(n[5] for n in out)} freestyle, {sum(1 for n in out if n[4])} lines, "
          f"range {min(pitches) + shift}–{max(pitches) + shift}", file=sys.stderr)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("transcribe")
    t.add_argument("vocals"); t.add_argument("ocr"); t.add_argument("out")
    t.add_argument("--model", default="medium.en")
    f = sub.add_parser("fix")
    f.add_argument("words"); f.add_argument("ocr"); f.add_argument("out")
    f.add_argument("--patch", action="append", help='"old words => new words" (repeatable)')
    c = sub.add_parser("chart")
    c.add_argument("vocals"); c.add_argument("words"); c.add_argument("ocr"); c.add_argument("out")
    c.add_argument("--title", required=True); c.add_argument("--artist", default="")
    c.add_argument("--mp3"); c.add_argument("--vocals-mp3", dest="vocals_mp3")
    c.add_argument("--lines", help="lyrics file, one line per row: line breaks go exactly there")
    a = ap.parse_args()
    {"transcribe": transcribe, "fix": fix, "chart": chart}[a.cmd](a)


if __name__ == "__main__":
    main()
