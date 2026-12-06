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
    disabled: false,
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, on) { on ? this._set.add(c) : this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
    fire(ev, arg) { (listeners[ev] || []).forEach(fn => fn(arg)); },
    appendChild() {},
    getContext: () => ctxStub,
    innerHTML: ""
  };
}

const gradient = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get(_, prop) {
    if (prop === "createLinearGradient") return () => gradient;
    if (prop === "canvas") return {};
    if (prop === "measureText") return () => ({ width: 10 });
    return () => {};
  },
  set() { return true; }
});

const els = {};
const el = id => (els[id] = els[id] || makeEl(id));

const windowListeners = {};
global.document = {
  getElementById: id => el(id),
  createElement: () => makeEl("dyn-" + Math.random())
};
global.window = {
  innerWidth: 390,
  innerHeight: 844,
  devicePixelRatio: 2,
  addEventListener(ev, fn) { (windowListeners[ev] = windowListeners[ev] || []).push(fn); }
};
global.navigator = {};
const backing = {};
global.localStorage = {
  getItem: k => (backing[k] === undefined ? null : backing[k]),
  setItem: (k, v) => { backing[k] = String(v); }
};
global.requestAnimationFrame = fn => { global.__raf = fn; };

let error = null;
try {
  eval(fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8"));
} catch (e) {
  console.error("SMOKE_FAIL: load exception", e);
  process.exit(1);
}

function fireKey(key, down) {
  const evs = windowListeners[down ? "keydown" : "keyup"] || [];
  evs.forEach(fn => fn({ key, preventDefault() {} }));
}

let now = 0;
const tick = dt => { now += dt; const cb = global.__raf; global.__raf = null; if (cb) cb(now); };
const run = n => { for (let i = 0; i < n; i++) tick(16.7); };

const results = [];
function check(name, ok) {
  results.push({ name, ok });
  console.log((ok ? "PASS" : "FAIL") + " - " + name);
}

try {
  run(120);
  check("menu attract mode runs", true);

  el("btn-endless").fire("click", {});
  run(100);
  const endlessSpeed = parseInt(el("speed").textContent, 10) || 0;
  check("endless: bike accelerates (" + endlessSpeed + " km/h)", endlessSpeed > 80);

  el("btn-wheelie").fire("pointerdown", { preventDefault() {} });
  const nitroBefore = parseFloat(el("nitro-fill").style.width) || 0;
  run(60);
  el("btn-wheelie").fire("pointerup", { preventDefault() {} });
  const nitroAfter = parseFloat(el("nitro-fill").style.width) || 0;
  check("wheelie charges nitro (" + nitroBefore.toFixed(1) + "% -> " + nitroAfter.toFixed(1) + "%)", nitroAfter > nitroBefore);

  run(1200);
  check("endless: crash or continue without exception", true);

  el("btn-time").fire("click", {});
  run(200);
  const t1 = parseFloat(el("timer-num").textContent) || 0;
  run(200);
  const t2 = parseFloat(el("timer-num").textContent) || 0;
  check("time attack: timer counts down (" + t1 + " -> " + t2 + ")", t2 < t1 || el("overlay").classList.contains("visible"));
  run(2000);

  el("btn-twoway").fire("click", {});
  run(1500);
  check("two-way mode runs without exception", true);

  el("btn-menu").fire("click", {});
  run(60);
  check("back to menu", el("menu").classList.contains("visible"));

  el("btn-garage").fire("click", {});
  check("garage opens", el("garage").classList.contains("visible"));
  el("btn-garage-back").fire("click", {});

  el("btn-settings").fire("click", {});
  check("settings opens", el("settings").classList.contains("visible"));
  el("tg-steer").fire("click", {});
  check("steering toggled to BUTTONS", el("tg-steer").textContent === "BUTTONS");
  el("tg-gfx").fire("click", {});
  check("graphics toggled to LOW", el("tg-gfx").textContent === "LOW");
  el("tg-sound").fire("click", {});
  check("sound toggled OFF", el("tg-sound").textContent === "OFF");
  el("tg-steer").fire("click", {});
  el("tg-gfx").fire("click", {});
  el("tg-sound").fire("click", {});
  el("btn-settings-back").fire("click", {});

  el("btn-endless").fire("click", {});
  run(600);
  check("settings persist and game restarts", (parseInt(el("speed").textContent, 10) || 0) > 50);
} catch (e) {
  error = e;
}

if (error) {
  console.error("SMOKE_FAIL: exception", error);
  process.exit(1);
}
const failed = results.filter(r => !r.ok);
if (failed.length) {
  console.error("SMOKE_FAIL: " + failed.length + " checks failed");
  process.exit(1);
}
console.log("SMOKE_OK: all " + results.length + " checks passed");
process.exit(0);
