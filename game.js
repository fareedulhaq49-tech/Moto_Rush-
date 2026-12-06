(() => {
  "use strict";

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const bestMenuEl = document.getElementById("best-menu");
  const speedEl = document.getElementById("speed");
  const overlay = document.getElementById("overlay");
  const overlayText = document.getElementById("overlay-text");
  const btnStart = document.getElementById("btn-start");
  const btnBrake = document.getElementById("btn-brake");
  const nitroFill = document.getElementById("nitro-fill");

  let W = 0, H = 0, DPR = 1;
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * DPR;
    canvas.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  const SEG_LEN = 200;
  const ROAD_W = 2100;
  const DRAW_DIST = 220;
  const CAM_H = 1050;
  const FOV = 100;
  const CAM_DEPTH = 1 / Math.tan((FOV / 2) * Math.PI / 180);
  const PLAYER_Z = CAM_H * CAM_DEPTH;
  const LANES = [-0.62, 0, 0.62];
  const MAX_SPEED = 12000;
  const NITRO_SPEED = 16500;
  const ACCEL = 3400;
  const BRAKE_DECEL = 10000;
  const NITRO_MAX = 100;
  const CAR_COLORS = ["#c0392b", "#2c6fbb", "#e8e6e3", "#2c3e50", "#f4b942", "#27ae60", "#8e44ad", "#d35400"];

  let best = parseInt((typeof localStorage !== "undefined" && localStorage.getItem("nitro-rider-best")) || "0", 10);
  bestEl.textContent = best;
  bestMenuEl.textContent = best;

  let segments = [];
  let cars = [];
  let nitros = [];
  let state = "menu";
  let position = 0;
  let speed = 0;
  let playerX = 0;
  let steer = 0;
  let score = 0;
  let combo = 0;
  let comboTimer = 0;
  let nitro = 0;
  let boosting = false;
  let braking = false;
  let lastTime = 0;
  let popups = [];
  let shake = 0;
  let startTime = 0;
  let fogR = 200, fogG = 120, fogB = 60;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function rrect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function easeIn(a, b, t) { return a + (b - a) * t * t; }
  function easeOut(a, b, t) { return a + (b - a) * (1 - (1 - t) * (1 - t)); }
  function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

  function lastY() {
    return segments.length ? segments[segments.length - 1].p2y : 0;
  }

  function addSegment(curve, y) {
    const i = segments.length;
    segments.push({
      index: i,
      curve,
      p1y: lastY(),
      p2y: y,
      clip: 0,
      spriteSeed: (Math.sin(i * 12.9898) * 43758.5453) % 1
    });
  }

  function addRoad(enter, hold, leave, curve, dy) {
    const startY = lastY();
    const endY = startY + dy * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) addSegment(easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
    for (let n = 0; n < hold; n++) addSegment(curve, easeInOut(startY, endY, (enter + n) / total));
    for (let n = 0; n < leave; n++) addSegment(easeOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }

  let pieceCount = 0;
  function generateAhead(uptoIndex) {
    while (segments.length < uptoIndex) {
      const r = (Math.sin((pieceCount * 7.31) + 3.7) * 43758.5453) % 1;
      const pick = Math.abs(r);
      if (segments.length < 60) {
        addRoad(10, 40, 10, 0, 0);
      } else if (pick < 0.3) {
        addRoad(15, 25 + Math.floor(pick * 200) % 40, 15, 0, (Math.abs(r * 3) - 1) * 20);
      } else if (pick < 0.65) {
        const dir = r > 0 ? 1 : -1;
        addRoad(18, 30 + Math.floor(pick * 500) % 50, 18, dir * (1.6 + Math.abs(r) * 2.4), (Math.abs(r * 7) % 1 - 0.5) * 30);
      } else {
        const dir = r > 0 ? 1 : -1;
        addRoad(14, 16, 14, dir * 2.2, 0);
        addRoad(14, 16, 14, -dir * 2.2, 0);
      }
      pieceCount++;
    }
  }

  function findSegment(z) {
    const idx = clamp(Math.floor(z / SEG_LEN), 0, segments.length - 1);
    return segments[idx];
  }

  function laneOffset() {
    return LANES[Math.floor(Math.random() * 3)];
  }

  function freeSpot(z, gap) {
    for (const c of cars) if (Math.abs(c.z - z) < gap) return false;
    for (const n of nitros) if (Math.abs(n.z - z) < gap) return false;
    return true;
  }

  function respawnCar(c, far) {
    for (let tries = 0; tries < 12; tries++) {
      const z = position + (far ? 30000 : 22000) + Math.random() * 30000;
      const off = laneOffset();
      if (freeSpot(z, 1400)) {
        c.z = z;
        c.offset = off;
        c.speed = (0.32 + Math.random() * 0.3) * MAX_SPEED;
        c.color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
        c.truck = Math.random() < 0.18;
        c.passed = false;
        return;
      }
    }
    c.z = position + 50000;
  }

  function spawnNitro() {
    for (let tries = 0; tries < 12; tries++) {
      const z = position + 25000 + Math.random() * 30000;
      if (freeSpot(z, 1200)) {
        nitros.push({ z, offset: laneOffset(), taken: false });
        return;
      }
    }
  }

  function reset() {
    segments = [];
    cars = [];
    nitros = [];
    popups = [];
    pieceCount = 0;
    position = 0;
    speed = 0;
    playerX = 0;
    steer = 0;
    score = 0;
    combo = 0;
    comboTimer = 0;
    nitro = 30;
    boosting = false;
    braking = false;
    shake = 0;
    startTime = performance.now();
    generateAhead(DRAW_DIST + 100);
    for (let i = 0; i < 26; i++) {
      const c = { z: 0, offset: 0, speed: 0, color: "#fff", truck: false, passed: false };
      respawnCar(c, false);
      c.z = 9000 + i * 1600 + Math.random() * 900;
      cars.push(c);
    }
    for (let i = 0; i < 4; i++) spawnNitro();
  }

  function project(p, camX, camY, camZ) {
    const cz = p.z - camZ;
    const scale = CAM_DEPTH / cz;
    p.scale = scale;
    p.sx = W / 2 + scale * (p.wx - camX) * W / 2;
    p.sy = H / 2 - scale * (p.wy - camY) * W / 2;
    p.sw = scale * ROAD_W * W / 2;
  }

  function dayPhase() {
    return ((performance.now() - startTime) / 60000) % 1;
  }

  function palette(ph) {
    const keys = [
      { sky1: [40, 90, 190], sky2: [160, 205, 240], grass: [70, 150, 70], fog: [170, 205, 235], dark: 0, sun: 1 },
      { sky1: [35, 40, 110], sky2: [240, 130, 70], grass: [55, 95, 60], fog: [230, 140, 90], dark: 0.35, sun: 1 },
      { sky1: [6, 8, 24], sky2: [24, 30, 66], grass: [16, 40, 26], fog: [18, 24, 50], dark: 1, sun: 0 },
      { sky1: [50, 45, 110], sky2: [250, 160, 110], grass: [50, 100, 60], fog: [200, 150, 130], dark: 0.4, sun: 1 }
    ];
    const t = ph * 4;
    const i = Math.floor(t) % 4;
    const j = (i + 1) % 4;
    const f = t - Math.floor(t);
    const mix = (a, b) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
    const rgb = v => `rgb(${v[0] | 0},${v[1] | 0},${v[2] | 0})`;
    const out = {
      sky1: mix(keys[i].sky1, keys[j].sky1),
      sky2: mix(keys[i].sky2, keys[j].sky2),
      grass: mix(keys[i].grass, keys[j].grass),
      fog: mix(keys[i].fog, keys[j].fog),
      dark: lerp(keys[i].dark, keys[j].dark, f),
      sun: lerp(keys[i].sun, keys[j].sun, f)
    };
    out.sky1s = rgb(out.sky1);
    out.sky2s = rgb(out.sky2);
    out.grassS = rgb(out.grass);
    out.grass2S = rgb([out.grass[0] * 0.85, out.grass[1] * 0.85, out.grass[2] * 0.85]);
    out.fogS = rgb(out.fog);
    fogR = out.fog[0]; fogG = out.fog[1]; fogB = out.fog[2];
    return out;
  }

  let pal = null;

  function update(dt) {
    if (state !== "play") return;

    generateAhead(Math.floor((position + DRAW_DIST * SEG_LEN * 2) / SEG_LEN) + 200);

    const speedCap = boosting && nitro > 0 ? NITRO_SPEED : MAX_SPEED;
    if (braking) {
      speed -= BRAKE_DECEL * dt;
    } else {
      speed += ACCEL * dt;
    }
    if (boosting && nitro > 0) {
      nitro -= 14 * dt;
      shake = Math.max(shake, 2.5);
    } else {
      nitro = Math.min(NITRO_MAX, nitro + 0.4 * dt);
    }
    speed = clamp(speed, 0, speedCap);

    const seg = findSegment(position + PLAYER_Z);
    const speedFrac = speed / MAX_SPEED;

    playerX += steer * dt * 2.6 * (0.25 + speedFrac);
    playerX -= seg.curve * speedFrac * dt * 0.3;
    playerX = clamp(playerX, -1.05, 1.05);

    const offRoad = Math.abs(playerX) > 0.86;
    if (offRoad) {
      speed = Math.max(speed - 6500 * dt, MAX_SPEED * 0.25);
      shake = Math.max(shake, 3);
    }

    position += speed * dt;
    score += speed * dt * 0.012;

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      popups[i].life -= dt;
      popups[i].y -= 40 * dt;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }

    for (const c of cars) {
      c.z += c.speed * dt;
      const rel = c.z - (position + PLAYER_Z);
      if (!c.passed && rel < 0) {
        c.passed = true;
        const gap = Math.abs(playerX - c.offset);
        if (gap < 0.5 && speed > MAX_SPEED * 0.5) {
          combo = Math.min(combo + 1, 5);
          comboTimer = 3;
          nearMissCount++;
          const bonus = Math.round(100 * combo * (1.5 - gap));
          score += bonus;
          popups.push({ x: W / 2, y: H * 0.42, text: combo > 1 ? `NEAR MISS x${combo} +${bonus}` : `NEAR MISS +${bonus}`, life: 1.2 });
        } else {
          if (comboTimer > 0 && combo > 0) { combo = 0; }
        }
      }
      if (rel < -4000 || rel > 80000) respawnCar(c, true);
      if (rel < 350 && rel > -250) {
        if (Math.abs(playerX - c.offset) < (c.truck ? 0.36 : 0.27)) {
          crash();
          return;
        }
      }
    }

    for (let i = nitros.length - 1; i >= 0; i--) {
      const n = nitros[i];
      const rel = n.z - (position + PLAYER_Z);
      if (rel < 400 && rel > -250 && Math.abs(playerX - n.offset) < 0.33) {
        nitros.splice(i, 1);
        nitro = NITRO_MAX;
        popups.push({ x: W / 2, y: H * 0.42, text: "NITRO FULL! HOLD NITRO", life: 1.5 });
        continue;
      }
      if (rel < -2000) nitros.splice(i, 1);
    }
    if (nitros.length < 4 && Math.random() < dt * 0.5) spawnNitro();

    shake = Math.max(0, shake - dt * 8);

    speedEl.textContent = Math.round(speed / MAX_SPEED * 210);
    scoreEl.textContent = Math.floor(score);
    nitroFill.style.width = Math.max(0, nitro / NITRO_MAX * 100) + "%";
  }

  function crash() {
    state = "over";
    shake = 14;
    playCrash();
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(250);
    if (score > best) {
      best = Math.floor(score);
      try { localStorage.setItem("nitro-rider-best", String(best)); } catch (e) {}
      bestEl.textContent = best;
      bestMenuEl.textContent = best;
    }
    const kmh = Math.round(speed / MAX_SPEED * 210);
    overlayText.textContent = `Crashed at ${kmh} km/h! Score: ${Math.floor(score)} · Near misses: ${nearMissCount}`;
    overlay.classList.add("visible");
  }

  let nearMissCount = 0;

  function renderSky(ph) {
    const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
    g.addColorStop(0, pal.sky1s);
    g.addColorStop(1, pal.sky2s);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.62);

    if (pal.dark > 0.55) {
      ctx.fillStyle = `rgba(255,255,255,${(pal.dark - 0.55) * 1.4})`;
      for (let i = 0; i < 40; i++) {
        const sx = ((Math.sin(i * 78.233) * 43758.5453) % 1) * W;
        const sy = ((Math.sin(i * 93.989) * 43758.5453) % 1) * H * 0.4;
        ctx.fillRect(Math.abs(sx), Math.abs(sy), 2, 2);
      }
    }

    const sunT = (ph + 0.25) % 1;
    const sunX = W * 0.5 + Math.sin(sunT * Math.PI * 2) * W * 0.4;
    const sunY = H * 0.5 - Math.abs(Math.sin(sunT * Math.PI)) * H * 0.36;
    const isMoon = pal.dark > 0.5;
    ctx.fillStyle = isMoon ? "rgba(230,235,255,0.95)" : "rgba(255,215,120,0.95)";
    ctx.beginPath();
    ctx.arc(sunX, sunY, isMoon ? 26 : 44, 0, Math.PI * 2);
    ctx.fill();
    if (!isMoon) {
      ctx.fillStyle = "rgba(255,200,100,0.2)";
      ctx.beginPath();
      ctx.arc(sunX, sunY, 70, 0, Math.PI * 2);
      ctx.fill();
    }

    const hy = H * 0.5;
    ctx.fillStyle = pal.dark > 0.5 ? "rgba(10,14,30,0.9)" : "rgba(45,70,80,0.85)";
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      ctx.moveTo(0, hy + 10 + layer * 14);
      const off = (position * 0.00002 * (layer + 1) * 40) % (W + 200);
      for (let x = -100; x <= W + 100; x += 60) {
        const n = Math.abs((Math.sin((x + off) * 0.008 + layer * 3) * 43758.5) % 1);
        ctx.lineTo(x, hy - 30 - n * (70 - layer * 30) - layer * 10);
      }
      ctx.lineTo(W, hy + 10 + layer * 14);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawCar(x, y, w, h, color, dark, truck, headlights) {
    const bodyH = h * (truck ? 0.62 : 0.52);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y - bodyH, w, bodyH);
    if (!truck) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.42, y - bodyH);
      ctx.lineTo(x - w * 0.3, y - bodyH - h * 0.42);
      ctx.lineTo(x + w * 0.3, y - bodyH - h * 0.42);
      ctx.lineTo(x + w * 0.42, y - bodyH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(20,26,40,${0.9 - dark * 0.5})`;
      ctx.fillRect(x - w * 0.26, y - bodyH - h * 0.38, w * 0.52, h * 0.3);
    } else {
      ctx.fillStyle = `rgba(20,26,40,0.85)`;
      ctx.fillRect(x - w * 0.36, y - h * 0.92, w * 0.72, h * 0.3);
      ctx.fillStyle = color;
      ctx.fillRect(x - w / 2, y - h * 0.62, w, h * 0.3);
    }
    ctx.fillStyle = "rgba(0,0,0,0.85)";
    ctx.fillRect(x - w * 0.52, y - h * 0.22, w * 0.18, h * 0.22);
    ctx.fillRect(x + w * 0.34, y - h * 0.22, w * 0.18, h * 0.22);
    ctx.fillStyle = dark > 0.4 ? "rgba(255,120,80,0.95)" : "rgba(220,60,50,0.9)";
    const tlw = w * 0.16, tlh = h * 0.09;
    ctx.fillRect(x - w * 0.48, y - bodyH * 0.8, tlw, tlh);
    ctx.fillRect(x + w * 0.32, y - bodyH * 0.8, tlw, tlh);
    if (headlights) {
      ctx.fillStyle = "rgba(255,240,180,0.28)";
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y);
      ctx.lineTo(x + w * 0.5, y);
      ctx.lineTo(x + w * 1.6, y + h * 1.4);
      ctx.lineTo(x - w * 1.6, y + h * 1.4);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawPlayerBike(dt) {
    const cx = W / 2;
    const baseY = H * 0.97;
    const s = H / 480;
    const lean = steer * clamp(speed / MAX_SPEED, 0, 1) * 0.35;

    ctx.save();
    ctx.translate(cx, baseY);
    ctx.rotate(lean);
    ctx.translate(0, -Math.abs(lean) * 40 * s);

    ctx.fillStyle = "#0c0d12";
    ctx.beginPath();
    ctx.ellipse(0, -26 * s, 34 * s, 30 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#1a1c24";
    ctx.beginPath();
    ctx.ellipse(0, -30 * s, 24 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#b3202e";
    rrect(-20 * s, -74 * s, 40 * s, 34 * s, 8 * s);
    ctx.fill();

    ctx.fillStyle = braking ? "#ff4a3a" : "#8a121e";
    rrect(-11 * s, -66 * s, 22 * s, 10 * s, 4 * s);
    ctx.fill();

    ctx.fillStyle = "#16181f";
    rrect(-16 * s, -128 * s, 32 * s, 58 * s, 12 * s);
    ctx.fill();

    ctx.fillStyle = "#23262f";
    rrect(-13 * s, -166 * s, 26 * s, 42 * s, 10 * s);
    ctx.fill();

    ctx.fillStyle = "#e8e9ee";
    ctx.beginPath();
    ctx.arc(0, -176 * s, 15 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#c22030";
    ctx.fillRect(-15 * s, -179 * s, 30 * s, 5 * s);

    ctx.strokeStyle = "#2a2d36";
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.moveTo(-14 * s, -150 * s);
    ctx.quadraticCurveTo(-46 * s, -168 * s, -58 * s, -158 * s);
    ctx.moveTo(14 * s, -150 * s);
    ctx.quadraticCurveTo(46 * s, -168 * s, 58 * s, -158 * s);
    ctx.stroke();

    ctx.strokeStyle = "#3a3e48";
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.moveTo(-58 * s, -158 * s);
    ctx.lineTo(-54 * s, -176 * s);
    ctx.moveTo(58 * s, -158 * s);
    ctx.lineTo(54 * s, -176 * s);
    ctx.stroke();

    if (pal.dark > 0.35 || braking) {
      const beam = ctx.createLinearGradient(0, -60 * s, 0, -220 * s);
      beam.addColorStop(0, "rgba(255,235,170,0.25)");
      beam.addColorStop(1, "rgba(255,235,170,0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-30 * s, -60 * s);
      ctx.lineTo(30 * s, -60 * s);
      ctx.lineTo(90 * s, -230 * s);
      ctx.lineTo(-90 * s, -230 * s);
      ctx.closePath();
      ctx.fill();
    }

    if (boosting && nitro > 0) {
      for (const ex of [-14, 14]) {
        const fl = 30 + Math.random() * 40;
        const grad = ctx.createLinearGradient(ex * s, -50 * s, ex * s, -50 * s + fl * s);
        grad.addColorStop(0, "rgba(120,200,255,0.95)");
        grad.addColorStop(0.5, "rgba(90,120,255,0.6)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo((ex - 7) * s, -48 * s);
        ctx.lineTo((ex + 7) * s, -48 * s);
        ctx.lineTo(ex * s, (-48 + fl) * s);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function render(dt) {
    pal = palette(dayPhase());
    const ph = dayPhase();

    ctx.save();
    if (shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    renderSky(ph);

    const baseIdx = Math.floor(position / SEG_LEN);
    const basePct = (position % SEG_LEN) / SEG_LEN;
    const camY = CAM_H + lerp(findSegment(position + PLAYER_Z).p1y, findSegment(position + PLAYER_Z).p2y, basePct);

    let maxY = H;
    let x = 0;
    let dx = -(segments[baseIdx].curve * basePct);

    const carsBySeg = new Map();
    for (const c of cars) {
      const idx = Math.floor(c.z / SEG_LEN);
      if (idx >= baseIdx && idx < baseIdx + DRAW_DIST) {
        if (!carsBySeg.has(idx)) carsBySeg.set(idx, []);
        carsBySeg.get(idx).push(c);
      }
    }
    const nitrosBySeg = new Map();
    for (const n of nitros) {
      const idx = Math.floor(n.z / SEG_LEN);
      if (idx >= baseIdx && idx < baseIdx + DRAW_DIST) {
        if (!nitrosBySeg.has(idx)) nitrosBySeg.set(idx, []);
        nitrosBySeg.get(idx).push(n);
      }
    }

    for (let n = 0; n < DRAW_DIST; n++) {
      const seg = segments[baseIdx + n];
      if (!seg) break;
      seg.clip = maxY;

      const camX = playerX * ROAD_W - x;
      const p1 = { z: seg.index * SEG_LEN, wx: 0, wy: seg.p1y };
      const p2 = { z: (seg.index + 1) * SEG_LEN, wx: 0, wy: seg.p2y };
      project(p1, camX, camY, position);
      project(p2, camX, camY, position);

      x += dx;
      dx += seg.curve;

      const fog = Math.pow(1 - Math.exp(-Math.pow(n / DRAW_DIST * 3.5, 2)), 1);

      if (p1.z - position < CAM_DEPTH * 40 || p2.sy >= maxY) {
        continue;
      }

      const alt = Math.floor(seg.index / 3) % 2;
      const grassW = W * 2;

      ctx.fillStyle = alt ? pal.grassS : pal.grass2S;
      ctx.fillRect(0, p2.sy, W, p1.sy - p2.sy + 1);

      const r1 = p1.sw / 6, r2 = p2.sw / 6;
      ctx.fillStyle = alt ? "#b03434" : "#d8d8d8";
      ctx.beginPath();
      ctx.moveTo(p1.sx - p1.sw - r1, p1.sy);
      ctx.lineTo(p1.sx - p1.sw, p1.sy);
      ctx.lineTo(p2.sx - p2.sw, p2.sy);
      ctx.lineTo(p2.sx - p2.sw - r2, p2.sy);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(p1.sx + p1.sw + r1, p1.sy);
      ctx.lineTo(p1.sx + p1.sw, p1.sy);
      ctx.lineTo(p2.sx + p2.sw, p2.sy);
      ctx.lineTo(p2.sx + p2.sw + r2, p2.sy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = alt ? "#2e3038" : "#33363f";
      ctx.beginPath();
      ctx.moveTo(p1.sx - p1.sw, p1.sy);
      ctx.lineTo(p1.sx + p1.sw, p1.sy);
      ctx.lineTo(p2.sx + p2.sw, p2.sy);
      ctx.lineTo(p2.sx - p2.sw, p2.sy);
      ctx.closePath();
      ctx.fill();

      const l1 = p1.sw / 24, l2 = p2.sw / 24;
      ctx.fillStyle = alt ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.1)";
      for (const lane of [-1 / 3, 1 / 3]) {
        ctx.beginPath();
        ctx.moveTo(p1.sx + lane * p1.sw - l1, p1.sy);
        ctx.lineTo(p1.sx + lane * p1.sw + l1, p1.sy);
        ctx.lineTo(p2.sx + lane * p2.sw + l2, p2.sy);
        ctx.lineTo(p2.sx + lane * p2.sw - l2, p2.sy);
        ctx.closePath();
        ctx.fill();
      }

      if (Math.abs(fog) > 0.01) {
        ctx.fillStyle = `rgba(${fogR | 0},${fogG | 0},${fogB | 0},${clamp(fog, 0, 1)})`;
        ctx.fillRect(0, p2.sy, W, p1.sy - p2.sy + 1);
      }

      maxY = p2.sy;
    }

    const dark = pal.dark;

    for (let n = DRAW_DIST - 1; n >= 0; n--) {
      const idx = baseIdx + n;
      const seg = segments[idx];
      if (!seg) continue;
      const pct = 0;
      const gy = idx * SEG_LEN;
      const p1 = { z: gy, wx: 0, wy: seg.p1y };
      project(p1, playerX * ROAD_W, camY, position);
      if (p1.z - position < CAM_DEPTH * 40) continue;
      const scale = p1.scale;
      if (!scale || scale <= 0) continue;

      const seed = Math.abs(seg.spriteSeed);
      if (idx % 9 === 0) {
        const px = p1.sx - p1.sw * 1.25;
        const pw = scale * W * 22;
        if (pw > 1 && p1.sy < seg.clip + 4) {
          ctx.fillStyle = "#8a8f99";
          ctx.fillRect(px - pw / 2, p1.sy - pw * 7, pw, pw * 7);
          ctx.fillStyle = dark > 0.4 ? "rgba(255,230,150,0.9)" : "#b8bdc7";
          ctx.fillRect(px - pw * 1.6, p1.sy - pw * 7.4, pw * 3.2, pw * 0.8);
        }
      }
      if (seed > 0.45) {
        const side = seed > 0.72 ? 1 : -1;
        const tx = p1.sx + side * p1.sw * (1.6 + (seed - 0.45) * 2);
        const tw = scale * W * (26 + seed * 30);
        if (tw > 2 && p1.sy < seg.clip + 4) {
          const th = tw * 2.4;
          ctx.fillStyle = "#4a3524";
          ctx.fillRect(tx - tw * 0.12, p1.sy - th * 0.3, tw * 0.24, th * 0.3);
          const leaf = dark > 0.5 ? `rgba(${18 + 10 * (1 - dark)},${52 + 20 * (1 - dark)},${26 + 10 * (1 - dark)},1)` : "#2d6b34";
          ctx.fillStyle = leaf;
          ctx.beginPath();
          ctx.moveTo(tx, p1.sy - th);
          ctx.lineTo(tx - tw * 0.55, p1.sy - th * 0.34);
          ctx.lineTo(tx + tw * 0.55, p1.sy - th * 0.34);
          ctx.closePath();
          ctx.fill();
        }
      }

      const carList = carsBySeg.get(idx);
      if (carList) {
        for (const c of carList) {
          const cw = scale * W * (c.truck ? 150 : 108) * 0.5;
          const cx = p1.sx + c.offset * p1.sw;
          if (cw > 1.5 && cx > -cw * 2 && cx < W + cw * 2) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, W, Math.max(seg.clip, 0));
            ctx.clip();
            drawCar(cx, p1.sy, cw, cw * 1.5, c.color, dark, c.truck, dark > 0.45);
            ctx.restore();
          }
        }
      }

      const nList = nitrosBySeg.get(idx);
      if (nList) {
        for (const nit of nList) {
          const nw = scale * W * 55;
          const nx = p1.sx + nit.offset * p1.sw;
          if (nw > 1.5 && p1.sy < seg.clip + 4) {
            const nh = nw * 1.7;
            const glow = 0.6 + Math.sin(performance.now() / 120) * 0.3;
            ctx.fillStyle = `rgba(80,200,255,${0.25 * glow})`;
            ctx.beginPath();
            ctx.arc(nx, p1.sy - nh / 2, nw * 1.1, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#38b6ff";
            rrect(nx - nw * 0.3, p1.sy - nh, nw * 0.6, nh, nw * 0.18);
            ctx.fill();
            ctx.fillStyle = "#dff4ff";
            ctx.fillRect(nx - nw * 0.3, p1.sy - nh * 0.72, nw * 0.6, nh * 0.14);
            ctx.fillStyle = "#1a2c38";
            ctx.fillRect(nx - nw * 0.14, p1.sy - nh * 1.12, nw * 0.28, nh * 0.14);
          }
        }
      }
    }

    if (dark > 0.2) {
      ctx.fillStyle = `rgba(4,6,18,${(dark - 0.2) * 0.4})`;
      ctx.fillRect(0, 0, W, H);
    }

    drawPlayerBike(dt);

    for (const p of popups) {
      ctx.font = `bold ${Math.round(H * 0.032)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = `rgba(255,176,58,${clamp(p.life, 0, 1)})`;
      ctx.strokeStyle = `rgba(20,20,30,${clamp(p.life, 0, 1)})`;
      ctx.lineWidth = 4;
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillText(p.text, p.x, p.y);
    }

    ctx.restore();
  }

  function loop(now) {
    if (state !== "play") return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    update(dt);
    if (state !== "play") { render(dt); return; }
    render(dt);
    requestAnimationFrame(loop);
  }

  function startGame() {
    reset();
    state = "play";
    overlay.classList.remove("visible");
    initAudio();
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  btnStart.addEventListener("click", startGame);

  btnBrake.addEventListener("pointerdown", e => { e.preventDefault(); braking = true; });
  btnBrake.addEventListener("pointerup", e => { e.preventDefault(); braking = false; });
  btnBrake.addEventListener("pointercancel", () => { braking = false; });
  btnBrake.addEventListener("pointerleave", () => { braking = false; });

  let dragId = null;
  let dragStartX = 0;
  let dragBase = 0;

  canvas.addEventListener("pointerdown", e => {
    if (state !== "play") return;
    dragId = e.pointerId;
    dragStartX = e.clientX;
    dragBase = playerX;
  });
  canvas.addEventListener("pointermove", e => {
    if (state !== "play" || e.pointerId !== dragId) return;
    const target = dragBase + (e.clientX - dragStartX) / (W * 0.45);
    steer = clamp((target - playerX) * 3, -1, 1);
  });
  const endDrag = e => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    steer = 0;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  window.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "a") steer = -1;
    if (e.key === "ArrowRight" || e.key === "d") steer = 1;
    if (e.key === "ArrowDown" || e.key === "s") braking = true;
    if (e.key === "Shift") boosting = true;
    if (e.key === " " && state !== "play") startGame();
  });
  window.addEventListener("keyup", e => {
    if ((e.key === "ArrowLeft" || e.key === "a") && steer < 0) steer = 0;
    if ((e.key === "ArrowRight" || e.key === "d") && steer > 0) steer = 0;
    if (e.key === "ArrowDown" || e.key === "s") braking = false;
    if (e.key === "Shift") boosting = false;
  });

  let audioCtx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;

  function initAudio() {
    if (audioCtx) { if (audioCtx.state === "suspended") audioCtx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      engineOsc = audioCtx.createOscillator();
      engineOsc.type = "sawtooth";
      engineFilter = audioCtx.createBiquadFilter();
      engineFilter.type = "lowpass";
      engineFilter.frequency.value = 320;
      engineGain = audioCtx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter).connect(engineGain).connect(audioCtx.destination);
      engineOsc.start();
    } catch (err) {
      audioCtx = null;
    }
  }

  function playCrash() {
    if (!audioCtx) return;
    try {
      const dur = 0.45;
      const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
      }
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const g = audioCtx.createGain();
      g.gain.value = 0.35;
      src.connect(g).connect(audioCtx.destination);
      src.start();
      engineGain.gain.value = 0;
    } catch (err) {}
  }

  setInterval(() => {
    if (state !== "play" || !audioCtx || !engineGain) return;
    const f = speed / MAX_SPEED;
    engineOsc.frequency.value = 46 + f * 95 + (boosting && nitro > 0 ? 26 : 0);
    engineGain.gain.value = 0.035 + f * 0.03;
  }, 90);

  reset();
  pal = palette(dayPhase());
  render(0);
})();
