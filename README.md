# LLMTest

A mutexed tournament for **local** coding models that build and improve the
same in-browser app. The reference task is Three.js Pong. The score is a
single integer: **can two AI paddles rally for 100 volleys?**

This is the LangGraph you would run if one process could load several models
at once. On a typical local runtime it cannot, so the graph is a sequential
state machine with an **unload barrier** between every LLM node. Playwright
is a first-class node, not an afterthought.

```
measure (no LLM)
  → build A (Aider) → Chromium judge → same-model fix
  → unload
  → build B → judge → fix
  → unload
  → review (read-only)
```

See [LEARNINGS.md](LEARNINGS.md) for what actually changed the score.

## Layout

```
apps/               three independent Pong implementations
  pong-qwen9b/
  pong-ornith9b/
  pong-iq227b/
harness/
  judge.py          headless Chromium, calls window.__pongGauntlet
  graph.py          mutexed tournament
  ollama_util.py    load / unload
prompts/            gauntlet contract + builder / fix / review prompts
config.example.yaml remap model tags to whatever Ollama serves
```

`vendor/three.module.js` is Three.js r170 (MIT), vendored so the games run
with no npm and no CDN.

## Probe contract

Every app must expose:

```js
window.__pongGauntlet.start({ ai: true, maxVolleys: 100, maxMs: 45000 })
window.__pongGauntlet.snapshot()  // { hook: 'pong-gauntlet-v1', volleys, … }
window.__pongGauntlet.stop()
```

Full rules: [prompts/GAUNTLET.md](prompts/GAUNTLET.md).

## Setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 -m playwright install chromium

cp config.example.yaml config.yaml   # edit model tags
# Ollama serving those tags, Aider on PATH
```

## Run

Judge one app (no LLM):

```bash
python3 -m harness.judge --dir apps/pong-iq227b --out results/iq2.json
```

Full tournament (one model at a time):

```bash
python3 -m harness.graph
python3 -m harness.graph --only ornith --fix-turns 1
python3 -m harness.graph --continue-from results/run-YYYYMMDD-HHMMSS
```

Open any `apps/*/index.html` via a local static server (ES modules will not
load from `file://`).

## One recorded tournament

Same gauntlet, three local Ollama builders, one 45s rally budget:

| App | Volleys after browser-fix |
|---|---|
| Qwen 3.8 9B | 0 |
| Ornith 1.5 9B | 22 |
| Qwen 3.8 27B IQ2 | 76 |

## License

Harness, prompts, and game sources: MIT. Three.js vendor file: MIT
(Three.js authors).
