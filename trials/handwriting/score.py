"""Read MusicXML into staves of measures, align two scores and count what differs."""
import re
import sys
import zipfile
from fractions import Fraction as F
import xml.etree.ElementTree as ET

STEP = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def load_root(path):
    if str(path).lower().endswith('.mxl'):
        with zipfile.ZipFile(path) as z:
            container = ET.fromstring(z.read('META-INF/container.xml'))
            rootfile = next(e for e in container.iter() if e.tag.endswith('rootfile'))
            return ET.fromstring(z.read(rootfile.get('full-path')))
    return ET.parse(path).getroot()


def read_score(path):
    """List of staves; a staff is a list of measures.

    A measure: notes [(onset, pitch, duration, tie_start)], rests [(onset, duration)], chords, key, time.
    Durations are fractions of a whole note. Grace notes and whole-staff lyrics are ignored.
    """
    staves = []
    for part in load_root(path).findall('part'):
        count = max([int(s.text) for s in part.iter('staves')] or [1])
        rows = [[] for _ in range(count)]
        divisions, key, time = F(1), 0, None
        for measure in part.findall('measure'):
            bars = [dict(notes=[], rests=[], chords=[]) for _ in range(count)]
            now = last = F(0)
            for el in measure:
                if el.tag == 'attributes':
                    if el.find('divisions') is not None:
                        divisions = F(el.findtext('divisions'))
                    if el.find('key/fifths') is not None:
                        key = int(el.findtext('key/fifths'))
                    if el.find('time/beats') is not None:
                        time = f"{el.findtext('time/beats')}/{el.findtext('time/beat-type')}"
                elif el.tag in ('backup', 'forward'):
                    step = F(el.findtext('duration')) / divisions / 4
                    now += step if el.tag == 'forward' else -step
                elif el.tag == 'harmony' and el.find('root') is not None:
                    offset = F(el.findtext('offset') or 0) / divisions / 4
                    bars[0]['chords'].append((now + offset, harmony_name(el)))
                elif el.tag == 'note' and el.find('grace') is None:
                    length = F(el.findtext('duration')) / divisions / 4
                    onset = last if el.find('chord') is not None else now
                    bar = bars[min(int(el.findtext('staff') or 1), count) - 1]
                    if el.find('rest') is not None:
                        if el.get('print-object') != 'no':
                            bar['rests'].append((onset, length))
                    elif el.find('pitch') is not None:
                        p = el.find('pitch')
                        pitch = (p.findtext('step'), int(float(p.findtext('alter') or 0)), int(p.findtext('octave')))
                        tied = any(t.get('type') == 'start' for t in el.findall('tie'))
                        if (el.findtext('notehead') or '') == 'slash':  # "the same again": copy what stood before
                            bar['notes'] += [(o + length, q, d, t) for o, q, d, t in bar['notes'] if onset - length <= o < onset]
                            bar['rests'] += [(o + length, d) for o, d in bar['rests'] if onset - length <= o < onset]
                        else:
                            bar['notes'].append((onset, pitch, length, tied))
                    if el.find('chord') is None:
                        last = now
                        now += length
            for row, bar in zip(rows, bars):
                bar['notes'].sort(key=lambda n: (n[0], midi(n[1])))
                bar['rests'].sort()
                bar['chords'].sort()
                bar.update(key=key, time=time, label=measure.get('number'))
                row.append(bar)
        staves.extend(rows)
    return staves


def midi(pitch):
    return 12 * (pitch[2] + 1) + STEP[pitch[0]] + pitch[1]


KINDS = [  # suffix pattern -> class; first match wins
    (r'^([Mm]aj7|[Mm]a7|M7|j7|Δ7?|major-seventh)$', 'maj7'), (r'^(m7b5|ø7?|-7b5|mi7b5|half-diminished)$', 'm7b5'),
    (r'^(m|mi|min|-)(maj7|M7|Δ7?)$|^major-minor$', 'mM7'), (r'^(dim7|o7|°7|diminished-seventh)$', 'dim7'),
    (r'^(dim|o|°|diminished)$', 'dim'), (r'^(aug|\+|augmented)$', 'aug'), (r'^(m|mi|min|-|minor)$', 'm'),
    (r'^(m|mi|min|-)6$|^minor-sixth$', 'm6'), (r'^(m|mi|min|-)(7|9|11|13).*$|^minor-(seventh|ninth|11th|13th)$', 'm7'),
    (r'^(6|69|6/9|major-sixth)$', '6'), (r'^(7|9|11|13)?sus[24]?$|^suspended.*$', 'sus'),
    (r'^(7|9|11|13).*$|^(dominant.*|augmented-seventh)$', '7'), (r'^([Mm]aj|M|major|)$', ''),
]


def kind_class(text):
    text = text.replace('♭', 'b').replace('♯', '#').replace('(', '').replace(')', '').replace(' ', '')
    return next((name for pattern, name in KINDS if re.match(pattern, text)), text)


def harmony_name(el):
    def name(tag):
        node = el.find(tag)
        if node is None:
            return ''
        alter = int(float(node.findtext(f'{tag}-alter') or 0))
        return node.findtext(f'{tag}-step') + {-1: 'b', 1: '#'}.get(alter, '')
    bass = name('bass')
    return name('root') + ':' + kind_class(el.findtext('kind') or '') + (f'/{bass}' if bass else '')


def note_pairs(a, b):
    """Needleman-Wunsch over notes; a gap costs 2, a wrong pitch or a wrong duration 1 each."""
    def cost(x, y):
        return (x[1] != y[1]) + (x[2] != y[2])
    n, m = len(a), len(b)
    table = [[2 * (i + j) if not i or not j else 0 for j in range(m + 1)] for i in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            table[i][j] = min(table[i-1][j-1] + cost(a[i-1], b[j-1]), table[i-1][j] + 2, table[i][j-1] + 2)
    pairs, i, j = [], n, m
    while i and j:
        if table[i][j] == table[i-1][j-1] + cost(a[i-1], b[j-1]):
            pairs.append((a[i-1], b[j-1])); i -= 1; j -= 1
        elif table[i][j] == table[i-1][j] + 2:
            i -= 1
        else:
            j -= 1
    return table[n][m], pairs


EMPTY = dict(notes=[], rests=[], chords=[], key=None, time=None, label=None)


def align_bars(truth, guess):
    """Pairs of bars (either side may be EMPTY) with the least note difference."""
    def pair_cost(a, b):
        return note_pairs(a['notes'], b['notes'])[0] + (a['rests'] != b['rests'])
    def gap(bar):
        return 2 * len(bar['notes']) + 1
    n, m = len(truth), len(guess)
    t = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        t[i][0] = t[i-1][0] + gap(truth[i-1])
    for j in range(1, m + 1):
        t[0][j] = t[0][j-1] + gap(guess[j-1])
    costs = {}
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            costs[i, j] = pair_cost(truth[i-1], guess[j-1])
            t[i][j] = min(t[i-1][j-1] + costs[i, j], t[i-1][j] + gap(truth[i-1]), t[i][j-1] + gap(guess[j-1]))
    out, i, j = [], n, m
    while i or j:
        if i and j and t[i][j] == t[i-1][j-1] + costs[i, j]:
            out.append((truth[i-1], guess[j-1])); i -= 1; j -= 1
        elif i and t[i][j] == t[i-1][j] + gap(truth[i-1]):
            out.append((truth[i-1], EMPTY)); i -= 1
        else:
            out.append((EMPTY, guess[j-1])); j -= 1
    return out[::-1]


def compare(truth_path, guess_path, doubted=frozenset()):
    """Counts over the page. `doubted` holds (staff index, bar index) of the guess the reader flagged."""
    truth, guess = read_score(truth_path), read_score(guess_path)
    if not any(note[3] for staff in truth for bar in staff for note in bar['notes']):
        # Some public transcriptions leave out every tie, though the page shows them: then ties are not compared.
        for bar in (bar for staff in guess for bar in staff):
            bar['notes'] = [(*note[:3], False) for note in bar['notes']]
    c = dict(notes=0, pitch_ok=0, both_ok=0, duration_ok=0, rests=0, rests_ok=0, extra_notes=0, bars=0, bars_wrong=0, bars_notes_wrong=0,
             bars_extra=0, key_time_wrong=0, chords=0, chords_ok=0, ties=0, ties_ok=0, flagged=0, flagged_wrong=0,
             staves_truth=len(truth), staves_guess=len(guess))
    wrong = []
    for s in range(max(len(truth), len(guess))):
        rows_t = truth[s] if s < len(truth) else []
        rows_g = guess[s] if s < len(guess) else []
        places = {id(bar): i for i, bar in enumerate(rows_g)}
        for a, b in align_bars(rows_t, rows_g):
            _, pairs = note_pairs(a['notes'], b['notes'])
            c['notes'] += len(a['notes'])
            c['extra_notes'] += len(b['notes']) - len(pairs)
            c['pitch_ok'] += sum(x[1] == y[1] for x, y in pairs)
            c['duration_ok'] += sum(x[2] == y[2] for x, y in pairs)
            c['both_ok'] += sum(x[1] == y[1] and x[2] == y[2] for x, y in pairs)
            c['ties'] += sum(x[3] for x in a['notes'])
            c['ties_ok'] += sum(x[3] and y[3] for x, y in pairs)
            c['rests'] += len(a['rests'])
            c['rests_ok'] += len(set(a['rests']) & set(b['rests']))
            names = [x[1] for x in b['chords']]
            for _, name in a['chords']:
                c['chords'] += 1
                if name in names:
                    names.remove(name); c['chords_ok'] += 1
            if a is EMPTY:
                c['bars_extra'] += 1
                is_wrong = True
            else:
                c['bars'] += 1
                notes_wrong = b is EMPTY or a['notes'] != b['notes']  # rests follow from the notes; how they are split is not counted
                is_wrong = notes_wrong or [x[1] for x in a['chords']] != [x[1] for x in b['chords']]
                c['bars_notes_wrong'] += notes_wrong
                c['bars_wrong'] += is_wrong
                if b is not EMPTY and (a['key'], a['time']) != (b['key'], b['time']):
                    c['key_time_wrong'] += 1
            if is_wrong:
                wrong.append(dict(staff=s + 1, bar=a['label'] or f"extra {b['label']}",
                                  truth=describe(a), guess=describe(b)))
            if (s, places.get(id(b))) in doubted:
                c['flagged'] += 1
                c['flagged_wrong'] += is_wrong
    return c, wrong


def describe(bar):
    events = [(o, f"{p[0]}{'b' * -p[1]}{'#' * p[1]}{p[2]}:{d}{'~' if t else ''}") for o, p, d, t in bar['notes']]
    events += [(o, f'r:{d}') for o, d in bar['rests']]
    return ' '.join(x[1] for x in sorted(events)) + ''.join(f' [{x[1]}]' for x in bar['chords'])


if __name__ == '__main__':
    counts, differences = compare(sys.argv[1], sys.argv[2])
    print(counts)
    for d in differences[:40]:
        print(d)
