# Pong gauntlet v1

In-page test tool + 100-volley target. The outer harness (Playwright) will
call `window.__pongGauntlet`. You implement that object in `game.js`.

Do **not** edit `vendor/three.module.js`.

## Coordinate system (mandatory)

Do not mix axes. A common failure is paddles moving on Y while the ball
travels on Z.

- **Y is up.** Play on the **XZ plane**.
- Left paddle at **x = -6**, right paddle at **x = +6**.
- Paddles move along **Z only**. Clamp z to `[-5.5, 5.5]`.
- Ball velocity is `(vx, 0, vz)`. Never give the ball a Y velocity.
- Top/bottom walls at **z = ±6**. Bounce `vz`.
- A miss: `|ball.x| > 7`. Left miss → right scores, and vice versa.
- Camera: elevated, looking at origin, e.g. `(0, 10, 14)`.

## Speeds (so 100 volleys is physically possible)

- Paddle speed ≈ **0.22 units/frame**.
- Ball launch speed ≈ **0.16 units/frame**, slightly random `vz`.
- On paddle hit: speed `*= 1.02`, cap **0.35**.
- **Held keys**, not keydown-once: W/S left, ArrowUp/ArrowDown right.
- Space restarts a human match (scores 0–0, new ball).
- First to 5 still wins in human mode. **Gauntlet mode ignores the win cap.**

## Volley metric

A **volley** is one successful paddle hit (ball reverses `vx` after overlapping
that paddle). Not a wall bounce. Not a score.

Target: **one rally of 100 volleys** with both paddles on AI.

## The tool you must add

Attach this exact API after the scene exists (end of `start()` or at module
load). Extra fields are fine; missing fields fail the harness.

```js
window.__pongGauntlet = {
  start(opts = {}) {
    // opts.ai        default true
    // opts.maxVolleys default 100
    // opts.maxMs      default 45000
    // Reset scores + volleys. Place ball at origin with a real velocity.
    // If ai, both paddles track ball.position.z every frame.
    // While gauntlet running: do not stop at 5 points.
    // Stop and set reason when:
    //   volleys >= maxVolleys  → 'max_volleys'
    //   a side scores          → 'score'
    //   elapsed >= maxMs       → 'timeout'
  },
  snapshot() {
    return {
      hook: 'pong-gauntlet-v1',
      running: false,
      volleys: 0,
      leftScore: 0,
      rightScore: 0,
      gameOver: false,
      winner: null,
      durationMs: 0,
      ballSpeed: 0,
      errors: [],
      reason: null, // 'max_volleys' | 'score' | 'timeout' | 'crash' | null
    };
  },
  stop() { /* freeze ball, running=false */ },
};
```

HUD line (keep the human score overlay): `L-R   volleys:N`

## AI paddles

Each frame, if gauntlet AI is on:

```
target = ball.position.z
paddle.z += clamp(target - paddle.z, -PADDLE_SPEED, PADDLE_SPEED)
```

Both sides. No randomness. The ball must be interceptable at the speeds above.

## Export

If `index.html` does `import { start } from './game.js'`, you **must**
`export function start`. Call `resetBall()` from `start()` before `animate()`.
`ball.velocity` (or `ball.userData.velocity`) must exist before the first frame.

## Files

You may edit `game.js` and `index.html` only. Stay under ~280 lines in `game.js`.
No npm, no CDN, no new libraries.

## Done when

1. Opening `index.html` shows court, paddles, ball, scores.
2. `window.__pongGauntlet.snapshot().hook === 'pong-gauntlet-v1'`.
3. `start({ai:true, maxVolleys:100})` runs without throwing.
4. A gauntlet run can produce **volleys > 0**. Stretch goal: **100**.
