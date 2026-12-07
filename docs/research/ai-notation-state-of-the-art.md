# State of the art: AI notation editing (competitors and research)

Research note for issue #4, feeding the wayfinder map #2 ("AI notation editing v2").
Researched 2026-12-07. Sources are primary (arXiv abstracts or full text, vendor
release notes, project repositories and plugin pages). Where only an abstract was
read, the note says so; numbers are quoted only where the source states them.

## Answer in short

- **No major desktop notation program ships a general AI editing assistant.**
  Sibelius has a narrow, local chord-symbol autocomplete; Dorico 6 adds a
  rules-based proofreader, not generative AI; MuseScore Studio 4.7 has no native
  AI. Plain-language score editing exists in smaller products (Songscription's
  "Annie", notei), in third-party MuseScore plugins (Scorehand), and in
  open-source MCP servers (mcp-score). The pattern they share: read the open
  score, apply edits through the host's own edit API, one request = one undo
  step, ask before large or destructive changes.
- **Representation:** research on *prompted* frontier models uses text notations
  almost exclusively (ABC dominant, some LilyPond, custom grids/grammars).
  Text works far better than images (Gemini 2.5 Pro: 96% on text vs. 55% on
  rendered staves for the same questions). No study compares ABC, MusicXML and
  a command DSL head-to-head for *editing* with frontier models. MusicXML wins
  only when models are *trained* on a dedicated MusicXML tokenisation.
- **Reliability comes from structure around the model, not the format alone:**
  tool-grounded analysis (music21 operators) beats LLM-only reasoning by 5-7
  points; editing papers validate output with parsers plus operation-specific
  invariant checks; deterministic operations (transposition) should not be
  left to the model.
- **Benchmarks:** there is no public benchmark for *arranging for real
  ensembles* (ranges, transposing instruments, part writing). Existing ones
  cover understanding (ABC-Eval, SSMR-Bench, CSyMR, LilyBench, MusicTheoryBench,
  WildScore) or narrow editing (drum grooves; Irish-tune lead sheets). Their
  method, programmatic unit tests per instruction validated against musicians,
  is the reusable part. Nex Note must build its own benchmark.

## 1. Commercial and community products

| Product | What the AI does | Notes | Source |
|---|---|---|---|
| Sibelius (Avid) | Chord-symbol autocomplete/suggestions while typing chord symbols (2023.6, hybrid model 2023.8, mobile 2023.11, accept with Space/Tab 2024.8) | Runs locally, opt-in; trained on public-domain music; Avid warns suggestions may be unreliable. No general assistant. | [Avid press 2023-08](https://www.avid.com/press-room/2023/08/avid-augments-sibelius-with-ai-powered-auto-complete-chord-symbols), [What's new Aug 2024](https://www.avid.com/resource-center/whats-new-in-sibelius-august-2024), [Scoring Notes review](https://www.scoringnotes.com/reviews/sibelius-2023-6/) |
| Dorico 6 (Steinberg, 2025-04) | Automatic proofreading while editing | Rules-based checks, not marketed as AI; no generative feature found. | [Steinberg press release 2025-04-30](https://ocl-steinberg-live.steinberg.net/_storage/asset/623820/storage/master/Press%20Release%20-%202025-04-30%20-%20Dorico%206%20-%20EN.pdf) |
| MuseScore Studio 4.7 | None native | 4.7 focuses on engraving, guitar, audio engine; 5.0 announced. | [MuseScore news](https://musescore.com/news/muse-news/musescore-studio-4-7-is-here-dive-lines-smarter-parentheses-and-a-faster-workflow/) |
| Scorehand (MuseScore plugin, v1.4.0, 2026, GPL-3.0) | Chat edits into the open score: voicings, bass lines, easier student parts, drum grooves, lyrics, add bars/instruments | Knows concert vs. written pitch, instrument ranges; asks clarifying questions; asks before overwriting bars; one Ctrl+Z undoes a request; no preview; AI runs on vendor server, provider/format undisclosed. Closest competitor to Nex Note's target user. | [musescore.org project page](https://musescore.org/en/project/scorehand-edit-and-arrange-your-score-plain-english) |
| Songscription "Annie" | Plain-language edits after audio transcription: transpose, time signature, dynamics, fix notes, lyrics, insert bars, hand split | Changes highlighted, undoable in one step (vendor claim, no independent review found). | [songscription.ai](https://songscription.ai/), [vendor blog](https://www.songscription.ai/blog/edit-sheet-music-after-you-make-it) |
| notei | Assistant reads the open score, answers theory questions, applies described edits | Vendor comparison page (updated 2026-11-13) also lists no AI assistant in MuseScore, Dorico, Flat, Noteflight. | [notei comparison](https://notei.co/best-free-music-notation-software) |
| Flat | AI PDF import; ChatGPT app to create/read scores in a Flat account | No native editing assistant found. | [ChatGPT app listing](https://chatgpt.com/plugins/plugin_asdk_app_6ac4c2973f3c8191bdeb8e055462509f) |
| mcp-score (open source, alpha) | MCP server: generation by having the model write **music21 scripts** exporting MusicXML; live editing in MuseScore via a plugin WebSocket bridge (read passages, add notes/dynamics/chords, keys, time signatures, tempo, append measures, transpose, undo) | Requires MuseScore >= 4.4.2; Dorico support experimental via undocumented Remote Control API. | [GitHub tskovlund/mcp-score](https://github.com/tskovlund/mcp-score) |

Takeaway: the "AI edits the score through the editor's command API with
whole-request undo" design that Nex Note already has is the market pattern.
Differentiators still open: visual preview/diff before apply (none found),
transparent provider choice and local mode, and arranging for mixed ensembles
with range/transposition awareness (only Scorehand claims this).

## 2. Research: representations

| Finding | Evidence | Source |
|---|---|---|
| Frontier LLMs reason well over **ABC text** for rule-level theory questions | SSMR-Bench textual: GPT-5 97.0%, Gemini-2.5-Pro 96.2%, DeepSeek-R1 93.6%; small models ~21% | [Wang et al., arXiv 2509.04059 (2025-09)](https://arxiv.org/html/2509.04059v2) |
| **Text beats images** of staves | Same questions rendered as staff images: Gemini-2.5-Pro 55.4% | same |
| Score-level understanding is still weak even in text | ABC-Eval (10 tasks, 1,086 samples): best average GPT-5 55.0; bar counting very prompt-sensitive (30-93%); error detection macro-F1 at most 27; next-bar prediction at most 50 | [Zhao et al., arXiv 2509.23350 (2025-09)](https://arxiv.org/html/2509.23350v1) |
| ABC is compact | ~288 tokens/song, ~38% of MIDI-like encodings (no MusicXML in comparison) | [ChatMusician, arXiv 2402.16153 (2024)](https://arxiv.org/abs/2402.16153) |
| LilyPond: compiles zero-shot, but structure is hard | Open-weight models: recognition tasks fine, bar count and error detection near zero | [LilyBench, arXiv 2606.08722 (2026-06)](https://arxiv.org/abs/2606.08722) (abstract read) |
| **MusicXML wins when the model is trained on it** | Dedicated MusicXML tokenisation beats MIDI and text encodings across 26 trained models (not about prompting frontier models) | [Poltronieri et al., arXiv 2610.34247 (2026-10)](https://arxiv.org/abs/2610.34247) (abstract read) |
| Custom grids/grammars enable zero-shot editing | Drum "drumroll" grid; Libretto's LLM-native grammar with onset slots, voices, bars, plus structural diagnostics for self-revision | [arXiv 2505.08203](https://arxiv.org/abs/2505.08203), [Libretto, arXiv 2606.22708 (2026-06)](https://arxiv.org/abs/2606.22708) (abstracts read) |
| Plan, then write notation | Text2Score: LLM writes a bar-by-bar plan (instruments, key, meter, harmony), a generator writes interleaved ABC; beats a pure LLM agent | [Text2Score, arXiv 2605.13431 (2026)](https://arxiv.org/abs/2605.13431) (abstract read) |

Implication for Nex Note: there is **no evidence that raw MusicXML is a good
prompt format** for frontier models, and some evidence that compact,
bar-structured text (ABC-like) is read well. No study tests a command DSL
against ABC for editing. Because Nex Note's command engine already gives
validation and undo, the evidence supports: a compact, bar-indexed text *view*
of the score for the model to read, and *commands* (not a rewritten score) as
the output. This choice is an inference, not a measured result; the Nex Note
benchmark should test it.

## 3. Research: editing, agents and tool use

- **Zero-shot editing is feasible but not reliable.** "Not that Groove":
  instruction-driven drum-groove edits, 8 LLMs, best 68% passing automated unit
  tests that agree with musicians' judgments.
  [Zhang, arXiv 2505.08203 (2025-05, rev. 2026-05)](https://arxiv.org/abs/2505.08203)
- **Persistent multi-turn editing with a checker.** ABC lead sheets; operations:
  add chords, inpaint bars, transpose. Parser admission plus
  operation-specific invariant checks (melody unchanged when adding chords,
  untouched bars unchanged, target key reached). Llama 3.1 8B base: 29% of
  outputs admissible; after LoRA 99%, compliance 0.98. Full-rewrite output
  still drifted in 157 of 9,043 bars that should not change. Authors note
  deterministic transposition is preferable to model transposition. No frontier
  models tested.
  [Ducca Fernandes et al., arXiv 2609.34994 (2026-09)](https://arxiv.org/html/2609.34994)
- **Tools beat pure reasoning.** CSyMR: ReAct controller calling deterministic
  music21 analysis operators outperforms LLM-only by 5-7 points absolute on 126
  compositional analysis questions.
  [Wang et al., arXiv 2601.11556 (2025-12, rev. 2026-02)](https://arxiv.org/abs/2601.11556)
- **Multi-agent composition** (ComposerX 2024, CoComposer 2025: leader, melody,
  accompaniment, revision, review agents over ABC) improves generated quality
  over single prompts, but evaluation is mostly subjective or audio-aesthetic.
  [ComposerX, arXiv 2404.18081](https://arxiv.org/abs/2404.18081v2),
  [CoComposer, arXiv 2509.00132](https://arxiv.org/pdf/2509.00132)
- **LLMs do not apply music knowledge in multi-step reasoning on their own.**
  [Zhou et al., ISMIR 2024, arXiv 2407.21531](https://arxiv.org/abs/2407.21531)
- **Specialised models** (ChatMusician 2024, NotaGen 2025: ABC, pretrain +
  fine-tune + CLaMP-DPO, conditioned on period/composer/instrumentation)
  generate, they do not edit existing scores, and their domain is narrow.
  [NotaGen, arXiv 2502.18008](https://arxiv.org/abs/2502.18008)

Design lessons supported by the sources:
1. Keep deterministic operations (transposition, range checks, part
   extraction, copying) as tools/commands; let the model decide *what*, not
   compute *how*.
2. Give the model read tools/analysis operators instead of one big context dump.
3. Validate every model output with a parser plus operation-specific
   invariants ("untouched bars unchanged"); emitting commands rather than a
   rewritten score avoids drift in preserved material by construction.
4. Plan before writing for larger tasks (bar-level plan, then notes).

## 4. Benchmarks that exist

| Benchmark | Scope | Format | Editing? |
|---|---|---|---|
| ABC-Eval (2025) | 10 understanding/instruction tasks, 1,086 items | ABC | No (error detection, bar ordering) |
| SSMR-Bench (2025) | 3,200 rule-generated theory questions | ABC + images | No |
| CSyMR-Bench (2025/26) | 126 compositional analysis MCQs | symbolic scores | No |
| LilyBench (2026) | 200 generation prompts + 10 understanding tasks | LilyPond | No |
| MusicTheoryBench (2024) | 367 college-level theory questions | ABC | No |
| WildScore (2025) | reasoning over sheet-music images | images | No ([arXiv 2509.04744](https://arxiv.org/abs/2509.04744v2)) |
| Not that Groove (2025) | instruction-driven drum edits, unit-tested | drum grid | **Yes**, drums only |
| Incremental ABC editing (2026) | add chords, inpaint, transpose with checkers | ABC | **Yes**, monophonic lead sheets |

Gap: nothing measures arranging, accompaniment, counter-melody, harmonisation,
or part simplification for real mixed ensembles (instrument ranges,
transposing instruments, voice leading, playability). The reusable method is
"programmatic unit test per instruction, calibrated once against musicians'
judgments" (Not that Groove) plus "admission vs. conditional compliance
reported separately" (incremental ABC editing). Nex Note's 68 cases in
`lib/benchmark-suite.ts` check command shape; v2 needs musical checkers of this
kind on synthetic or public-domain scores.

## Limits of this research

- Several 2026 papers were read at abstract level only (LilyBench, Libretto,
  Text2Score, MusicXML tokenisation); their numbers were not checked.
- Commercial claims for Scorehand, Songscription and notei are vendor claims;
  no independent evaluation was found.
- No source compares prompt formats (ABC vs. MusicXML vs. command DSL) for
  editing with current frontier models; this is the main open question and
  should be an experiment inside the Nex Note benchmark.
