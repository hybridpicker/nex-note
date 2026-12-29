# Handwritten music through a vision model: trial of 2026-12-29

Can an AI vision model read handwritten sheet music well enough to become an import path in Nex Note?

## Recommendation

**Build it for single-line music and lead sheets. Do not offer piano or score pages yet.**

- Claude Opus 5.6 got 96% of the handwritten notes right in pitch and duration. On melodies, 4 of 68 bars needed a
  correction, on lead sheets 17 of 99. All 131 chord symbols and all 48 ties that could be compared were right.
- Audiveris, the current import, got between 0% and 11% of the notes on the same pages, or no result at all.
- On piano and voice-and-piano pages Opus still got 96% of the notes, but 31 of 140 bars needed a correction, and on the
  densest page 19 of 44. That is a draft, not an import.
- The mistakes are quiet: every bar adds up, and the model marks only some of the wrong ones. The review screen
  therefore matters as much as the reading.

Two checks should come before product work, because this trial could not cover them:

1. **OpenAI was not measured.** No key was entered, so nothing was sent there. In a published benchmark GPT-6 Astra makes
   far fewer mistakes on handwriting than the Claude models of that time, so it may well be the better reader.
2. **A few pages of the owner's own handwriting**, which no model can have seen, through the real API.

## Results

Share of notes with the right pitch *and* duration, and bars that need a correction. Bars are counted per staff.

| Page | Notes | Opus 5.6 | Bars to correct | Sonnet 5.6 | Bars to correct | Audiveris | Bars to correct |
|---|---|---|---|---|---|---|---|
| Lead sheet, neat pen | 120 | 100% | 0 of 32 | 89% | 12 of 32 | 11% | 32 of 32 |
| Lead sheet, quick pen, small phone photo | 108 | 86% | 14 of 33 | 75% | 9 of 33 | no result | all |
| Lead sheet, faint pencil, photo | 88 | 91% | 3 of 34 | 81% | 9 of 34 | 0% | 34 of 34 |
| Melody, quill, 1857, short | 43 | 100% | 0 of 17 | 88% | 3 of 17 | 0% | 17 of 17 |
| Melody, quill, 1857, dense | 162 | 99% | 4 of 51 | 92% | 11 of 51 | 1% | 51 of 51 |
| Voice and piano, 19th century copyist | 271 | 94% | 7 of 36 | 83% | 15 of 36 | 1% | 36 of 36 |
| Piano, neat pen, 1892 | 453 | 99% | 5 of 60 | 93% | 14 of 60 | no result | all |
| Piano, neat pen, dense | 344 | 93% | 19 of 44 | 85% | 27 of 44 | 3% | 43 of 44 |
| **All handwritten pages** | **1589** | **96%** | **52 of 307** | **87%** | **100 of 307** | | |
| Printed cello part (control) | 176 | 100% | 0 of 39 | 100% | 0 of 39 | 95% | 4 of 39 |

Pitch and duration on their own, over all handwritten pages: Opus 96% and 99%, Sonnet 88% and 98%.

The phone photo is only 768 x 1024 pixels, too small for Audiveris. Enlarged three times it gave a result with 6 of 108
notes right.

### Time and cost per handwritten page

| Reader | Time | Output tokens | Estimated API cost |
|---|---|---|---|
| Opus 5.6 | 23 to 120 s, 71 s on average | 2,800 to 14,200 | $0.08 to $0.31, $0.20 on average |
| Sonnet 5.6 | 33 to 108 s, 82 s on average | 4,900 to 16,400 | $0.06 to $0.18, $0.14 on average |
| Audiveris | 4 to 80 s | | none |

The cost is an estimate, not a bill: measured output tokens, about 6,600 input tokens for picture and prompt, and list
prices of $4/$20 (Opus) and $2/$10 (Sonnet) per million input/output tokens.

## Typical mistakes

- **One step or a third off.** 45 of the 58 wrong pitches of Opus and 149 of 169 of Sonnet. Rhythm is rarely wrong.
- **The same mistake every time.** On the phone photo Opus read one B as C, and the figure comes back in 14 bars. Those
  14 bars are really one correction.
- **What is likely instead of what is written.** In the 1892 piano page a bar has an A in a C major passage; both models
  wrote the G that fits the harmony. Both also reported using harmony to settle unclear notes.
- **Ledger lines.** In the voice and piano page a chord with G flat on the third ledger line came out one third too low.
- **Accidentals** that the writer left out or that carry over from earlier: 12 notes for Opus.
- **Shorthand.** Two signs in the dense melody were read as "repeat the last bar", where the reference has a rest.

### How well are wrong bars marked?

Opus left out no beat: all bars added up, so a check of the bar sums found none of its mistakes. Over the seven pages
where the bars of both readings line up (263 bars, 33 of them wrong for Opus):

| Mark a bar when | Bars marked | Wrong bars found |
|---|---|---|
| The two models disagree | 69 | 24 of 33 |
| They disagree, or Opus is unsure | 87 | 31 of 33 |

Over all eight pages Opus marked 54 bars as unsure by itself; 20 of them were wrong, out of 52 wrong bars. A second
reading is therefore the best source for "please check this bar". It costs about $0.14 more per page.

## Sketch of the import

1. The user picks a photo. The app asks for a sharp, straight picture and warns when it is small.
2. **Before anything is sent**, a notice says that the picture goes to the chosen AI provider, names the provider, and
   gives the usual cost. Nothing is sent without that confirmation. Camera data such as the place is removed first.
3. The server route sends the picture with the user's key, as the chat route does today
   ([ADR 0003](./adr/0003-session-keys-relayed-by-server.md)). The key stays out of logs.
4. The model answers in a fixed structure: bars with pitch, duration, voice, ties, key, time and chord symbols. The app
   builds MusicXML from it and checks every bar sum.
5. The score opens with **the photo beside it**; selecting a bar shows its place in the photo. That place was not part
   of this trial: the model would have to return it, or the app would have to find the staves.
6. **Doubtful bars are marked**: the model is unsure, the sum is wrong, or an optional second reading disagrees.
7. Correcting a bar offers the same correction for identical bars.

The app's current Claude choice, `claude-sonnet-4-6`, was not tested. The feature needs a current model.

## How it was measured

- **Pages:** eight public handwritten pages and one printed control. Three lead sheets come from
  [JAZZMUS](https://arxiv.org/abs/2509.05329) (CC BY-NC 4.0), the others from
  [MusiCorpus](https://arxiv.org/abs/2605.18436) (CC BY-NC-SA 4.0). The licences do not allow commercial use, so
  pictures and transcriptions are not in this repository.
- **Claude** read the pages in Claude Code, not through the API. Each page got one look and the prompt and answer format
  of the trial script. The logs show that the readers opened only the task and the pictures, never a reference; Sonnet
  opened the phone photo twice.
- **Audiveris** ran with the arguments of the app's own import (`app/api/convert-pdf/route.ts`).
- **Scoring** compares sounding pitch and written duration note by note, bar by bar. Grace notes are ignored. A test turns
  the references into model answers and back; it came back without a difference on eight of the nine pages. The 1892
  piano page cannot take that test, because a voice there starts in the middle of a bar.

### Limits

- **Small sample:** eight pages, one reading each. A second run would give somewhat different numbers.
- **Known pieces:** both models recognised lead sheets by their titles and said that memory helped with unclear notes. The
  lead sheet numbers are probably too good. Opus did not recognise the piano pages or the voice and piano page. Any
  public page may have been in the training data.
- **Not the API:** Claude Code may scale pictures differently, and the answer format was not enforced. Three pages shared
  one conversation.
- **References corrected by Claude:** three wrong bars were corrected after looking at the picture (two bars in the 1892
  piano page before the readings, one note in the voice and piano page after them). Ties are not compared on pages
  whose reference has none. The rest was left as published, also where the page itself is unclear. This check was
  made by the same model family that was measured.
- **Dense piano page:** the bars around a key change are split differently in the reference, which makes a few bars count
  as wrong. Key and time signatures are not part of the figures, since several pages show none.

### Published results for comparison

- [OmniScore-Bench](https://arxiv.org/abs/2611.17870), table S16, handwritten pages, normalised edit distance (lower is
  better): GPT-6 Astra 18.2, GPT-6.1 Sol 27.3, Claude Opus 5.5 51.9, Gemini 4 Argon 52.3, Claude Fable 5.1 66.0. The
  pages, the measure and the model versions differ, so these figures cannot be set against the ones above. They do
  warn against expecting 96% on every page.
- [arXiv 2609.05662](https://arxiv.org/abs/2609.05662), table 2: the best specialised model there has a symbol error rate
  of 27% to 33% on real handwritten single-line pages.

## Repeating it

The scripts are in `trials/handwriting/`; pages and answers stay on the machine that ran them. This sends the pages to
OpenAI and Claude, asks for each key in a hidden prompt, and sends no new page once $10 is spent:

```bash
cd trials/handwriting && uv run trial.py run --models gpt-6.3-astra,claude-opus-5-6
```

`uv run trial.py report` then scores every reader in the same way.
