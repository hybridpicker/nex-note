"""Builds public/instruments/electric-guitar from the Black And Green Guitars samples (CC0).

Source: https://github.com/sfzinstruments/karoryfer.black-and-green-guitars, Samples/green.
Its .gitattributes damages some WAV files on checkout: put `* -text` into .git/info/attributes first.

Every recording is brought to one level, so loudness comes from the velocity and the recording gives the
colour. One pack per pitch holds its recordings as MP3 one after another; pitches.json says where.

Usage: uv run --with numpy python scripts/build-guitar-samples.py <checkout>/Samples/green
"""
import json, pathlib, subprocess, sys, wave
from concurrent.futures import ThreadPoolExecutor
import numpy as np

RATE = 44100
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public/instruments/electric-guitar'
NAMES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b']
# Every second pitch: its neighbour is played a semitone away.
KEYS = range(40, 87, 2)
# The level of the electric guitar of FluidR3 over its first 200 ms, so that parts stay in balance.
LEVEL = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0378
PREROLL = 0.004
# name in the pack: (path, how many takes, longest seconds)
SETS = {
    'p': ('ord/twang_{}_p_rr{}', 2, 4.5), 'mf': ('ord/twang_{}_mf_rr{}', 3, 4.5), 'f': ('ord/twang_{}_f_rr{}', 3, 4.5),
    'hammer': ('hammer/hammer_{}_rr{}', 2, 3.5), 'stac': ('stac/staccato_{}_rr{}', 2, 1), 'release': ('rel/release_{}_rr{}', 1, 0.4),
}

def read(path):
    with wave.open(str(path)) as file:
        raw = np.frombuffer(file.readframes(file.getnframes()), np.uint8).reshape(-1, 3).astype(np.int32)
    return ((raw[:, 0] << 8 | raw[:, 1] << 16 | raw[:, 2] << 24) >> 8) / 2**23

def encode(path, longest):
    sound = read(path)
    onset = int(np.argmax(abs(sound) > abs(sound).max() * 0.1))
    level = np.sqrt((sound[onset:onset + RATE // 5] ** 2).mean())
    start = max(0, onset - int(PREROLL * RATE))
    sound = sound[start:start + int(longest * RATE)] * LEVEL / level
    fade = min(len(sound), int(0.05 * RATE) if longest < 2 else int(0.6 * RATE))
    sound[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    peak = abs(sound).max()
    assert peak < 1, (path, peak)
    return subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-f', 'mp3', 'pipe:1'],
        input=sound.astype('<f4').tobytes(), capture_output=True, check=True).stdout

def main():
    source = pathlib.Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    pitches = {}
    with ThreadPoolExecutor(6) as pool:
        for key in KEYS:
            takes = [(f'{name}{take + 1}', source / (path.format(f'{NAMES[key % 12]}{key // 12}', take + 1) + '.wav'), longest)
                for name, (path, count, longest) in SETS.items() for take in range(count)]
            # A few takes were never recorded.
            takes = [take for take in takes if take[1].exists()]
            pack, places = b'', {}
            for (name, *_), data in zip(takes, pool.map(lambda take: encode(*take[1:]), takes)):
                places[name] = [len(pack), len(data)]
                pack += data
            (OUT / f'{key}.bin').write_bytes(pack)
            pitches[key] = places
    (OUT / 'pitches.json').write_text(json.dumps(pitches, separators=(',', ':')) + '\n')

main()
