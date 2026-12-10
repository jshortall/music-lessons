#!/usr/bin/env python3
"""Turns the melody of a (simple) LilyPond score into the app's song notation.

Handles what hymn and carol scores on Wikipedia/Mutopia use: \\relative or absolute pitches,
note names in nederlands/deutsch/english, durations and dots, ties, slurs, manual beams
(melismas when \\autoBeamOff), rests, \\repeat unfold, variables, and \\lyricmode/\\addlyrics.

Usage:
  lily2song.py score.ly --music 'soprano'        # a variable name, or
  lily2song.py score.ly --music 'first'          # the first \\relative { ... } block
  lily2song.py score.ly --music Soprano --lyrics words.txt
Options: --lyrics FILE (syllables with "--" between parts of a word, like LilyPond), --transpose N
Prints `lyric=pitch:beats` tokens, one line per lyric phrase (split at , ; . ! ?).
"""
import argparse, re, sys

NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
STEP = {'c': 0, 'd': 1, 'e': 2, 'f': 3, 'g': 4, 'a': 5, 'b': 6}
SEMI = [0, 2, 4, 5, 7, 9, 11]


def name(m):
    return f'{NAMES[m % 12]}{m // 12 - 1}'


def balanced(s, i):
    """s[i] == '{' → index after the matching '}'."""
    depth = 0
    for j in range(i, len(s)):
        if s[j] == '{': depth += 1
        elif s[j] == '}':
            depth -= 1
            if depth == 0: return j + 1
    raise ValueError('unbalanced braces')


def strip_comments(s):
    s = re.sub(r'%\{.*?%\}', ' ', s, flags=re.S)
    return re.sub(r'%[^\n]*', ' ', s)


def variables(src):
    out = {}
    for m in re.finditer(r'(?m)^\s*([A-Za-z]+)\s*=\s*', src):
        rest = src[m.end():]
        k = rest.find('{')
        if k < 0 or not re.fullmatch(r'(\\[a-z]+(\s+[a-g][a-z]*[\',]*)?\s*)*', rest[:k].strip() + ' ' if rest[:k].strip() else ''):
            continue
        end = balanced(rest, k)
        out[m.group(1)] = rest[:end]
    return out


def expand(text, vars_, depth=0):
    if depth > 5: return text
    def sub(m):
        v = m.group(1)
        return ' ' + expand(vars_[v], vars_, depth + 1) + ' ' if v in vars_ else m.group(0)
    return re.sub(r'\\([A-Za-z]+)\b', sub, text)


def unfold(text):
    while True:
        m = re.search(r'\\repeat\s+(?:unfold|volta)\s+(\d+)\s*\{', text)
        if not m: return text
        k = m.end() - 1
        end = balanced(text, k)
        body = text[k + 1:end - 1]
        # \relative resolves the body once, so each copy starts from the same reference pitch.
        n = int(m.group(1))
        copies = ' \\RelSave ' + body + ''.join(' \\RelRestore ' + body for _ in range(n - 1)) + ' \\RelDrop '
        text = text[:m.start()] + copies + text[end:]


class Pitch:
    def __init__(self, lang):
        self.lang = lang

    def parse(self, tok):
        """'fis' → (step, alter) or None."""
        lang = self.lang
        if lang == 'deutsch':
            if tok == 'h': return 6, 0
            if tok == 'b': return 6, -1
            if tok in ('as', 'es'): return STEP[tok[0]], -1
            m = re.fullmatch(r'([a-h])((?:is|es)*)', tok)
        elif lang == 'english':
            m = re.fullmatch(r'([a-g])((?:s|f|ss|ff|x|-sharp|-flat)*)', tok)
            if m:
                acc = m.group(2)
                alter = acc.count('s') + 2 * acc.count('x') - acc.count('f') if '-' not in acc else (1 if 'sharp' in acc else -1)
                return STEP[m.group(1)], alter
            return None
        else:  # nederlands (LilyPond's default)
            if tok in ('as', 'es'): return STEP[tok[0]], -1
            m = re.fullmatch(r'([a-g])((?:is|es)*)', tok)
        if not m: return None
        letter = 'b' if m.group(1) == 'h' else m.group(1)
        acc = m.group(2)
        return STEP[letter], acc.count('is') - acc.count('es')


def parse_music(text, lang, auto_beam_off):
    """Returns a list of events: dict(kind='note'|'rest', midi, beats, melisma, tie_from_prev)."""
    p = Pitch(lang)
    rel = None  # diatonic step count (octave*7 + step) of the reference pitch in relative mode
    saved = []
    fixed = 0  # octave offset from \fixed
    text = re.sub(r'\\relative\s+([a-h][a-z]*[\',]*)', lambda m: f' \\RelSet{m.group(1)} ', text)
    text = re.sub(r'\\relative\b', lambda m: ' \\RelSetf ', text)  # bare \relative = relative to f
    text = re.sub(r'\\fixed\s+([a-h][a-z]*[\',]*)', lambda m: f' \\FixSet{m.group(1)} ', text)
    if re.search(r'\\autoBeamOff', text): auto_beam_off = True
    # Drop things that carry no notes.
    text = re.sub(r'\\(set|override|unset)\s+[^\n]*?(=\s*(#?"[^"]*"|#\S+|\S+)|#\S+)', ' ', text)
    text = re.sub(r'\\tempo\s+("[^"]*"\s*)?(\d+\.?\s*=\s*\d+)?', ' ', text)
    text = re.sub(r'\\(key\s+\S+\s+\\\w+|time\s+\d+/\d+|clef\s+\S+|bar\s+"[^"]*"|partial\s+\d+\.?|language\s+"[^"]*"|mark\s+\S+)', ' ', text)
    text = re.sub(r'[\^_-]?"[^"]*"', ' ', text)  # markup text
    text = re.sub(r'#\S+', ' ', text)
    tokens = re.findall(r'\\(?:RelSet|FixSet)[a-h][a-z]*[\',]*|\\\(|\\\)|<[^>]*>|[a-z]+[\',]*!?\??(?:\d+\.*)?(?:\*\d+)?(?:\\rest)?|\d+\.*|~|\(|\)|\[|\]|\\[A-Za-z]+|[|{}]', text)
    events = []
    dur = 1.0
    slur = 0
    beam = False
    tie_next = False
    for tok in tokens:
        if tok in ('{', '}', '|'): continue
        # A slur/beam starts after its first note, so notes read while one is open continue that syllable.
        # Phrasing slurs \( \) don't make melismas in LilyPond.
        if tok in ('\\(', '\\)'): continue
        if tok == '(': slur += 1; continue
        if tok == ')': slur = max(0, slur - 1); continue
        if tok == '[': beam = True; continue
        if tok == ']': beam = False; continue
        if tok == '~': tie_next = True; continue
        if tok.startswith('\\RelSet'):
            mm = re.fullmatch(r'\\RelSet([a-h][a-z]*)([\',]*)', tok)
            st, _ = p.parse(mm.group(1)) or (0, 0)
            rel = (3 + mm.group(2).count("'") - mm.group(2).count(',')) * 7 + st  # c = C3, c' = C4
            continue
        if tok.startswith('\\FixSet'):
            mm = re.fullmatch(r'\\FixSet([a-h][a-z]*)([\',]*)', tok)
            fixed = mm.group(2).count("'") - mm.group(2).count(',')
            rel = None
            continue
        if re.fullmatch(r'\d+\.*', tok):  # duration only: repeat the last pitch
            last = next((e for e in reversed(events) if e['kind'] == 'note'), None)
            if not last: continue
            d, dots = re.fullmatch(r'(\d+)(\.*)', tok).groups()
            dur = 4 / int(d) * (2 - 0.5 ** len(dots))
            events.append({'kind': 'note', 'midi': last['midi'], 'beats': dur, 'tied': tie_next,
                           'melisma': tie_next or slur > 0 or (auto_beam_off and beam)})
            tie_next = False
            continue
        if tok == '\\RelSave': saved.append(rel); continue
        if tok == '\\RelRestore': rel = saved[-1]; continue
        if tok == '\\RelDrop': saved.pop(); continue
        if tok.startswith('\\'): continue
        if tok.startswith('<'):  # chord: keep the top note
            notes = re.findall(r'[a-h][a-z]*[\',]*', tok)
            tok = notes[-1] if notes else 'r'
        mm = re.fullmatch(r'([a-zR]+)([\',]*)!?\??(\d+)?(\.*)(?:\*(\d+))?(\\rest)?', tok)
        if not mm: continue
        word, octs, d, dots, mult, is_rest = mm.groups()
        if d:
            dur = 4 / int(d) * (2 - 0.5 ** len(dots))
        beats = dur * (int(mult) if mult else 1)
        if word in ('r', 'R', 's'):
            events.append({'kind': 'rest', 'beats': beats})
            tie_next = False
            continue
        pr = p.parse(word)
        if pr is None: continue
        st, alter = pr
        if rel is not None:
            # Nearest octave to the previous note (within a fourth), then octave marks.
            base = rel - ((rel - st) % 7)
            cand = base if (rel - base) <= 3 else base + 7
            if cand - rel > 3: cand -= 7
            cand += 7 * (octs.count("'") - octs.count(','))
            rel = cand
            octave, step = divmod(cand, 7)
        else:
            octave = 3 + fixed + octs.count("'") - octs.count(',')
            step = st
        midi = 12 * (octave + 1) + SEMI[step] + alter
        if is_rest:  # a pitched rest: counts for \relative, but it's still a rest
            events.append({'kind': 'rest', 'beats': beats})
            tie_next = False
            continue
        ev = {'kind': 'note', 'midi': midi, 'beats': beats, 'tied': tie_next,
              'melisma': tie_next or slur > 0 or (auto_beam_off and beam)}
        events.append(ev)
        tie_next = False
    # Merge tied notes.
    out = []
    for ev in events:
        if ev['kind'] == 'note' and ev['tied'] and out and out[-1]['kind'] == 'note' and out[-1]['midi'] == ev['midi']:
            out[-1]['beats'] += ev['beats']
        else:
            out.append(ev)
    return out


def parse_lyrics(text):
    text = unfold(text)
    text = re.sub(r'\\(set|override)\s+[\w.]+\s*=?\s*(#?"[^"]*"|#\S+|\S+)', ' ', text)
    text = text.replace('\\"', '')
    text = re.sub(r'\\(Rel\w+|[A-Za-z]+)', ' ', text).replace('{', ' ').replace('}', ' ')
    syl = []
    toks = re.findall(r'"[^"]*"|\S+', text)
    for i, t in enumerate(toks):
        if t in ('--', '__'): continue
        t = t.strip('"').replace('~', ' ')
        if t == '_': syl.append(None); continue  # extra note for the previous syllable
        joined = i + 1 < len(toks) and toks[i + 1] == '--'
        syl.append(t + ('-' if joined else ''))
    return syl


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('file')
    ap.add_argument('--music', default='first')
    ap.add_argument('--lyrics')
    ap.add_argument('--lyrics-var')
    ap.add_argument('--transpose', type=int, default=0)
    ap.add_argument('--tune', action='store_true', help='print fit() tune tokens per bar instead of lyric tokens')
    ap.add_argument('--bar', type=float, help='beats per bar (default from \\time)')
    ap.add_argument('--partial', type=float, help='pickup beats (default from \\partial)')
    a = ap.parse_args()
    src = strip_comments(open(a.file, encoding='utf-8').read())
    lang = (re.search(r'\\language\s+"(\w+)"', src) or [None, 'nederlands'])[1]
    vars_ = variables(src)
    if a.music == 'first':
        # The first \relative/\fixed block; with << {voice 1} \\ {voice 2} >> take voice 1.
        m = re.search(r'\\(relative|fixed)\s+[a-h][\',]*', src)
        k = src.index('{', m.end())
        music = src[m.start():m.end()] + ' ' + src[k:balanced(src, k)]
    else:
        music = ' '.join(vars_[v] for v in a.music.split('+'))
    music = unfold(expand(music, vars_))
    events = parse_music(music, lang, False)
    if a.tune:
        tm = re.search(r'\\time\s+(\d+)/(\d+)', music) or re.search(r'\\time\s+(\d+)/(\d+)', src)
        bar = a.bar or (int(tm[1]) * 4 / int(tm[2]) if tm else 4)
        pm = re.search(r'\\partial\s+(\d+)(\.?)', music)
        partial = a.partial if a.partial is not None else ((4 / int(pm[1])) * (1.5 if pm[2] else 1) if pm else 0)
        r = lambda x: (f'{x:.3f}'.rstrip('0').rstrip('.'))
        t = (bar - partial) % bar
        row, rows = [], []
        for ev in events:
            if row and int(t / bar + 1e-6) != int((t - 1e-6) / bar + 1e-6) or (row and abs(t % bar) < 1e-6):
                rows.append(row); row = []
            b = '' if ev['beats'] == 1 else f':{r(ev["beats"])}'
            if ev['kind'] == 'rest': row.append(f'~{b or ":1"}')
            else: row.append(('^' if ev['melisma'] else '') + name(ev['midi'] + a.transpose) + b)
            t += ev['beats']
        if row: rows.append(row)
        for i, row in enumerate(rows): print(f'{i:3}| ' + ' '.join(row))
        notes = [e['midi'] + a.transpose for e in events if e['kind'] == 'note']
        print(f'# range {name(min(notes))}–{name(max(notes))}, bar {bar}, partial {partial}', file=sys.stderr)
        return
    if a.lyrics:
        syl = parse_lyrics(open(a.lyrics, encoding='utf-8').read())
    elif a.lyrics_var:
        syl = parse_lyrics(' '.join(expand(vars_[v], vars_) for v in a.lyrics_var.split('+')))
    else:
        m = re.search(r'\\(?:addlyrics|lyricmode|lyricsto\s+"[^"]*")\s*\{', src)
        syl = parse_lyrics(src[m.end() - 1:balanced(src, m.end() - 1)]) if m else []
    # Pair syllables with notes.
    lines, line, si = [], [], 0
    started = False
    pending_rest = 0.0
    r = lambda x: (f'{x:.3f}'.rstrip('0').rstrip('.'))
    notes = [e for e in events if e['kind'] == 'note']
    for ev in events:
        if ev['kind'] == 'rest':
            if started: pending_rest += ev['beats']
            continue
        started = True
        if pending_rest:
            line.append(f'~:{r(pending_rest)}'); pending_rest = 0
        pitch = name(ev['midi'] + a.transpose) + ('' if ev['beats'] == 1 else f':{r(ev["beats"])}')
        if ev['melisma']:
            line.append(f'+={pitch}'); continue
        s = syl[si] if si < len(syl) else '?'
        si += 1
        while s is None:  # "_" in lyrics: the note holds the previous syllable
            line.append(f'+={pitch}'); s = '__used__'
        if s == '__used__': continue
        line.append(f'{s}={pitch}')
        if re.search(r'[,.;:!?]$', s.rstrip('-')):
            lines.append(line); line = []
    if line: lines.append(line)
    for l in lines:
        # Strip punctuation from lyrics (the app shows plain words).
        print(' '.join(re.sub(r'^([^=]*?)[,.;:!?"]+(-?=)', r'\1\2', t) for t in l))
    used = si
    print(f'# {len(notes)} notes, {len([s for s in syl if s])} syllables, used {used}', file=sys.stderr)
    lo = min(e['midi'] for e in notes) + a.transpose; hi = max(e['midi'] for e in notes) + a.transpose
    print(f'# range {name(lo)}–{name(hi)}', file=sys.stderr)


if __name__ == '__main__':
    main()
