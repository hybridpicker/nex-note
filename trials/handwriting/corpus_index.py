"""Descriptions and transcription facts of the MusiCorpus test pages, read with small range requests."""
import io, json, re, struct, zipfile, zlib, collections
from concurrent.futures import ThreadPoolExecutor
import remote_zip
z = zipfile.ZipFile(io.BufferedReader(remote_zip.Remote(), 1 << 20))
remote = remote_zip.Remote()
def read(name):
    i = z.getinfo(name)
    raw = remote.fetch(i.header_offset, min(remote_zip.SIZE, i.header_offset + 30 + len(name.encode()) + 400 + i.compress_size))
    a, b = struct.unpack('<HH', raw[26:30]); body = raw[30 + a + b:][:i.compress_size]
    return body if i.compress_type == 0 else zlib.decompress(body, -15)
if __name__ == '__main__':
    todo = []
    for c in ('CVC.Dolores', 'UFAL.OmniOMR'):
        s = json.load(open(f'data/musicorpus/{c}.splits.json')); names = s.get('test') or s['splits']['test']
        todo += [(c, str(n).split('/')[-1]) for n in names]
    print(len(todo), todo[:2])
    def job(t):
        c, n = t; base = f'musicorpus_v1.0/{c}/{n}/'
        try:
            m = json.loads(read(base + 'metadata.json')); x = read(base + 'transcription.musicxml').decode()
        except Exception as e: return dict(page=n, error=repr(e)[:80])
        g = lambda k: str(m.get(k))[:60]
        return dict(corpus=c, page=n, **{k: g(k) for k in ('notation_complexity','clarity','systems','date','author','author_date','title_description','production','scribal_data','dpi')},
            parts=x.count('<score-part '), staves=max([1]+[int(v) for v in re.findall(r'<staves>(\d+)', x)]), bars=x.count('<measure '), notes=len(re.findall(r'<note[ >]', x)), jpg=z.getinfo(base+'image.jpg').file_size//1000)
    with ThreadPoolExecutor(12) as p: rows = list(p.map(job, todo))
    json.dump(rows, open('data/musicorpus/index.json', 'w'), indent=0)
    ok = [r for r in rows if 'error' not in r]; print(len(ok), [r for r in rows if 'error' in r][:2])
    print(collections.Counter((r['corpus'], r['production'], r['notation_complexity'], r['clarity'], r['systems']) for r in ok).most_common(40))
