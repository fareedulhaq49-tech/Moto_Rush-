# 🏍️ NITRO RIDER

A 3D-perspective highway bike racer for mobile browsers. Pure HTML5 Canvas + vanilla JS — no dependencies, no build step.

**Play:** https://fareedulhaq49-tech.github.io/Moto_Rush-/

## How to play

- The bike accelerates on its own — **drag anywhere** on the screen to steer
- **BRAKE** — slow down
- **NITRO** — hold for rocket speed (fills up over time, or grab glowing 💠 nitro canisters on the road)
- Weave through traffic: passing close at speed gives **NEAR MISS** bonuses; chain them within 3s for a **combo multiplier** up to x5
- Watch out for trucks — they are wider
- Time of day cycles live: day → sunset → night (with headlights and stars) → dawn
- Collision = game over. Your best score is saved locally

Keyboard (desktop): `←`/`→` or `A`/`D` steer, `↓`/`S` brake, `Shift` nitro, `Space` start.

## What makes it different

- Nitro boost system with pickups, exhaust flames and screen shake
- Continuous day/night cycle with dynamic palette, sun/moon, stars and headlight beams
- Near-miss combo scoring
- Endless procedurally generated road with hills and curves (segment-based pseudo-3D projection, hand-written)

## Project layout

- `/` — this game (NITRO RIDER)
- `/moto-rush/` — the previous 2D hill-climb game, still playable at `/moto-rush/`
- `test/smoke.js` — headless DOM-stubbed simulation: `node test/smoke.js`
