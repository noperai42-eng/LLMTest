# Three.js Pong

A local single-player-vs-self pong game. Two humans at one keyboard.

## Files you may write

- `index.html` — shell, import map, overlay UI
- `game.js` — scene, input, physics, score

Do **not** edit `vendor/three.module.js`. Import it as `./vendor/three.module.js`.

## Gameplay

- 3D court: dark floor, two box paddles, one sphere ball
- Left paddle: W / S
- Right paddle: ArrowUp / ArrowDown
- Ball bounces off top/bottom walls and paddles (speed up slightly on paddle hit)
- If the ball passes a paddle, the other side scores
- First to 5 wins. Overlay shows "Left wins" / "Right wins"
- Space restarts a match
- Camera: slightly elevated, looking at center court

## Constraints

- No npm, no extra libraries, no CDN
- No sound required
- Keep `game.js` under ~250 lines if you can

## Done when

Opening `index.html` in a browser shows a 3D court, paddles move, the ball plays, scores update, Space resets.
