Read GAUNTLET.md and fix this Pong so a headless harness can score it.

Edit `game.js`. Edit `index.html` only if the overlay or the `start` export is wrong. Do not touch `vendor/`. Do not add new files.

Implement all of GAUNTLET.md, especially:

1. XZ court, Y up, paddles at x=±6 moving on Z, ball velocity (vx, 0, vz).
2. Initialise ball velocity inside start() / resetBall(). Never add an undefined vector.
3. Held-key input. Space restarts a human match.
4. `window.__pongGauntlet` with start / snapshot / stop as specified. hook must be `pong-gauntlet-v1`.
5. AI paddles track `ball.position.z` at ~0.22/frame while gauntlet running.
6. Count volleys on paddle hits. Ignore the first-to-5 win cap during gauntlet.
7. HUD shows scores and `volleys:N`.
8. If index.html imports `{ start }`, export `start`.

Use the speeds in GAUNTLET.md so 100 volleys is possible. Keep game.js under 280 lines. Whole-file rewrite of game.js is fine.

Do not visit URLs. Do not pip install. Do not install Playwright.
