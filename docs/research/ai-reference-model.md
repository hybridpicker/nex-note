# Research: reference model for AI notation editing

- Question: [#5](https://github.com/hybridpicker/nex-note/issues/5), part of the map [#2](https://github.com/hybridpicker/nex-note/issues/2) "AI notation editing v2".
- Researched: 2026-12-07. Sources are the providers' own documentation pages fetched on that date, plus the arXiv papers linked below. No model API was called; no score files were used.
- Status: research note on a branch that is never merged. Facts here go stale fast; see "Staleness" at the end.

## Answer

**Reference model: Claude Opus 5.5 (`claude-opus-5-5`)**, provisional until the benchmark from [#7](https://github.com/hybridpicker/nex-note/issues/7) has run a bake-off against GPT-6.2 Astra and Gemini 4 Carbon.

**Local tier: Gemma 4 31B (`gemma4:31b`) via Ollama**, with Qwen 3.8 27B (`qwen3.8:27b`) as the second candidate in the same bake-off.

No published evaluation measures any current-generation model on notation editing or arranging. The choice therefore rests on documented API properties (tool use, schema guarantees, context, price, latency class) and not on proven musical quality. The quality bar of #2 must be measured, not assumed.

Disclosure: this note was written by a Claude model. That is a reason to treat the Claude recommendation as a hypothesis for the bake-off, not as a result.

## Candidates (official documentation, 2026-12-07)

Prices are standard (non-batch) USD per million tokens.

| Provider | Model ID | Tier | Context | Max output | Input $/MTok | Output $/MTok | Latency class (provider's wording) |
|---|---|---|---|---|---|---|---|
| Anthropic | `claude-fable-5-2` | top | 1M | 128K | 8 | 40 | Moderate |
| Anthropic | `claude-opus-5-5` | flagship | 1M | 128K | 4 | 20 | Moderate |
| Anthropic | `claude-sonnet-5-5` | mid | 1M | 128K | 2 | 10 | Fast |
| Anthropic | `claude-haiku-5-5` | small | 1M | 128K | from 0.10 | from 0.50 | Fastest |
| OpenAI | `gpt-6.2-astra` | flagship | 1.05M | 128K | 8 | 40 | not stated |
| OpenAI | `gpt-6.2-sol` | mid | 1.05M | 128K | 2 | 10 | not stated |
| OpenAI | `gpt-6.1-terra` | lower | 1.05M | 128K | 1 | 5 | not stated |
| Google | `gemini-4-carbon` | flagship | 1M | 64K | 4 | 20 | not stated |
| Google | `gemini-4-neon` | upper mid | 1M | 64K | 3 | 15 | "faster end-to-end" |
| Google | `gemini-4-hydrogen` | mid | 1M | 64K | 1.50 | 7.50 | "speed and efficiency" |
| Google | `gemini-3.8-flash` | low | not stated | not stated | 0.75 (1.50 from 2027-01-01) | 3.75 (7.50 from 2027-01-01) | not stated |

Sources: [Claude models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [OpenAI models](https://developers.openai.com/api/docs/models), [Gemini models](https://aistudio.google.com/docs/models), [Gemini pricing](https://aistudio.google.com/docs/pricing).

Positioning as each provider states it: Anthropic recommends Opus 5.5 as the default "for most workloads" and Fable 5.2 for demanding long-horizon work; OpenAI calls Sol its "go-to model for everyday work ... powering agents at scale" and Astra the choice for the hardest reasoning and coding; Google calls Gemini 4 Carbon its most capable reasoning model for "autonomous multi-step agents".

### Local models (Ollama library)

| Model | Size on disk | Context | Tools | Thinking | Notes |
|---|---|---|---|---|---|
| `gemma4:31b` | 19-20 GB | 256K | yes (native function calling) | configurable | current Nex Note default |
| `gemma4:12b` | about 8 GB | 256K | yes | configurable | laptop option already in the picker |
| `qwen3.8:27b` | 18 GB | 256K | yes | on by default, `reasoning_effort` | most downloaded local tools model on the tools page |
| `gpt-oss:20b` / `:120b` | 14 GB / 65 GB | 128K | yes | low/medium/high | Apache 2.0 |

Sources: [ollama.com/library/gemma4](https://ollama.com/library/gemma4), [ollama.com/library/qwen3.8](https://ollama.com/library/qwen3.8), [ollama.com/library/gpt-oss](https://ollama.com/library/gpt-oss), [Ollama tools search](https://ollama.com/search?c=tools). None of these pages publish tool-calling scores.

## Tool use and structured output

| Provider | Schema-valid tool input | Schema-constrained final output | Caveats for Nex Note |
|---|---|---|---|
| Anthropic | `strict: true` on a tool guarantees `tool_use.input` validates against the schema | `output_config.format` (JSON schema) | On Opus 5.5 and Sonnet 5.5, forced `tool_choice` (`any`/`tool`) returns HTTP 400; use `auto` plus `strict` and an instruction, or structured output. Thinking cannot be disabled on Opus 5.5; effort (default `medium`) is the cost lever. |
| OpenAI | strict function calling (separate guide) | `text.format` `json_schema` with `strict: true` enforces schema adherence; refusals come back in a separate field | First request with a new schema adds latency. Nex Note currently sends `strict: false`. |
| Google | function calling combined with structured output is documented as **preview** for Gemini 4 / 3 | `response_format` with JSON schema; syntactically valid JSON following the structure | Only a subset of JSON Schema; very large or deep schemas can be rejected with 400; `minLength`, `maxLength`, `uniqueItems` and others are silently stripped. |
| Ollama (local) | per-model tool support | `format` takes a JSON schema; docs do not say whether decoding is grammar-constrained | Ollama cloud does not support structured output. Nex Note's local path calls `/api/generate` without `format`. |

Sources: Claude API reference (tool use, structured outputs, Opus 5.5 migration notes) via [platform.claude.com docs](https://platform.claude.com/docs/en/about-claude/models/overview); [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs); [Gemini structured output](https://aistudio.google.com/docs/structured-output); [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs).

For a command engine with a validator, the strongest documented guarantee is a **strict tool schema on every tool call**. Anthropic and OpenAI both document that guarantee as generally available; Google documents tools-plus-schema as preview with stripped constraints. Schema validity is not musical correctness: the validator in `applyDocumentCommands` stays mandatory on every surface.

Independent tool-use benchmarks do not help yet: the public BFCL leaderboard page found was last updated 2025-12-16 and covers none of the models above, and Epoch AI's review (2026-09-10) rated BFCL v4 "flawed" because correct calls can score zero.

## Evidence on music notation

All published evaluations found test older model generations and test understanding, not editing:

- **MSU-Bench** ([arXiv 2511.20697](https://arxiv.org/abs/2511.20697), ACL 2026, v4 2026-04-23): 1,800 questions on complete scores. Best text (ABC) results: Gemini 2.5 Pro 49.4 %, GPT-5 47.3 %, GPT-5-mini 43.7 %, Claude Sonnet 4 42.6 %. Text input beat image input by about 25 points (best PDF: Claude Opus 4, 24.2 %).
- **ABC-Eval** ([arXiv 2509.23350](https://arxiv.org/abs/2509.23350), 2025): seven LLMs, ten sub-tasks; authors report "notable limitations" in symbolic music processing.
- **LilyPond benchmark** ([arXiv 2606.08722](https://arxiv.org/abs/2606.08722), 2026): four open-weight models produce compilable LilyPond, but structural understanding stays weak.
- A 2025 music-theory study ([SCITEPRESS](https://www.scitepress.org/Papers/2025/135061/135061.pdf)) found Claude scoring higher on MusicXML (74 %) than on ABC (57 %); Gemini was lowest on ABC (35 %). Not re-verified beyond the search summary.

What this means for Nex Note:

1. Older frontier models answered under 50 % of score-understanding questions. Arranging quality cannot be inferred from leaderboards; the #7 benchmark has to measure it.
2. Providers were close to each other (within about 7 points); no provider has a demonstrated lead on notation.
3. Structured text beats images by a wide margin, which supports giving the model the JSON score summary and tool reads rather than rendered pages.

## Cost per typical task

Assumed task: arrange or complete a 16-measure, 5-part excerpt with an agent loop of about 10 tool calls.

- Fixed prefix: system prompt plus tool definitions about 6K tokens.
- Score: 5 parts x 16 measures x about 8 events x about 25 tokens per event in JSON = about 16K tokens if read in full; reads happen through tools, so context grows from about 8K to about 30K over the loop.
- Input across 10 turns (history resent each turn): about 190K tokens, of which about 160K are repeated prefix that prompt caching can serve.
- Output: about 20K tokens (tool calls plus thinking; thinking is billed as output on every provider).

| Model | Uncached estimate | With prompt caching (where documented) |
|---|---|---|
| `claude-fable-5-2` | about $2.30 | about $1.10 (cache read 2.5 % of input) |
| `claude-opus-5-5` | about $1.15 | about $0.55-0.60 (cache read 5 %) |
| `claude-sonnet-5-5` | about $0.60 | about $0.30 |
| `claude-haiku-5-5` | about $0.03 | lower |
| `gpt-6.2-astra` | about $2.30 | not verified |
| `gpt-6.2-sol` | about $0.60 | not verified |
| `gemini-4-carbon` | about $1.15 | not verified |
| `gemini-4-hydrogen` | about $0.45 | not verified |
| `gemma4:31b` / `qwen3.8:27b` local | $0 API cost | n/a |

These are order-of-magnitude figures. Real thinking length varies with effort settings and model, and can dominate output cost. Measure real `usage` in the #7 bake-off.

## Why Claude Opus 5.5 as reference

- Documented strict tool schemas plus structured output, both generally available; tool-heavy agent work is the provider's stated purpose for this model.
- 1M context and 128K output: a full ensemble score fits without windowing, which keeps the context-strategy question in #2 open rather than forced.
- Mid price among flagships ($4/$20, same as Gemini 4 Carbon, half of GPT-6.2 Astra and Claude Fable 5.2), with cheap cache reads for a 10-turn loop.
- Nex Note already ships the Anthropic SDK path (`askClaude` in `lib/ai-providers.ts`).
- Escalation path inside the same API: Claude Fable 5.2 if Opus 5.5 at high effort misses the bar.

Against it: no notation evidence favouring Claude (the best older result was Gemini), forced tool choice is unavailable, thinking cannot be turned off, and "Moderate" latency is slower than mid-tier models. Gemini 4 Carbon matches the price, and GPT-6.2 Astra is the other flagship. All three belong in the bake-off.

## Why Gemma 4 31B for the local tier

- Native function calling, configurable thinking, 256K context, about 20 GB on disk: runs on a 32 GB Apple Silicon Mac, which matches the Electron macOS user.
- Already the default and recommended entry in `OLLAMA_MODELS`, so the lower tier needs no new integration.
- Qwen 3.8 27B (18 GB, tools, thinking, 256K) is newer and claims gains on long-horizon agentic tasks, but publishes no numbers. Run both; keep the winner.
- `gpt-oss:20b` (14 GB, 128K) is the smaller fallback; `gemma4:12b` stays the laptop option.

The local tier should use Ollama's `format` JSON schema (or tool calling through the chat endpoint) instead of free text, because nothing guarantees schema-valid output from local models otherwise.

## Side findings in the current code

- `askClaude` defaults to `claude-sonnet-4-6`, two generations behind; it sends no tools, no structured output and no `strict`.
- `askGemini` defaults to `gemini-2.5-flash`, which Google lists as deprecated; API calls are rerouted to `gemini-3.5-flash-lite`.
- `askOpenAI` defaults to `gpt-5.6-sol`, which is not on OpenAI's current models page (`gpt-6.2-sol` is), and sends `strict: false`.
- Privacy (for the #2 privacy assessment): Google states that free-tier data for Gemini 3.8 Flash and Gemini 4 Hydrogen is used to improve products; paid-tier data is not. Users with free Gemini keys would send score content under those terms.

## Staleness

| Fact | Expected shelf life | Recheck |
|---|---|---|
| Model lineup and IDs (all providers) | 1-3 months | provider model pages |
| Prices | 1-3 months; `gemini-3.8-flash` doubles on 2027-01-01 | provider pricing pages |
| `gemini-4-argon` reroutes to `gemini-4-carbon` from 2026-12-15 | dated | Gemini deprecations page |
| Claude retirement commitments (Opus 5.5 not before 2027-09-22) | stable to that date | Anthropic deprecations page |
| Gemini tools-plus-schema "preview" status | weeks to months | Gemini structured output page |
| Ollama tags, sizes, popularity | weeks | ollama.com library |
| Music-notation benchmarks | cover 2025 model generations only | arXiv; replace with own #7 results |
| Token and cost estimate | valid until the pipeline's prompt and tools are designed | recompute from measured `usage` |
