# LLMTest

Local coding models, one GPU, one score: **can two AI paddles rally for 100 volleys?**

A mutexed tournament harness. Models build and improve the same in-browser
Three.js Pong. Playwright is a first-class judge — not a screenshot afterthought.
On a typical local runtime you cannot keep several LLMs loaded, so the graph is
a sequential state machine with an **unload barrier** between every model node.

```
measure (no LLM)
  → build A (Aider) → Chromium judge → same-model fix
  → unload
  → build B → judge → fix
  → unload
  → review (read-only)
```

See [LEARNINGS.md](LEARNINGS.md) for what actually moved the score, and
[CONTRIBUTING.md](CONTRIBUTING.md) to add a model app.

## Why it exists

Self-reported “the rally works” is not a score. The numeric goal is one AI
rally of **100 volleys**, counted by `window.__pongGauntlet` inside headless
Chromium. The builder implements the in-page probe; the harness only calls it.
That split is reusable for any local browser app, not just Pong.

## Probe contract

Every app must expose:

```js
window.__pongGauntlet.start({ ai: true, maxVolleys: 100, maxMs: 45000 })
window.__pongGauntlet.snapshot()  // { hook: 'pong-gauntlet-v1', volleys, … }
window.__pongGauntlet.stop()
```

Full rules: [prompts/GAUNTLET.md](prompts/GAUNTLET.md). Do not change the
contract unless you are versioning a new gauntlet.

## Layout

```
apps/               independent Pong implementations (one per builder)
  pong-qwen9b/
  pong-ornith9b/
  pong-iq227b/
harness/
  judge.py          headless Chromium, calls window.__pongGauntlet
  graph.py          mutexed tournament
  ollama_util.py    load / unload
prompts/            gauntlet contract + builder / fix / review prompts
config.example.yaml example Ollama tags — copy to config.yaml (gitignored)
```

`vendor/three.module.js` is Three.js r170 (MIT), vendored so the games run
with no npm and no CDN.

## Setup

```bash
git clone https://github.com/noperai42-eng/LLMTest.git ~/projects/LLMTest
cd ~/projects/LLMTest

python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 -m playwright install chromium

cp config.example.yaml config.yaml   # remap model tags; never commit this file
# Ollama serving those tags, Aider on PATH
```

`config.yaml` is gitignored. Put local Ollama tags and host overrides there,
not in the example file.

## Run a tournament

Judge one app (no LLM, Playwright only):

```bash
python3 -m harness.judge --dir apps/pong-iq227b --out results/iq2.json
```

Full graph (one model resident at a time):

```bash
python3 -m harness.graph
python3 -m harness.graph --only ornith --fix-turns 1
python3 -m harness.graph --continue-from results/run-YYYYMMDD-HHMMSS
```

Measure every app without calling a builder:

```bash
python3 -m harness.graph --measure-only
```

Open any `apps/*/index.html` via a local static server (ES modules will not
load from `file://`).

## Recorded results

Same gauntlet, three local Ollama builders, one 45s rally budget:

| App | Volleys after browser-fix |
|---|---|
| Qwen 3.8 9B | 0 |
| Ornith 1.5 9B | 22 |
| Qwen 3.8 27B IQ2 | 76 |

100 was not reached. Distilled notes: [LEARNINGS.md](LEARNINGS.md).

## License

Harness, prompts, and game sources: [MIT](LICENSE). Three.js vendor file: MIT
(Three.js authors).
