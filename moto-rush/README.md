# 🏍️ Moto Rush

A mobile-first HTML5 motorcycle game. Open `index.html` in a mobile browser (or serve the folder and visit from your phone) and ride.

## How to play

- **GAS** (right button) — accelerate; in the air it rotates you forward (frontflip)
- **BRAKE** (left button) — slow down; in the air it rotates you backward (backflip)
- Collect 🪙 coins, watch your fuel bar, and don't land on your head
- Distance is your score; your best run is saved locally
- Keyboard: `→`/`D` gas, `←`/`A` brake, `Space` start

## Run it

Any static server works:

```bash
npx serve .
# or
python3 -m http.server 8080
```

Then open the URL on your phone or in a desktop browser.

## Tech

- Pure HTML5 Canvas + vanilla JS, no dependencies, no build step
- Procedurally generated rolling terrain (seeded value noise)
- Two-wheel physics: slope-following suspension, crest launches, air control, crash-on-bad-landing
- Touch controls with pointer events, safe-area aware HUD
- Headless smoke test: `node test/smoke.js`
