# Contributing

Harness changes and new model apps are welcome. Keep the gauntlet probe
stable unless you are deliberately versioning it (`pong-gauntlet-v1` in
[prompts/GAUNTLET.md](prompts/GAUNTLET.md)).

## Add a model app under `apps/`

1. Copy an existing app as a stub (keeps `vendor/three.module.js` and the
   human `SPEC.md`):

   ```bash
   cp -R apps/pong-qwen9b apps/pong-yourmodel
   ```

2. Point `index.html` at that directory’s `game.js`. You may start from a
   stub `game.js`; the builder is supposed to rewrite it.

3. Register the app in **your** `config.yaml` (copy from
   `config.example.yaml` if needed). Use tags from `ollama list`:

   ```yaml
   apps:
     yourmodel:
       dir: apps/pong-yourmodel
       model: qwen2.5-coder:7b
       aider_model: ollama_chat/qwen2.5-coder:7b
       label: YourModel
   ```

4. Do not commit `config.yaml`. Example tags belong in `config.example.yaml`
   only.

The judge scores whatever implements `window.__pongGauntlet`. A new app that
omits the hook fails with `no_hook`.

## Judge-only vs full graph

**Judge-only** (no Ollama, no Aider). Serves the app directory, opens
Chromium, calls the probe:

```bash
python3 -m harness.judge --dir apps/pong-yourmodel --out results/yourmodel.json
```

Graph equivalent (every configured app, still no LLM):

```bash
python3 -m harness.graph --measure-only
python3 -m harness.graph --measure-only --only yourmodel
```

**Full graph** (Ollama + Aider on PATH). Unloads between builders:

```bash
python3 -m harness.graph
python3 -m harness.graph --only yourmodel --fix-turns 1
```

`--only` skips the review node (review compares all apps). `--skip-review`
does the same for a multi-app run.

## Patches

- Prefer small diffs. Do not rewrite `apps/*/vendor/three.module.js`.
- Do not put secrets, home-directory paths, or private Ollama tags in files
  that are committed. Use `~/projects/LLMTest` in docs.
