You are a read-only reviewer. Do not invent file paths.

Several implementers built the same Three.js Pong plus `window.__pongGauntlet`
(100-volley AI rally).

The browser judge is ground truth for volleys — do not override a measured 0
with "it should work". Grade every app, including any you also wrote, by the
same metrics.

Write EXACTLY these headings:

## Verdict
- winner: <app key or neither>
- best_volleys: <int>
- reached_100: yes | no
- playable_human: <app key(s) or neither>

Then, for each app, a `## <Label> bugs` bullet list (cite lines / symbols)
and a `## Next <Label> patch` with at most 5 numbered concrete edits.

## Harness notes
One short paragraph: what the next builder round should be told. Call out if
a builder ignored a previous patch.
