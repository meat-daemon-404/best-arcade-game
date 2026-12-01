// Void Harvest — rules and state only. No drawing, no browser APIs.
// The world advances in fixed 1/60 s steps and returns event bit flags so the
// loop can play sounds and announce what happened. All pools are allocated
// once, at creation; nothing allocates during a step.

import { CANNON, COMBO, CORE, DRONE, FIELD, LIVES, PLAYER, POOLS, STEP, WAVE } from './config.js';
import { int, range } from './random.js';

export const EVENT_COLLECT = 1 << 0;
export const EVENT_HIT = 1 << 1;
export const EVENT_KILL = 1 << 2;
export const EVENT_WAVE_CLEAR = 1 << 3;
export const EVENT_OVER = 1 << 4;
export const EVENT_DASH = 1 << 5;
export const EVENT_GOLD = 1 << 6;
export const EVENT_SHOOT = 1 << 7;

const KIND_CHASER = 'chaser';
const KIND_WEAVER = 'weaver';
const KIND_SPLITTER = 'splitter';
const KIND_MINI = 'mini';

/** How close a drone gets to the player on the title screen before it holds off. */
const HARMLESS_HOLD = 100;
/** Title-screen trickle stops once this many drones are out. */
const HARMLESS_MAX_DRONES = 4;

function makeCore() {
  return { active: false, x: 0, y: 0, vx: 0, vy: 0, gold: false, age: 0 };
}

function makeDrone() {
  return { active: false, kind: KIND_CHASER, x: 0, y: 0, hp: 1, phase: 0, speed: 0 };
}

function makeBullet() {
  return { active: false, x: 0, y: 0, vx: 0, vy: 0, travelled: 0 };
}

function makeParticle() {
  return { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, colour: '#ffffff' };
}

export function createWorld(rng) {
  const cores = [];
  const drones = [];
  const bullets = [];
  const particles = [];
  for (let i = 0; i < POOLS.cores; i += 1) cores.push(makeCore());
  for (let i = 0; i < POOLS.drones; i += 1) drones.push(makeDrone());
  for (let i = 0; i < POOLS.bullets; i += 1) bullets.push(makeBullet());
  for (let i = 0; i < POOLS.particles; i += 1) particles.push(makeParticle());

  // The trickle queue: type codes in a fixed array, read head-first.
  const queue = new Array(128).fill(KIND_CHASER);

  const state = {
    player: {
      x: FIELD.width / 2, y: FIELD.height / 2,
      aimAngle: -Math.PI / 2,
      lives: LIVES, invuln: 0,
      dashTime: 0, dashCooldown: 0,
      fireCooldown: 0,
      knockX: 0, knockY: 0, knockTime: 0,
      alive: true,
    },
    cores, drones, bullets, particles,
    wave: 1,
    waveState: 'spawn',
    trickleTimer: 0,
    breatherTimer: 0,
    coreTimer: 0,
    score: 0, credits: 0,
    combo: 1, comboTimer: 0,
    kills: 0, collected: 0,
    time: 0,
  };

  const world = { state, reset, step, killPlayer, setLives, setScore, setWave, spawnDroneAt, spawnCoreAt, clearDrones };

  function freeCore() {
    for (let i = 0; i < cores.length; i += 1) if (!cores[i].active) return cores[i];
    return null;
  }

  function freeDrone() {
    for (let i = 0; i < drones.length; i += 1) if (!drones[i].active) return drones[i];
    return null;
  }

  function freeBullet() {
    for (let i = 0; i < bullets.length; i += 1) if (!bullets[i].active) return bullets[i];
    return null;
  }

  function freeParticle() {
    for (let i = 0; i < particles.length; i += 1) if (!particles[i].active) return particles[i];
    return null;
  }

  function activeDrones() {
    let n = 0;
    for (let i = 0; i < drones.length; i += 1) if (drones[i].active) n += 1;
    return n;
  }

  function activeCores() {
    let n = 0;
    for (let i = 0; i < cores.length; i += 1) if (cores[i].active) n += 1;
    return n;
  }

  function spawnExplosion(x, y, colour, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = freeParticle();
      if (!p) return;
      const angle = range(rng, 0, Math.PI * 2);
      const v = range(rng, speed * 0.3, speed);
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(angle) * v;
      p.vy = Math.sin(angle) * v;
      p.maxLife = range(rng, 0.35, 0.7);
      p.life = p.maxLife;
      p.size = range(rng, 2, 5);
      p.colour = colour;
    }
  }

  /** Wave N's mix, written into the queue and shuffled so kinds arrive mixed. */
  function buildWave(n) {
    const total = WAVE.base + WAVE.perWave * n;
    let splitters = 0;
    let weavers = 0;
    if (n >= WAVE.splitterFrom) splitters = Math.min(1 + Math.floor((n - WAVE.splitterFrom) / 3), Math.floor(total / 4));
    if (n >= WAVE.weaverFrom) weavers = Math.min(2 + Math.floor((n - WAVE.weaverFrom) / 2), total - splitters);
    const chasers = total - splitters - weavers;
    let at = 0;
    for (let i = 0; i < chasers; i += 1) queue[at++] = KIND_CHASER;
    for (let i = 0; i < weavers; i += 1) queue[at++] = KIND_WEAVER;
    for (let i = 0; i < splitters; i += 1) queue[at++] = KIND_SPLITTER;
    // Fisher–Yates over the filled slice.
    for (let i = at - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = queue[i];
      queue[i] = queue[j];
      queue[j] = tmp;
    }
    return at;
  }

  let queueLen = 0;
  let queueHead = 0;

  function startWave(n) {
    state.wave = n;
    state.waveState = 'spawn';
    state.trickleTimer = 0.4;
    queueLen = buildWave(n);
    queueHead = 0;
  }

  function spawnDrone(kind) {
    const d = freeDrone();
    if (!d) return;
    const cfg = DRONE[kind];
    // Pick a random edge and step just inside it.
    const edge = Math.floor(rng() * 4);
    const m = 28;
    if (edge === 0) { d.x = range(rng, m, FIELD.width - m); d.y = m; }
    else if (edge === 1) { d.x = range(rng, m, FIELD.width - m); d.y = FIELD.height - m; }
    else if (edge === 2) { d.x = m; d.y = range(rng, m, FIELD.height - m); }
    else { d.x = FIELD.width - m; d.y = range(rng, m, FIELD.height - m); }
    d.active = true;
    d.kind = kind;
    d.hp = cfg.hp;
    d.phase = range(rng, 0, Math.PI * 2);
    d.speed = cfg.speed + cfg.speedPerWave * (state.wave - 1);
  }

  function spawnCore(gold, x, y) {
    const c = freeCore();
    if (!c) return;
    c.active = true;
    if (x === undefined) {
      if (gold) {
        // Gold cores hug an edge: pick one, then a spot just inside it.
        const edge = Math.floor(rng() * 4);
        const m = CORE.goldEdge;
        if (edge === 0) { c.x = range(rng, 40, FIELD.width - 40); c.y = range(rng, 28, m); }
        else if (edge === 1) { c.x = range(rng, 40, FIELD.width - 40); c.y = range(rng, FIELD.height - m, FIELD.height - 28); }
        else if (edge === 2) { c.x = range(rng, 28, m); c.y = range(rng, 40, FIELD.height - 40); }
        else { c.x = range(rng, FIELD.width - m, FIELD.width - 28); c.y = range(rng, 40, FIELD.height - 40); }
      } else {
        c.x = range(rng, 40, FIELD.width - 40);
        c.y = range(rng, 40, FIELD.height - 40);
      }
    } else {
      c.x = x;
      c.y = y;
    }
    const angle = range(rng, 0, Math.PI * 2);
    c.vx = Math.cos(angle) * CORE.driftSpeed;
    c.vy = Math.sin(angle) * CORE.driftSpeed;
    c.gold = gold;
    c.age = 0;
  }

  function dropCores(x, y, count) {
    for (let i = 0; i < count; i += 1) {
      const c = freeCore();
      if (!c) return;
      c.active = true;
      c.x = x + range(rng, -14, 14);
      c.y = y + range(rng, -14, 14);
      const angle = range(rng, 0, Math.PI * 2);
      c.vx = Math.cos(angle) * CORE.driftSpeed * 2;
      c.vy = Math.sin(angle) * CORE.driftSpeed * 2;
      c.gold = false;
      c.age = 0;
    }
  }

  function killDrone(d, events) {
    const cfg = DRONE[d.kind];
    d.active = false;
    spawnExplosion(d.x, d.y, cfg.colour, 14, 260);
    state.score += cfg.score;
    state.kills += 1;
    events.value |= EVENT_KILL;
    if (d.kind === KIND_SPLITTER) {
      // A splitter breaks into two minis instead of dropping cores.
      for (let i = 0; i < 2; i += 1) {
        const m = freeDrone();
        if (!m) break;
        const mc = DRONE.mini;
        m.active = true;
        m.kind = KIND_MINI;
        m.hp = mc.hp;
        m.phase = range(rng, 0, Math.PI * 2);
        m.speed = mc.speed + mc.speedPerWave * (state.wave - 1);
        m.x = d.x + (i === 0 ? -18 : 18);
        m.y = d.y + (i === 0 ? 12 : -12);
      }
    } else {
      dropCores(d.x, d.y, int(rng, CORE.dropMin, CORE.dropMax));
    }
  }

  function reset() {
    const p = state.player;
    p.x = FIELD.width / 2;
    p.y = FIELD.height / 2;
    p.aimAngle = -Math.PI / 2;
    p.lives = LIVES;
    p.invuln = 0;
    p.dashTime = 0;
    p.dashCooldown = 0;
    p.fireCooldown = 0;
    p.knockX = 0;
    p.knockY = 0;
    p.knockTime = 0;
    p.alive = true;
    for (let i = 0; i < cores.length; i += 1) cores[i].active = false;
    for (let i = 0; i < drones.length; i += 1) drones[i].active = false;
    for (let i = 0; i < bullets.length; i += 1) bullets[i].active = false;
    for (let i = 0; i < particles.length; i += 1) particles[i].active = false;
    state.score = 0;
    state.credits = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.kills = 0;
    state.collected = 0;
    state.time = 0;
    state.coreTimer = 0;
    state.breatherTimer = 0;
    for (let i = 0; i < 6; i += 1) spawnCore(false);
    spawnCore(true);
    startWave(1);
  }

  function killPlayer() {
    const p = state.player;
    if (!p.alive) return EVENT_OVER;
    p.alive = false;
    p.lives = 0;
    spawnExplosion(p.x, p.y, '#4fc3f7', 26, 340);
    spawnExplosion(p.x, p.y, '#ffffff', 12, 200);
    return EVENT_OVER;
  }

  function setLives(n) { state.player.lives = n; }
  function setScore(n) { state.score = n; }
  function setWave(n) { startWave(n); }

  function spawnDroneAt(kind, x, y) {
    const d = freeDrone();
    if (!d) return;
    const cfg = DRONE[kind];
    d.active = true;
    d.kind = kind;
    d.hp = cfg.hp;
    d.phase = range(rng, 0, Math.PI * 2);
    d.speed = cfg.speed + cfg.speedPerWave * (state.wave - 1);
    d.x = x;
    d.y = y;
  }

  function spawnCoreAt(x, y, gold) {
    spawnCore(gold, x, y);
  }

  function clearDrones() {
    for (let i = 0; i < drones.length; i += 1) drones[i].active = false;
  }

  function step(dt, input, harmless) {
    const events = { value: 0 };
    const p = state.player;
    state.time += dt;

    // Combo lapses on its own clock.
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }
    if (p.invuln > 0) p.invuln -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.fireCooldown > 0) p.fireCooldown -= dt;
    if (p.knockTime > 0) p.knockTime -= dt;

    if (p.alive) {
      const mx = input?.mx ?? 0;
      const my = input?.my ?? 0;
      const mag = Math.hypot(mx, my);
      const nx = mag > 0.001 ? mx / mag : 0;
      const ny = mag > 0.001 ? my / mag : 0;

      // Dash: a burst in the move direction (or the aim, when standing still).
      if (input?.dash && p.dashCooldown <= 0 && p.dashTime <= 0) {
        p.dashTime = PLAYER.dashTime;
        p.dashCooldown = PLAYER.dashCooldown;
        events.value |= EVENT_DASH;
      }
      let speed = PLAYER.speed;
      let dx = nx;
      let dy = ny;
      if (p.dashTime > 0) {
        p.dashTime -= dt;
        speed = PLAYER.dashSpeed;
        if (mag <= 0.001) {
          dx = Math.cos(p.aimAngle);
          dy = Math.sin(p.aimAngle);
        }
      }
      p.x += dx * speed * dt;
      p.y += dy * speed * dt;
      if (p.knockTime > 0) {
        const k = p.knockTime / PLAYER.knockback;
        p.x += p.knockX * PLAYER.knockbackSpeed * k * dt;
        p.y += p.knockY * PLAYER.knockbackSpeed * k * dt;
      }
      // Walls: clamp in, no damage.
      if (p.x < PLAYER.radius) p.x = PLAYER.radius;
      if (p.x > FIELD.width - PLAYER.radius) p.x = FIELD.width - PLAYER.radius;
      if (p.y < PLAYER.radius) p.y = PLAYER.radius;
      if (p.y > FIELD.height - PLAYER.radius) p.y = FIELD.height - PLAYER.radius;

      // Aim follows the cursor; firing shoots toward it.
      const ax = input?.aimX ?? p.x;
      const ay = input?.aimY ?? p.y - 1;
      const adx = ax - p.x;
      const ady = ay - p.y;
      if (Math.hypot(adx, ady) > 4) p.aimAngle = Math.atan2(ady, adx);
      if (input?.firing && p.fireCooldown <= 0) {
        const b = freeBullet();
        if (b) {
          b.active = true;
          b.x = p.x + Math.cos(p.aimAngle) * (PLAYER.radius + 6);
          b.y = p.y + Math.sin(p.aimAngle) * (PLAYER.radius + 6);
          b.vx = Math.cos(p.aimAngle) * CANNON.bulletSpeed;
          b.vy = Math.sin(p.aimAngle) * CANNON.bulletSpeed;
          b.travelled = 0;
          p.fireCooldown = 1 / CANNON.fireRate;
          events.value |= EVENT_SHOOT;
        }
      }
    }

    // Cores drift in, drift around, blink out.
    state.coreTimer -= dt;
    if (state.coreTimer <= 0) {
      state.coreTimer = CORE.spawnInterval;
      if (activeCores() < CORE.maxActive) spawnCore(rng() < 0.25);
    }
    for (let i = 0; i < cores.length; i += 1) {
      const c = cores[i];
      if (!c.active) continue;
      c.age += dt;
      if (c.age >= CORE.lifetime) { c.active = false; continue; }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.x < CORE.radius) { c.x = CORE.radius; c.vx = Math.abs(c.vx); }
      if (c.x > FIELD.width - CORE.radius) { c.x = FIELD.width - CORE.radius; c.vx = -Math.abs(c.vx); }
      if (c.y < CORE.radius) { c.y = CORE.radius; c.vy = Math.abs(c.vy); }
      if (c.y > FIELD.height - CORE.radius) { c.y = FIELD.height - CORE.radius; c.vy = -Math.abs(c.vy); }
      // Collect: close enough to the living player.
      if (p.alive) {
        const dx = c.x - p.x;
        const dy = c.y - p.y;
        const reach = PLAYER.radius + CORE.radius + 2;
        if (dx * dx + dy * dy < reach * reach) {
          c.active = false;
          if (state.comboTimer > 0) state.combo = Math.min(state.combo + 1, COMBO.max);
          else state.combo = 1;
          state.comboTimer = COMBO.window;
          state.score += (c.gold ? CORE.goldPoints : CORE.points) * state.combo;
          state.credits += c.gold ? CORE.goldCredits : 1;
          state.collected += 1;
          events.value |= EVENT_COLLECT;
          if (c.gold) events.value |= EVENT_GOLD;
          spawnExplosion(c.x, c.y, c.gold ? '#ffd94d' : '#f2c94c', 6, 120);
        }
      }
    }

    // Drones trickle in from the queue.
    if (state.waveState === 'spawn') {
      if (queueHead < queueLen) {
        state.trickleTimer -= dt;
        if (state.trickleTimer <= 0) {
          state.trickleTimer = WAVE.trickle;
          if (!harmless || activeDrones() < HARMLESS_MAX_DRONES) spawnDrone(queue[queueHead++]);
        }
      } else {
        state.waveState = 'fight';
      }
    }

    // Drones hunt. In harmless mode they hold off at a distance and never hurt.
    for (let i = 0; i < drones.length; i += 1) {
      const d = drones[i];
      if (!d.active) continue;
      const cfg = DRONE[d.kind];
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      let vx = (dx / dist) * d.speed;
      let vy = (dy / dist) * d.speed;
      if (d.kind === KIND_WEAVER) {
        d.phase += dt * cfg.sineFreq;
        const s = Math.sin(d.phase) * cfg.sineAmp;
        vx += (-dy / dist) * s;
        vy += (dx / dist) * s;
        const v = Math.hypot(vx, vy) || 1;
        vx = (vx / v) * d.speed;
        vy = (vy / v) * d.speed;
      }
      if (harmless && dist < HARMLESS_HOLD) {
        // Hold off and circle instead of piling onto the player.
        vx = (-dy / dist) * d.speed * 0.4;
        vy = (dx / dist) * d.speed * 0.4;
      }
      d.x += vx * dt;
      d.y += vy * dt;
      if (d.x < cfg.radius) d.x = cfg.radius;
      if (d.x > FIELD.width - cfg.radius) d.x = FIELD.width - cfg.radius;
      if (d.y < cfg.radius) d.y = cfg.radius;
      if (d.y > FIELD.height - cfg.radius) d.y = FIELD.height - cfg.radius;
      // Touching the player hurts (unless harmless, or just hit).
      if (p.alive && !harmless && p.invuln <= 0) {
        const reach = cfg.radius + PLAYER.radius;
        if (dist < reach) {
          d.active = false;
          spawnExplosion(d.x, d.y, cfg.colour, 12, 240);
          p.lives -= 1;
          state.combo = 1;
          state.comboTimer = 0;
          p.invuln = PLAYER.invulnerable;
          p.knockX = -dx / dist;
          p.knockY = -dy / dist;
          p.knockTime = PLAYER.knockback;
          events.value |= EVENT_HIT;
          if (p.lives <= 0) {
            events.value |= killPlayer();
          }
        }
      }
    }

    // Drones keep a little personal space so they do not stack into one blob.
    for (let i = 0; i < drones.length; i += 1) {
      const a = drones[i];
      if (!a.active) continue;
      for (let j = i + 1; j < drones.length; j += 1) {
        const b = drones[j];
        if (!b.active) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = DRONE[a.kind].radius + DRONE[b.kind].radius;
        if (dist > 0.001 && dist < min) {
          const push = (min - dist) / 2;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
      }
    }

    // Bullets fly and die at range; a hit costs a drone one hp.
    for (let i = 0; i < bullets.length; i += 1) {
      const b = bullets[i];
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.travelled += CANNON.bulletSpeed * dt;
      if (b.travelled >= CANNON.range || b.x < 0 || b.x > FIELD.width || b.y < 0 || b.y > FIELD.height) {
        b.active = false;
        continue;
      }
      for (let j = 0; j < drones.length; j += 1) {
        const d = drones[j];
        if (!d.active) continue;
        const dx = d.x - b.x;
        const dy = d.y - b.y;
        const reach = DRONE[d.kind].radius + CANNON.bulletRadius;
        if (dx * dx + dy * dy < reach * reach) {
          b.active = false;
          d.hp -= 1;
          spawnExplosion(b.x, b.y, '#dff6ff', 3, 90);
          if (d.hp <= 0) killDrone(d, events);
          break;
        }
      }
    }

    // Wave cleared: bonus, a breather, a core cluster, then the next wave.
    if (!harmless && state.waveState === 'fight' && activeDrones() === 0 && p.alive) {
      state.score += state.wave * 50;
      state.waveState = 'breather';
      state.breatherTimer = WAVE.breather;
      for (let i = 0; i < WAVE.clearBonusCores; i += 1) {
        spawnCore(false, FIELD.width / 2 + range(rng, -140, 140), FIELD.height / 2 + range(rng, -90, 90));
      }
      events.value |= EVENT_WAVE_CLEAR;
    }
    if (state.waveState === 'breather') {
      state.breatherTimer -= dt;
      if (state.breatherTimer <= 0) startWave(state.wave + 1);
    }
    // Title screen: keep the same wave trickling forever as a backdrop.
    if (harmless && state.waveState === 'fight' && queueHead >= queueLen) {
      queueLen = buildWave(state.wave);
      queueHead = 0;
      state.waveState = 'spawn';
    }

    // Particles fade.
    for (let i = 0; i < particles.length; i += 1) {
      const pt = particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) { pt.active = false; continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 1 - 2.4 * dt;
      pt.vy *= 1 - 2.4 * dt;
    }

    return events.value;
  }

  reset();
  return world;
}
