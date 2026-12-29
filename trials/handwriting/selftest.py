"""Truth -> the JSON a model would give -> MusicXML -> score must come back without a single difference."""
import json, sys, tempfile, pathlib, score, trial
def as_answer(path):
    out = []
    for st in score.read_score(path):
        bars, key, time = [], None, None
        for b in st:
            slots = {}
            for o, p, d, t in b['notes']: slots.setdefault((o, d, t), []).append(p)
            ev = sorted([(o, d, '+'.join(f"{p[0]}{'b'*-p[1]}{'#'*p[1]}{p[2]}" for p in ps) + f":{d}" + ('~' if t else '')) for (o, d, t), ps in slots.items()] + [(o, d, f'r:{d}') for o, d in b['rests']])
            voices = []
            for o, d, text in ev:
                v = next((v for v in voices if v[0] == o), None)
                if v is None: voices.append(v := [0, []]); assert o == 0, (path, b['label'], o)
                v[0] += d; v[1].append(text)
            bars.append(dict(key=b['key'] if b['key'] != key else None, time=b['time'] if b['time'] != time else None, clef=None,
              voices=[v[1] for v in voices], chords=[dict(at=str(a), symbol=c.replace(':', '')) for a, c in b['chords']], unsure=False, pickup=False))
            key, time = b['key'], b['time']
        out.append(dict(name='', measures=bars))
    return dict(staves=out)
for path in sys.argv[1:] if __name__ == "__main__" else []:
    out = pathlib.Path(tempfile.mkdtemp()) / 'x.musicxml'
    problems = trial.to_musicxml(as_answer(path), out)
    counts, wrong = score.compare(path, out)
    print(path, 'bars not adding up', len(problems), counts, wrong[:3])
