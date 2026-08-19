# Distilled learnings

A tournament of local coding models building the same in-browser game, scored
by a real browser. The numeric goal is one AI rally of **100 volleys**.

This is a LangGraph-shaped pipeline implemented as a **mutexed state machine**.
When only one model fits in memory, parallel agent nodes are the wrong default.
The primitive that matters is the **unload barrier**.

```
idle
  measure each app          (Playwright, no LLM)
  BARRIER unload
  build model A             (Aider, whole-file)
    Chromium judge  → packet (pageerrors, HUD, volleys)
    same-model fix  → warm weights, live packet
  BARRIER unload
  build model B + judge + fix
  BARRIER unload
  …
  review                    (larger model, read-only)
  optional loop             (only that model's bugs + Next patch)
```

## Split of labor

| Role | Who | Writes code? |
|---|---|---|
| Spec / probe contract | human (`prompts/GAUNTLET.md`) | no |
| Builder | small or mid local model via Aider | yes, one app |
| Judge | Playwright + `window.__pongGauntlet` | no |
| Reviewer | larger local model | no — patches as text |

The builder *devises* the in-page tool. The harness only calls it. That split
is the reusable pattern for any local browser app, not just Pong.

## What actually moved the score

1. **The browser is ground truth.** A model's self-report that "the rally works"
   is worthless next to `volleys` from Chromium.
2. **A tiny JS probe beats a long plan.** Freeze `hook`, `start`, `snapshot`.
   If `start` is not a named export while `index.html` imports `{ start }`,
   none of the physics code ever runs.
3. **Feed one builder its own patch list.** Dumping the full review (including
   the other model's bugs) produced duplicate `export { start }` and ignored
   the actual failing line.
4. **Live `pageerrors` beat essays.** A 9B that saw
   `Duplicate export of 'start'` deleted the extra export and went from a
   blank page to a 22-volley rally. The same model ignored a prose review
   that said the same thing less sharply.
5. **Same-model browser-fix is a first-class node.** Unloading before the fix
   wastes the warm weights. Keep the builder loaded, run Chromium, hand it
   the packet, edit once more.
6. **Do not put `http://` in an Aider `--yes-always` prompt.** Aider will
   scrape the (already dead) judge URL and try to install Playwright into
   its own venv. Always pass `--disable-playwright`. Feed slim metrics only.
7. **Aider whole-file needs a filename fence.** A 9B that correctly diagnosed
   the packet but wrapped the rewrite in ` ```javascript ` applied nothing.
   The 27B used the whole-file fence and landed the edit.
8. **Instant 5–0 means `score++` every frame after a miss.** Call `resetBall()`
   once per point. Do not increment again until the next serve.
9. **Axes must be one sentence in the spec.** Paddles on Z and a ball on Y
   "runs" and still never rallies.
10. **A larger implementer is a different class, not a better reviewer of
    three full sources.** One 27B IQ2 write from a stub reached **73 then 76**
    volleys. Two 9Bs in the same tournament reached **0** and **22**. The
    same 27B, asked to review three full `game.js` files in a 16K window,
    looped on the first app's bullets and never wrote the other sections.
    Review **metrics + five bullets**, or one app per call.

## Observed tournament (one run, three local Ollama builders)

| Builder | After first write | After browser-fix |
|---|---|---|
| Qwen 3.8 9B | 0 volleys (page loaded, hook present, first-to-5 every frame) | 0 — diagnosis in chat, no applied edit |
| Ornith 1.5 9B | blank page, duplicate `export` | **22** volleys |
| Qwen 3.8 27B IQ2 | **73** volleys from a stub | **76** volleys |

100 was not reached. The 27B times out at 45s with a high-70s rally; the next
useful fix is hit-box / paddle speed, not another full rewrite.

## Reuse beyond Pong

1. Freeze a probe contract the judge can call.
2. Let the small local model implement the app + probe.
3. Score in a real browser.
4. Unload.
5. Hand the next builder only its packet + its patch list.
6. Repeat until the numeric goal or the round budget.
