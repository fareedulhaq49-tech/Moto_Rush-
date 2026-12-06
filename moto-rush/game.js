(() => {
  "use strict";

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const coinsEl = document.getElementById("coins");
  const fuelFill = document.getElementById("fuel-fill");
  const overlay = document.getElementById("overlay");
  const overlayText = document.getElementById("overlay-text");
  const bestEl = document.getElementById("best");
  const btnStart = document.getElementById("btn-start");
  const btnGas = document.getElementById("btn-gas");
  const btnBrake = document.getElementById("btn-brake");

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

  const GROUND_STEP = 14;
  const GROUND_AMPL = 70;
  const GROUND_BASE = 0.55;

  let terrain = [];
  let terrainSeed = 0;
  let terrainBase = 0;

  function hash(n) {
    const s = Math.sin(n * 127.1 + terrainSeed * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function noise(x) {
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    return hash(i) * (1 - u) + hash(i + 1) * u;
  }

  function groundYAt(worldX) {
    const t = worldX / GROUND_STEP;
    const big = noise(t * 0.08) * GROUND_AMPL * 2 - GROUND_AMPL;
    const small = (noise(t * 1.3 + 40) - 0.5) * 12;
    const ramp = Math.min(worldX / 400, 1);
    return H * GROUND_BASE + big * ramp + small;
  }

  function ensureTerrain() {
    const need = Math.ceil((bike.x + W) / GROUND_STEP) + 10;
    while (terrainBase + terrain.length < need) {
      const idx = terrainBase + terrain.length;
      terrain.push(groundYAt(idx * GROUND_STEP));
    }
  }

  const GRAVITY = 2100;
  const ACCEL = 950;
  const BRAKE_DECEL = 1200;
  const MAX_SPEED = 700;
  const FUEL_MAX = 100;
  const FUEL_BURN = 3.2;
  const FLIP_SPIN = 6.5;

  let bike, coins, particles, clouds;
  let state = "menu";
  let distance, coinCount, fuel, best, lastTime;

  best = parseInt(localStorage.getItem("moto-rush-best") || "0", 10);
  bestEl.textContent = best;

  function makeWheel(x, y) {
    return { x, y, vx: 0, vy: 0, r: 16, onGround: false };
  }

  function reset() {
    terrainSeed = Math.random() * 10000;
    terrain = [];
    terrainBase = Math.floor((150 - W) / GROUND_STEP) - 5;
    bike = {
      x: 150,
      y: 0,
      angle: 0,
      spin: 0,
      airborne: false,
      wheels: [],
      fuel: FUEL_MAX,
      dead: false
    };
    bike.y = groundYAt(bike.x) - 16;
    bike.wheels = [
      makeWheel(bike.x - 30, 0),
      makeWheel(bike.x + 30, 0)
    ];
    placeWheels();
    ensureTerrain();
    coins = [];
    particles = [];
    clouds = [];
    for (let i = 0; i < 6; i++) {
      clouds.push({ x: Math.random() * W * 1.5, y: 40 + Math.random() * 120, s: 0.5 + Math.random() * 0.8 });
    }
    distance = 0;
    coinCount = 0;
    fuel = FUEL_MAX;
    nextCoinX = 600;
  }

  let nextCoinX = 600;

  function spawnCoins() {
    while (nextCoinX < bike.x + W + 200) {
      const n = 3 + Math.floor(Math.random() * 4);
      const gap = 46;
      const startX = nextCoinX;
      for (let i = 0; i < n; i++) {
        coins.push({ x: startX + i * gap, y: groundYAt(startX + i * gap) - 60 - Math.sin(i / n * Math.PI) * 40, taken: false });
      }
      nextCoinX = startX + n * gap + 400 + Math.random() * 600;
    }
  }

  function placeWheels() {
    const rear = bike.wheels[0];
    const front = bike.wheels[1];
    const c = Math.cos(bike.angle), s = Math.sin(bike.angle);
    rear.x = bike.x - 30 * c;
    rear.y = bike.y - 30 * s;
    front.x = bike.x + 30 * c;
    front.y = bike.y + 30 * s;
  }

  const input = { gas: false, brake: false };

  function bindHold(el, key) {
    const on = e => { e.preventDefault(); input[key] = true; };
    const off = e => { e.preventDefault(); input[key] = false; };
    el.addEventListener("pointerdown", on);
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("pointerleave", off);
  }
  bindHold(btnGas, "gas");
  bindHold(btnBrake, "brake");

  window.addEventListener("keydown", e => {
    if (e.key === "ArrowRight" || e.key === "d") input.gas = true;
    if (e.key === "ArrowLeft" || e.key === "a") input.brake = true;
    if (e.key === " " && state !== "play") startGame();
  });
  window.addEventListener("keyup", e => {
    if (e.key === "ArrowRight" || e.key === "d") input.gas = false;
    if (e.key === "ArrowLeft" || e.key === "a") input.brake = false;
  });

  btnStart.addEventListener("click", startGame);

  function startGame() {
    reset();
    state = "play";
    overlay.classList.remove("visible");
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function endGame() {
    state = "over";
    bike.dead = true;
    if (distance > best) {
      best = Math.floor(distance);
      localStorage.setItem("moto-rush-best", String(best));
      bestEl.textContent = best;
    }
    overlayText.textContent = `You rode ${Math.floor(distance)} m and grabbed ${coinCount} coins.`;
    overlay.classList.add("visible");
  }

  function speed() {
    return bike.wheels[0].vx;
  }

  function update(dt) {
    if (state !== "play") return;

    ensureTerrain();
    spawnCoins();

    const rear = bike.wheels[0];
    const front = bike.wheels[1];

    const wasAir = bike.airborne;

    if (input.gas && fuel > 0) {
      rear.vx += ACCEL * dt;
      fuel -= FUEL_BURN * dt;
      if (Math.random() < 0.5) spawnExhaust();
    }
    if (input.brake && !wasAir) {
      rear.vx -= BRAKE_DECEL * dt;
    }
    if (fuel <= 0) {
      rear.vx -= 300 * dt;
    }
    rear.vx = Math.max(-150, Math.min(MAX_SPEED, rear.vx));

    if (wasAir) {
      if (input.brake) bike.spin -= FLIP_SPIN * dt;
      if (input.gas) bike.spin += FLIP_SPIN * dt;
      rear.vy += GRAVITY * dt;
      front.vy += GRAVITY * dt;
    }

    bike.x += rear.vx * dt;
    bike.y += rear.vy * dt;
    bike.angle += bike.spin * dt;

    placeWheels();

    for (const w of bike.wheels) {
      const gy = groundYAt(w.x);
      if (w.y > gy - w.r) {
        w.y = gy - w.r;
        if (w.vy > 0) {
          w.vy *= -0.12;
          if (w.vy < -60) spawnDust(w.x, gy);
        }
        if (Math.abs(w.vy) < 20) w.vy = 0;
        w.onGround = true;
      } else {
        w.onGround = false;
      }
    }

    const bothGround = rear.onGround && front.onGround;
    if (bothGround) {
      const gyR = groundYAt(rear.x) - rear.r;
      const gyF = groundYAt(front.x) - front.r;
      const targetAngle = Math.atan2(gyF - gyR, 60);
      bike.y = (gyR + gyF) / 2;
      const diff = targetAngle - bike.angle;
      bike.angle += diff * Math.min(1, dt * 12);
      bike.spin *= Math.max(0, 1 - dt * 8);
      const slopeVy = rear.vx * (gyF - gyR) / 60;
      rear.vy = front.vy = Math.max(-350, Math.min(500, slopeVy));
    } else {
      rear.vy = front.vy = Math.max(rear.vy, front.vy);
      if (rear.onGround || front.onGround) {
        const gyR = groundYAt(rear.x) - rear.r;
        const gyF = groundYAt(front.x) - front.r;
        const spanSlope = Math.atan2(gyF - gyR, 60);
        let d = spanSlope - bike.angle;
        d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        bike.angle += d * Math.min(1, dt * 10);
        bike.spin *= Math.max(0, 1 - dt * 4);
      }
    }

    const justLanded = bothGround && wasAir;
    bike.airborne = !bothGround;

    if (justLanded) {
      const gyR = groundYAt(rear.x) - rear.r;
      const gyF = groundYAt(front.x) - front.r;
      const slopeAngle = Math.atan2(gyF - gyR, 60);
      let diff = bike.angle - slopeAngle;
      diff = ((diff + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      if (Math.abs(diff) > 1.25) {
        spawnDust(bike.x, bike.y + 16);
        endGame();
        return;
      }
    }

    for (const c of coins) {
      if (!c.taken && Math.abs(c.x - bike.x) < 40 && Math.abs(c.y - bike.y) < 55) {
        c.taken = true;
        coinCount++;
        spawnSparkle(c.x, c.y);
      }
    }

    distance = Math.max(distance, bike.x / 10);

    fuelFill.style.width = Math.max(0, fuel / FUEL_MAX * 100) + "%";
    scoreEl.textContent = Math.floor(distance);
    coinsEl.textContent = coinCount;

    if (fuel <= 0 && Math.abs(rear.vx) < 15) endGame();

    updateParticles(dt);

    for (const cl of clouds) {
      cl.x -= speed() * dt * 0.06 * cl.s;
      if (cl.x < -150) cl.x = W + 100 + Math.random() * 200;
    }
  }

  function spawnExhaust() {
    particles.push({
      x: bike.x - 34 * Math.cos(bike.angle),
      y: bike.y + 10,
      vx: -speed() * 0.3 - 40,
      vy: -20 - Math.random() * 30,
      life: 0.5,
      max: 0.5,
      r: 4 + Math.random() * 4,
      color: "120,120,130"
    });
  }

  function spawnDust(x, y) {
    for (let i = 0; i < 6; i++) {
      particles.push({
        x, y,
        vx: -40 - Math.random() * 80,
        vy: -60 - Math.random() * 90,
        life: 0.6,
        max: 0.6,
        r: 3 + Math.random() * 5,
        color: "180,160,130"
      });
    }
  }

  function spawnSparkle(x, y) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      particles.push({
        x, y,
        vx: Math.cos(a) * 120,
        vy: Math.sin(a) * 120,
        life: 0.4,
        max: 0.4,
        r: 2 + Math.random() * 3,
        color: "255,210,74"
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 300 * dt;
    }
  }

  function draw() {
    const camX = bike.x - W * 0.3;
    const camY = Math.min(bike.y - H * 0.45, H * 0.1);

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#2b2d5e");
    sky.addColorStop(0.6, "#6a4c93");
    sky.addColorStop(1, "#e08e45");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(255,255,255,0.12)";
    for (const cl of clouds) {
      ctx.beginPath();
      ctx.ellipse(cl.x, cl.y, 60 * cl.s, 18 * cl.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cl.x + 40 * cl.s, cl.y + 6, 45 * cl.s, 14 * cl.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const sunX = W * 0.75, sunY = H * 0.2;
    ctx.fillStyle = "rgba(255,210,74,0.9)";
    ctx.beginPath();
    ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(30,25,60,0.55)";
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let sx = 0; sx <= W; sx += 30) {
      const wx = camX * 0.4 + sx;
      ctx.lineTo(sx, groundYAt(wx) - 130 + Math.sin(wx * 0.004) * 40);
    }
    ctx.lineTo(W, H);
    ctx.fill();

    drawTerrain(camX, camY);
    drawCoins(camX);
    drawParticles();
    if (state === "play" || state === "over") drawBike();
  }

  function drawTerrain(camX, camY) {
    const terrainStart = Math.max(terrainBase, Math.floor(camX / GROUND_STEP));
    const end = Math.min(terrainBase + terrain.length, terrainStart + Math.ceil(W / GROUND_STEP) + 2);

    ctx.beginPath();
    ctx.moveTo(terrainStart * GROUND_STEP, H + camY + 20);
    for (let i = terrainStart; i < end; i++) {
      ctx.lineTo(i * GROUND_STEP, terrain[i - terrainBase]);
    }
    ctx.lineTo(end * GROUND_STEP, H + camY + 20);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, H * 0.3, 0, H);
    grad.addColorStop(0, "#8a5a44");
    grad.addColorStop(1, "#4a3140");
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = "#6ee86e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = terrainStart; i < end; i++) {
      const x = i * GROUND_STEP;
      if (i === terrainStart) ctx.moveTo(x, terrain[i - terrainBase]);
      else ctx.lineTo(x, terrain[i - terrainBase]);
    }
    ctx.stroke();
  }

  function drawCoins(camX) {
    for (const c of coins) {
      if (c.taken || c.x < camX - 50 || c.x > camX + W + 50) continue;
      const bob = Math.sin(performance.now() / 300 + c.x) * 4;
      ctx.fillStyle = "#ffd24a";
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#b3891e";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.fillStyle = `rgba(${p.color},${p.life / p.max * 0.8})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBike() {
    for (const w of bike.wheels) {
      ctx.fillStyle = "#1a1a1a";
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#555";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(bike.x / w.r);
      ctx.strokeStyle = "#888";
      ctx.beginPath();
      ctx.moveTo(-w.r + 4, 0);
      ctx.lineTo(w.r - 4, 0);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(bike.x, bike.y);
    ctx.rotate(bike.angle);

    ctx.strokeStyle = "#c0c8d8";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.lineTo(-8, -18);
    ctx.lineTo(22, -18);
    ctx.lineTo(30, 0);
    ctx.stroke();

    ctx.strokeStyle = "#e0455a";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-8, -18);
    ctx.lineTo(10, -30);
    ctx.lineTo(24, -26);
    ctx.stroke();

    ctx.fillStyle = "#e0455a";
    ctx.fillRect(-20, -30, 18, 12);

    ctx.fillStyle = "#222";
    ctx.fillRect(16, -34, 12, 6);

    ctx.strokeStyle = "#aab";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-30, 0);
    ctx.lineTo(-8, -18);
    ctx.moveTo(30, 0);
    ctx.lineTo(22, -18);
    ctx.stroke();

    ctx.fillStyle = "#333";
    ctx.beginPath();
    ctx.arc(-4, -26, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    ctx.arc(-4, -26, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function loop(now) {
    if (state !== "play") return;
    const dt = Math.min((now - lastTime) / 1000, 0.033);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  reset();
  draw();
})();
