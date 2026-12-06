const fs = require("fs");
const path = require("path");

function makeEl(id) {
  const listeners = {};
  return {
    id,
    listeners,
    style: {},
    textContent: "",
    width: 0,
    height: 0,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    fire(ev, arg) { (listeners[ev] || []).forEach(fn => fn(arg)); },
    getContext: () => ctxStub
  };
}

const gradient = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get(_, prop) {
    if (prop === "createLinearGradient") return () => gradient;
    if (prop === "canvas") return {};
    return () => {};
  },
  set() { return true; }
});

const els = {};
const el = id => (els[id] = els[id] || makeEl(id));

const windowListeners = {};
global.document = {
  getElementById: id => el(id),
  addEventListener() {}
};
global.window = {
  innerWidth: 390,
  innerHeight: 844,
  devicePixelRatio: 2,
  addEventListener(ev, fn) { (windowListeners[ev] = windowListeners[ev] || []).push(fn); }
};
global.localStorage = { getItem: () => null, setItem() {} };
global.requestAnimationFrame = fn => { global.__raf = fn; };

eval(fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8"));

function fireKey(key, down) {
  const evs = windowListeners[down ? "keydown" : "keyup"] || [];
  evs.forEach(fn => fn({ key, preventDefault() {} }));
}

fireKey(" ", true);
const gas = el("btn-gas");
gas.fire("pointerdown", { preventDefault() {} });

let now = 0;
const tick = dt => { now += dt; const cb = global.__raf; global.__raf = null; if (cb) cb(now); };

for (let i = 0; i < 1200 && !global.__raf; i++) tick(0);

let endTick = -1;
for (let i = 0; i < 900; i++) {
  tick(16.7);
  if (endTick < 0 && el("overlay").classList.contains("visible")) {
    endTick = i;
    console.log("game over at tick", i, "time(s)", (i * 16.7 / 1000).toFixed(2));
    console.log("overlay text:", el("overlay-text").textContent);
    break;
  }
}
if (endTick < 0) console.log("survived all 900 ticks (~15s)");

const score = parseInt(el("score").textContent, 10) || 0;
const coins = parseInt(el("coins").textContent, 10) || 0;
console.log("score(m):", score, "coins:", coins, "fuel%:", el("fuel-fill").style.width);

if (score > 50) {
  console.log("SMOKE_OK");
} else {
  console.error("SMOKE_FAIL: bike did not travel");
  process.exit(1);
}
