"""Take the answers that Claude Code subagents wrote (no API, so no cost or time per page) into results/."""
import json, pathlib, sys
source = pathlib.Path(sys.argv[1])
names = json.loads(pathlib.Path('data/reading-names.json').read_text())
for folder, reader in (('answers-a', 'claude-opus-5-6-subagent'), ('answers-b', 'claude-sonnet-5-6-subagent')):
    out = pathlib.Path('results') / reader
    out.mkdir(parents=True, exist_ok=True)
    for file in sorted((source / folder).glob('page-*.json')):
        page, meta = names[file.stem], dict(seconds=None)
        text = file.read_text()
        try:
            json.loads(text)
        except ValueError as error:
            meta['error'] = f'not JSON: {error}'
        (out / f'{page}.json').write_text(text)
        (out / f'{page}.meta.json').write_text(json.dumps(meta))
        print(reader, page, meta)
