// Void Harvest — drawing only. The renderer owns the canvas, the logical
// 1280x720 field scaled to the window (letterboxed), the neon palette, the
// HUD (score top centre, lives top-left, wave and credits top-right, combo
// meter, dash ring) and the title / paused / game-over panels. It never
// changes the world; it only reads state.

import { CORE, DRONE, FIELD, FONT, PALETTE, PLAYER } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;

/** Number strings are formatted only when the number changes. */
function makeTextCache() {
  const seen = new Map();
  return function text(key, value) {
    const last = seen.get(key);
    if (last !== undefined && last.value === value) return last.text;
    const formatted = String(value);
    seen.set(key, { value, text: formatted });
    return formatted;
  };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const text = makeTextCache();
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let dpr = 1;
  let waveShown = 0;
  let waveShownAt = -10;
  let lastCombo = 1;
  let comboPopAt = -10;

  // A fixed starfield, seeded once so the backdrop never shimmers.
  const stars = [];
  {
    let seed = 1337;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 110; i += 1) {
      stars.push({ x: next() * FIELD.width, y: next() * FIELD.height, r: 0.6 + next() * 1.5, a: 0.25 + next() * 0.6 });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(w / FIELD.width, h / FIELD.height);
    offsetX = (w - FIELD.width * scale) / 2;
    offsetY = (h - FIELD.height * scale) / 2;
  }

  window.addEventListener('resize', resize);
  resize();

  /** Convert a page (client) point into field coordinates. */
  function clientToField(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  function drawBackground(state) {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint grid.
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= FIELD.width; x += 80) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, FIELD.height);
    }
    for (let y = 0; y <= FIELD.height; y += 80) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(FIELD.width, y + 0.5);
    }
    ctx.stroke();
    // Stars, twinkling slowly with world time.
    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];
      const tw = 0.7 + 0.3 * Math.sin(state.time * 1.7 + i * 1.3);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = PALETTE.star;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Field edge: a soft glowing wall.
    ctx.strokeStyle = '#24304d';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, FIELD.width - 3, FIELD.height - 3);
  }

  function drawCore(c, state) {
    const blink = c.age > CORE.lifetime - CORE.blinkBefore;
    if (blink && Math.floor(state.time * 6) % 2 === 0) return;
    const r = c.gold ? CORE.radius + 3 : CORE.radius;
    if (c.gold) {
      ctx.save();
      ctx.shadowColor = PALETTE.goldCore;
      ctx.shadowBlur = 16;
      ctx.fillStyle = PALETTE.goldCore;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = '#fff6c9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r - 4, 0, TAU);
      ctx.stroke();
      // Sparkle ticks.
      ctx.strokeStyle = '#fff6c9';
      ctx.lineWidth = 2;
      const tick = state.time * 2 + c.x;
      for (let i = 0; i < 4; i += 1) {
        const a = tick + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(c.x + Math.cos(a) * (r + 3), c.y + Math.sin(a) * (r + 3));
        ctx.lineTo(c.x + Math.cos(a) * (r + 8), c.y + Math.sin(a) * (r + 8));
        ctx.stroke();
      }
    } else {
      ctx.save();
      ctx.shadowColor = PALETTE.core;
      ctx.shadowBlur = 10;
      ctx.fillStyle = PALETTE.core;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff3bf';
      ctx.beginPath();
      ctx.arc(c.x - 3, c.y - 3, 3, 0, TAU);
      ctx.fill();
    }
  }

  function drawDrone(d, state) {
    const cfg = DRONE[d.kind];
    const p = state.player;
    const angle = Math.atan2(p.y - d.y, p.x - d.x);
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(angle);
    ctx.shadowColor = cfg.colour;
    ctx.shadowBlur = 12;
    ctx.fillStyle = cfg.colour;
    if (d.kind === 'chaser' || d.kind === 'mini') {
      ctx.beginPath();
      ctx.moveTo(cfg.radius + 4, 0);
      ctx.lineTo(-cfg.radius, cfg.radius * 0.8);
      ctx.lineTo(-cfg.radius * 0.4, 0);
      ctx.lineTo(-cfg.radius, -cfg.radius * 0.8);
      ctx.closePath();
      ctx.fill();
    } else if (d.kind === 'weaver') {
      ctx.beginPath();
      ctx.moveTo(cfg.radius + 4, 0);
      ctx.lineTo(0, cfg.radius);
      ctx.lineTo(-cfg.radius, 0);
      ctx.lineTo(0, -cfg.radius);
      ctx.closePath();
      ctx.fill();
    } else {
      // Splitter: a hexagon, cracked when it has one hit left.
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3;
        if (i === 0) ctx.moveTo(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius);
        else ctx.lineTo(Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius);
      }
      ctx.closePath();
      ctx.fill();
      if (d.hp === 1) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#2a1030';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-cfg.radius * 0.6, -cfg.radius * 0.4);
        ctx.lineTo(0, 0);
        ctx.lineTo(cfg.radius * 0.5, cfg.radius * 0.6);
        ctx.stroke();
      }
    }
    ctx.restore();
    // Hit flash: a white ring on the frame it was shot (drawn by the caller via hp? no —
    // drones flash through the bullet spark particles instead, so nothing extra here).
  }

  function drawBullets(state) {
    ctx.fillStyle = PALETTE.bullet;
    ctx.shadowColor = PALETTE.bullet;
    ctx.shadowBlur = 8;
    for (let i = 0; i < state.bullets.length; i += 1) {
      const b = state.bullets[i];
      if (!b.active) continue;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, TAU);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
  }

  function drawParticles(state) {
    for (let i = 0; i < state.particles.length; i += 1) {
      const pt = state.particles[i];
      if (!pt.active) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.colour;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (pt.life / pt.maxLife) + 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlayer(state) {
    const p = state.player;
    if (!p.alive) return;
    // Invulnerability blinks the ship.
    if (p.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) return;
    ctx.save();
    ctx.translate(p.x, p.y);
    // Dash cooldown ring: a full ring means ready, a partial ring is recharging.
    const frac = p.dashCooldown <= 0 ? 1 : 1 - p.dashCooldown / 1.2;
    ctx.strokeStyle = frac >= 1 ? '#7dffb0' : '#3a4a6b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER.radius + 9, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    ctx.stroke();
    ctx.rotate(p.aimAngle);
    ctx.shadowColor = PALETTE.player;
    ctx.shadowBlur = 16;
    // Hull: a swept dart.
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath();
    ctx.moveTo(PLAYER.radius + 6, 0);
    ctx.lineTo(-PLAYER.radius * 0.7, PLAYER.radius * 0.85);
    ctx.lineTo(-PLAYER.radius * 0.35, 0);
    ctx.lineTo(-PLAYER.radius * 0.7, -PLAYER.radius * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    // Cockpit.
    ctx.fillStyle = PALETTE.playerGlow;
    ctx.beginPath();
    ctx.arc(4, 0, 5, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Aim reticle at the cursor's field point is drawn by main via the input aim;
    // here the cannon's line of fire is hinted by a short nose tick.
  }

  function drawShipIcon(x, y, size, colour) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x + size, y);
    ctx.lineTo(x - size * 0.7, y + size * 0.8);
    ctx.lineTo(x - size * 0.35, y);
    ctx.lineTo(x - size * 0.7, y - size * 0.8);
    ctx.closePath();
    ctx.fill();
  }

  function drawHud(state, screen) {
    // Score, top centre.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('SCORE', FIELD.width / 2, 26);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `800 34px ${FONT}`;
    ctx.fillText(text('score', state.score), FIELD.width / 2, 60);
    // Combo under the score, with a draining timer bar and a pop when it rises.
    if (state.combo > 1) {
      if (state.combo !== lastCombo) {
        comboPopAt = state.time;
        lastCombo = state.combo;
      }
      const pop = Math.max(0, 1 - (state.time - comboPopAt) * 4);
      const size = 20 + pop * 10;
      ctx.fillStyle = PALETTE.combo;
      ctx.font = `800 ${size.toFixed(0)}px ${FONT}`;
      ctx.fillText(`COMBO ×${state.combo}`, FIELD.width / 2, 92);
      ctx.fillStyle = '#1d3a28';
      ctx.fillRect(FIELD.width / 2 - 60, 100, 120, 5);
      ctx.fillStyle = PALETTE.combo;
      ctx.fillRect(FIELD.width / 2 - 60, 100, 120 * Math.max(0, state.comboTimer / 2), 5);
    } else {
      lastCombo = 1;
    }
    // Lives, top-left.
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('LIVES', 24, 26);
    for (let i = 0; i < state.player.lives; i += 1) {
      drawShipIcon(40 + i * 30, 46, 10, PALETTE.player);
    }
    // Wave and credits, top-right.
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('WAVE', FIELD.width - 24, 26);
    ctx.fillStyle = PALETTE.wave;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(text('wave', state.wave), FIELD.width - 24, 58);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText('CREDITS', FIELD.width - 24, 84);
    ctx.fillStyle = PALETTE.core;
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText(`◉ ${text('credits', state.credits)}`, FIELD.width - 24, 108);
    ctx.textAlign = 'left';
    // Track wave changes so the banner timing is right; the banners
    // themselves only draw during live play, never over the title or the
    // game-over panel, where they would fight the big text.
    if (state.wave !== waveShown) {
      waveShown = state.wave;
      waveShownAt = state.time;
    }
    const sinceWave = state.time - waveShownAt;
    if (screen === SCREEN_PLAY && state.waveState === 'breather') {
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.combo;
      ctx.font = `800 34px ${FONT}`;
      ctx.fillText('WAVE CLEARED!', FIELD.width / 2, 200);
      ctx.fillStyle = PALETTE.text;
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(`Next wave in ${Math.max(0, Math.ceil(state.breatherTimer))}…`, FIELD.width / 2, 232);
      ctx.textAlign = 'left';
    } else if (screen === SCREEN_PLAY && sinceWave < 2 && state.waveState === 'spawn') {
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, (2 - sinceWave) * 1.5);
      ctx.fillStyle = PALETTE.wave;
      ctx.font = `800 40px ${FONT}`;
      ctx.fillText(`WAVE ${state.wave}`, FIELD.width / 2, 200);
      ctx.globalAlpha = 1;
      ctx.textAlign = 'left';
    }
  }

  function panel(width, height) {
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    ctx.fillStyle = 'rgba(7, 11, 22, 0.82)';
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
    return { x, y };
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(7, 11, 22, 0.45)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `900 72px ${FONT}`;
    ctx.fillText('VOID HARVEST', FIELD.width / 2, 250);
    ctx.fillStyle = PALETTE.player;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText('Vacuum the cores. Chain the combo. Blast the swarm.', FIELD.width / 2, 292);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `500 17px ${FONT}`;
    ctx.fillText('WASD / arrows to fly  •  mouse to aim  •  click or Space to fire  •  Shift to dash', FIELD.width / 2, 340);
    ctx.fillText('Gold cores near the edges pay double  •  P pauses  •  M mutes', FIELD.width / 2, 368);
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 3);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.combo;
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO START', FIELD.width / 2, 440);
    ctx.globalAlpha = 1;
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 17px ${FONT}`;
      ctx.fillText(`BEST  ${best}`, FIELD.width / 2, 478);
    }
    ctx.textAlign = 'left';
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(7, 11, 22, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `900 56px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, 340);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Press P or Esc to keep playing', FIELD.width / 2, 384);
    ctx.textAlign = 'left';
  }

  function drawOver(state, best) {
    ctx.fillStyle = 'rgba(7, 11, 22, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const { x, y } = panel(560, 380);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.danger;
    ctx.font = `900 56px ${FONT}`;
    ctx.fillText('GAME OVER', FIELD.width / 2, y + 84);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('FINAL SCORE', FIELD.width / 2, y + 130);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `900 64px ${FONT}`;
    ctx.fillText(text('finalScore', state.score), FIELD.width / 2, y + 198);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 19px ${FONT}`;
    ctx.fillText(`WAVE REACHED  ${state.wave}      CORES  ${state.collected}      KILLS  ${state.kills}`, FIELD.width / 2, y + 246);
    if (state.score >= best && state.score > 0) {
      ctx.fillStyle = PALETTE.combo;
      ctx.font = `800 22px ${FONT}`;
      ctx.fillText('★ NEW BEST ★', FIELD.width / 2, y + 284);
    } else {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `600 19px ${FONT}`;
      ctx.fillText(`BEST  ${best}`, FIELD.width / 2, y + 284);
    }
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 3);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = PALETTE.combo;
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText('PRESS R OR SPACE TO PLAY AGAIN', FIELD.width / 2, y + 336);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  function draw(state, screen, best) {
    resize();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#04060c';
    ctx.fillRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);
    drawBackground(state);
    for (let i = 0; i < state.cores.length; i += 1) {
      if (state.cores[i].active) drawCore(state.cores[i], state);
    }
    for (let i = 0; i < state.drones.length; i += 1) {
      if (state.drones[i].active) drawDrone(state.drones[i], state);
    }
    drawBullets(state);
    drawParticles(state);
    drawPlayer(state);
    // The HUD shows on every screen: the title and game-over shots need it too.
    drawHud(state, screen);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, best);
  }

  return { draw, clientToField };
}
