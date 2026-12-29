"""Do two readers disagree where one of them is wrong? Bar by bar, for pages where all bar counts match."""
import json, score
A, B = 'results/claude-opus-5-6-subagent/', 'results/claude-sonnet-5-6-subagent/'
total = {}
for p in json.load(open('data/pages.json')):
    if p['id'] == 'mc-trio-part': continue
    t, a, b = (score.read_score(f) for f in ('data/' + p['truth'], A + p['id'] + '.musicxml', B + p['id'] + '.musicxml'))
    if [len(x) for x in t] != [len(x) for x in a] or [len(x) for x in a] != [len(x) for x in b]:
        print(p['id'], 'left out, bar counts differ'); continue
    raw = json.load(open(A + p['id'] + '.json'))
    ties = any(n[3] for s in t for m in s for n in m['notes'])
    key = lambda m: [n if ties else n[:3] for n in m['notes']]
    c = dict(bars=0, opus_wrong=0, sonnet_wrong=0, differ=0, wrong_and_differ=0, same_wrong=0, flag_or_differ=0, wrong_caught=0)
    for s in range(len(t)):
        for i, (x, y, z) in enumerate(zip(t[s], a[s], b[s])):
            w, d, f = key(y) != key(x), key(y) != key(z), raw['staves'][s]['measures'][i]['unsure']
            for k, v in dict(bars=1, opus_wrong=w, sonnet_wrong=key(z) != key(x), differ=d, wrong_and_differ=w and d,
                             same_wrong=w and not d, flag_or_differ=d or f, wrong_caught=w and (d or f)).items(): c[k] += v
    print(p['id'], c)
    for k, v in c.items(): total[k] = total.get(k, 0) + v
print('total', total)
