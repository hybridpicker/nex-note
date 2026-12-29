"""The sending path with a fake provider: redaction, limit, cache and report. Sends nothing."""
import argparse, json, pathlib, tempfile, trial, selftest
trial.RESULTS = pathlib.Path(tempfile.mkdtemp())
trial.PAGES = trial.RESULTS / 'pages.json'
trial.PAGES.write_text(json.dumps([dict(id='syn-lead', image='syn/readme-lead-sheet-1.png', truth='syn/readme-lead-sheet.musicxml')]))
trial.getpass.getpass = lambda text: 'sk-secret'
calls = []
def fake(key, model, jpeg):
    calls.append(model)
    if model == 'gpt-6.2-sol': raise RuntimeError(f'bad key {key}')
    return json.dumps(selftest.as_answer('data/syn/readme-lead-sheet.musicxml')), 5000, 10000
trial.ASK = dict(claude=fake, openai=fake, gemini=fake)
args = argparse.Namespace(models='claude-opus-5-6,gpt-6.2-sol', pages='syn-lead', repeat=2, limit=10)
trial.run(args); assert len(calls) == 4
trial.run(args); assert len(calls) == 6, 'good answers are kept, failed ones asked again'
trial.report(args)
assert not any('sk-secret' in f.read_text() for f in trial.RESULTS.rglob('*.json'))
args.limit = 0; args.models = 'claude-fable-5-2'; trial.run(args); assert len(calls) == 6
print('fake provider ok')
