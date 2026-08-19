LIVE BROWSER JUDGE just ran YOUR files in headless Chromium. This is measured
page state, not a plan. Do not visit any URL. Do not pip install. Do not
install Playwright. Do not touch `vendor/`.

Edit `game.js` (and `index.html` only if the export/import is wrong).

Apply the judge packet below, in order:

1. If `pageerrors` is non-empty, fix that syntax/runtime error first.
   Duplicate `export` of `start` → keep exactly one `export function start`.
2. If `has_canvas` is false, `start` is not running. Export it if
   `index.html` imports `{ start }`.
3. If the hook is missing, assign `window.__pongGauntlet = { start, snapshot, stop }`
   with `hook: 'pong-gauntlet-v1'` before `start()` returns.
4. If `volleys` is 0: increment `volleys` on every paddle hit (vx reverse).
   While gauntlet AI is on, do **not** stop at 5 points. `snapshot.reason`
   must become `'score' | 'max_volleys' | 'timeout'` when it stops.
   If `leftScore` or `rightScore` is already 5 in under a second, you are
   incrementing score **every frame** after a miss — call `resetBall()`
   once per point, not every frame.
5. AI each frame: `paddle.z += clamp(ball.z - paddle.z, -0.22, 0.22)`.
   Ball velocity is `(vx, 0, vz)`. Paddles at x=±6.
6. `snapshot()` must report real `durationMs` and `ballSpeed`.

Goal: volleys > 0 on the next judge run, then 100.
