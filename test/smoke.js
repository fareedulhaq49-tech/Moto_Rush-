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
    appendChild() {},
    getContext: () => ctxStub
  };
}

const gradient = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get(_, prop) {
    if (prop === "createLinearGradient") return () => gradient;
    if (prop === "canvas") return {};
    if (prop === "roundRect") return function (x, y, w, h) {
      this.__lastRect = [x, y, w, h];
      return true;
    };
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
  addEventListener(ev, fn) { (windowListeners[ev] = windowListeners[ev] || []).push(fn); },
  AudioContext: undefined,
  webkitAudioContext: undefined
};
global.navigator = {};
global.localStorage = { getItem: () => null, setItem() {} };
global.requestAnimationFrame = fn => { global.__raf = fn; };

let failed = 0;
eval(fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8"));

function fireKey(key, down) {
  const evs = windowListeners[down ? "keydown" : "keyup"] || [];
  evs.forEach(fn => fn({ key, preventDefault() {} }));
}

let now = 0;
const tick = dt => { now += dt; const cb = global.__raf; global.__raf = null; if (cb) cb(now); };

fireKey(" ", true);

let maxSpeedSeen = 0;
let maxScoreSeen = 0;
let crashedAt = -1;
let error = null;

try {
  for (let i = 0; i < 3000; i++) {
    if (i % 90 === 0) fireKey(i % 180 === 0 ? "ArrowLeft" : "ArrowRight", true);
    if (i % 90 === 45) fireKey(i % 180 === 45 ? "ArrowRight" : "ArrowLeft", false);
    tick(16.7);
    maxSpeedSeen = Math.max(maxSpeedSeen, parseInt(el("speed").textContent, 10) || 0);
    maxScoreSeen = Math.max(maxScoreSeen, parseInt(el("score").textContent, 10) || 0);
    if (crashedAt < 0 && el("overlay").classList.contains("visible")) {
      crashedAt = i;
      console.log("crash at tick", i, "->", el("overlay-text").textContent);
      el("btn-start").fire("click", {});
    }
  }
} catch (e) {
  error = e;
}

console.log("max speed km/h:", maxSpeedSeen, "max score:", maxScoreSeen);

if (error) {
  console.error("SMOKE_FAIL: exception", error);
  process.exit(1);
}
if (maxSpeedSeen < 100) {
  console.error("SMOKE_FAIL: bike never got fast");
  process.exit(1);
}
if (maxScoreSeen < 50) {
  console.error("SMOKE_FAIL: score too low");
  process.exit(1);
}
if (crashedAt < 0) {
  console.error("SMOKE_FAIL: crash path never exercised");
  process.exit(1);
}
console.log("SMOKE_OK");
process.exit(0);
