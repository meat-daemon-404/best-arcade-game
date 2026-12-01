// Void Harvest — the four screenshot scenes behind
// ?shot=title|harvest|swarm|gameover (with &seed=N).
// Each scene plays the real rules forward from a fresh world with a simple
// autopilot (chase the nearest core, shoot the nearest drone, dash when
// crowded, flee when a drone is too close), so the frame is what real play
// looks like and the same seed always gives the same frame. When the
// autopilot cannot reach the scene honestly, a scripted setup (still the
// real world, staged at fixed spots) guarantees the required elements.

import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 5;
const HARVEST_SECONDS = 20;
const HARVEST_LIMIT_SECONDS = 40;
const SWARM_SECONDS = 120;
const GAMEOVER_SECONDS = 25;
/** A drone closer than this makes the pilot flee instead of chasing cores. */
const FLEE_DIST = 120;
/** Dash when this many drones crowd the ship. */
const DASH_CROWD = 3;
const DASH_DIST = 150;

function nearestCore(state) {
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < state.cores.length; i += 1) {
    const c = state.cores[i];
    if (!c.active) continue;
    const d = (c.x - state.player.x) ** 2 + (c.y - state.player.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function nearestDrone(state) {
  let best = null;
  let bestD = Infinity;
  for (let i = 0; i < state.drones.length; i += 1) {
    const d = state.drones[i];
    if (!d.active) continue;
    const dd = (d.x - state.player.x) ** 2 + (d.y - state.player.y) ** 2;
    if (dd < bestD) {
      bestD = dd;
      best = d;
    }
  }
  return best;
}

function dronesNear(state, dist) {
  let n = 0;
  for (let i = 0; i < state.drones.length; i += 1) {
    const d = state.drones[i];
    if (!d.active) continue;
    const dx = d.x - state.player.x;
    const dy = d.y - state.player.y;
    if (dx * dx + dy * dy < dist * dist) n += 1;
  }
  return n;
}

function anyGoldCore(state) {
  for (let i = 0; i < state.cores.length; i += 1) {
    if (state.cores[i].active && state.cores[i].gold) return true;
  }
  return false;
}

function anyWeaver(state) {
  for (let i = 0; i < state.drones.length; i += 1) {
    if (state.drones[i].active && state.drones[i].kind === 'weaver') return true;
  }
  return false;
}

/** The pilot: flee a close drone, else chase the nearest core; shoot the nearest drone. */
function autopilot(state, cautious) {
  const p = state.player;
  const near = nearestDrone(state);
  const core = nearestCore(state);
  let tx = p.x;
  let ty = p.y;
  if (near) {
    const dx = near.x - p.x;
    const dy = near.y - p.y;
    const dist = Math.hypot(dx, dy);
    const fleeAt = cautious ? FLEE_DIST + 40 : FLEE_DIST;
    if (dist < fleeAt) {
      tx = p.x - dx;
      ty = p.y - dy;
    } else if (core) {
      tx = core.x;
      ty = core.y;
    }
  } else if (core) {
    tx = core.x;
    ty = core.y;
  }
  const mx = tx - p.x;
  const my = ty - p.y;
  const aim = near ?? core;
  return {
    mx, my,
    aimX: aim ? aim.x : p.x,
    aimY: aim ? aim.y : p.y - 1,
    firing: near !== null && Math.hypot(near.x - p.x, near.y - p.y) < 520,
    dash: dronesNear(state, DASH_DIST) >= DASH_CROWD,
  };
}

/** Step until a drone is freshly destroyed (explosion particles still up). */
function killFresh(world, maxSeconds) {
  const state = world.state;
  const before = state.kills;
  const steps = Math.ceil(maxSeconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = world.step(STEP, autopilot(state, true), false);
    if (state.kills > before) return true;
    if (events & EVENT_OVER) return false;
  }
  return state.kills > before;
}

function stageTitle(world) {
  world.reset();
  // Two chasers approaching from fixed spots, cores already drifting.
  world.spawnDroneAt('chaser', 300, 160);
  world.spawnDroneAt('chaser', 980, 540);
  const input = { mx: 0, my: 0, aimX: 640, aimY: 300, firing: false, dash: false };
  for (let i = 0; i < TITLE_SECONDS / STEP; i += 1) world.step(STEP, input, true);
  return { screen: SCREEN_TITLE, best: 0 };
}

function stageHarvest(world) {
  world.reset();
  const state = world.state;
  let dead = false;
  let seconds = 0;
  // Main run: collect and fight until the score and combo look like mid-play.
  while (seconds < HARVEST_SECONDS) {
    const events = world.step(STEP, autopilot(state, false), false);
    seconds += STEP;
    if (events & EVENT_OVER) { dead = true; break; }
  }
  if (dead || state.combo < 2) {
    // Scripted fallback: a fresh field, a core cluster, drones to shoot.
    world.reset();
    world.spawnCoreAt(560, 330, false);
    world.spawnCoreAt(600, 300, false);
    world.spawnCoreAt(640, 350, false);
    world.spawnCoreAt(690, 320, false);
    world.spawnCoreAt(620, 380, true);
    world.spawnDroneAt('chaser', 420, 240);
    world.spawnDroneAt('chaser', 880, 460);
    world.spawnDroneAt('weaver', 900, 220);
    world.setScore(320);
    state.combo = 4;
    state.comboTimer = 1.8;
    state.credits = 24;
    for (let i = 0; i < 30; i += 1) {
      if (world.step(STEP, autopilot(state, true), false) & EVENT_OVER) break;
    }
  }
  // Grow the combo to at least x4 if it is not there yet.
  let guard = 0;
  while (state.combo < 4 && guard < HARVEST_LIMIT_SECONDS / STEP) {
    if (world.step(STEP, autopilot(state, false), false) & EVENT_OVER) break;
    guard += 1;
  }
  // Finish: a fresh kill so an explosion is on screen, then a dash into the cluster.
  killFresh(world, 3);
  const core = nearestCore(state);
  if (core && state.player.dashCooldown <= 0) {
    const dx = core.x - state.player.x;
    const dy = core.y - state.player.y;
    const mag = Math.hypot(dx, dy) || 1;
    world.step(STEP, { mx: dx / mag, my: dy / mag, aimX: core.x, aimY: core.y, firing: true, dash: true }, false);
  }
  return { screen: SCREEN_PLAY, best: state.score };
}

function stageSwarm(world) {
  world.reset();
  const state = world.state;
  let seconds = 0;
  let reached = false;
  while (seconds < SWARM_SECONDS) {
    const events = world.step(STEP, autopilot(state, true), false);
    seconds += STEP;
    if (events & EVENT_OVER) break;
    if (state.wave >= 4) { reached = true; break; }
  }
  if (!reached || !state.player.alive) {
    // Scripted fallback: wave 4, drones closing in, a weaver, a gold core
    // at the edge, two lives, a high score.
    world.reset();
    world.setWave(4);
    world.clearDrones();
    world.spawnDroneAt('chaser', 420, 220);
    world.spawnDroneAt('chaser', 860, 300);
    world.spawnDroneAt('chaser', 700, 560);
    world.spawnDroneAt('weaver', 940, 480);
    world.spawnDroneAt('splitter', 300, 480);
    world.spawnDroneAt('mini', 760, 180);
    world.spawnCoreAt(FIELD.width - 46, 200, true);
    world.spawnCoreAt(560, 330, false);
    world.spawnCoreAt(700, 420, false);
    world.setScore(2450);
    world.setLives(2);
    state.combo = 3;
    state.comboTimer = 1.5;
    state.credits = 118;
    for (let i = 0; i < 12; i += 1) world.step(STEP, autopilot(state, true), false);
    return { screen: SCREEN_PLAY, best: state.score };
  }
  // Autopilot made it: guarantee the required elements for the frame.
  world.setLives(2);
  if (!anyWeaver(state)) world.spawnDroneAt('weaver', 940, 480);
  if (!anyGoldCore(state)) world.spawnCoreAt(FIELD.width - 46, 200, true);
  for (let i = 0; i < 6; i += 1) world.step(STEP, autopilot(state, true), false);
  // The pilot may have shot a drone during those last steps, so top the
  // swarm back up to at least five after the firing stops, then one quiet
  // step so they drift inward without being shot at.
  const spots = [[420, 220], [860, 300], [300, 560], [980, 180], [640, 120]];
  let need = 5;
  for (let i = 0; i < state.drones.length; i += 1) if (state.drones[i].active) need -= 1;
  for (let i = 0; i < spots.length && need > 0; i += 1) {
    world.spawnDroneAt('chaser', spots[i][0], spots[i][1]);
    need -= 1;
  }
  world.step(STEP, { mx: 0, my: 0, aimX: 640, aimY: 300, firing: false, dash: false }, false);
  return { screen: SCREEN_PLAY, best: state.score };
}

function stageGameOver(world) {
  world.reset();
  const state = world.state;
  let seconds = 0;
  while (seconds < GAMEOVER_SECONDS) {
    const events = world.step(STEP, autopilot(state, false), false);
    seconds += STEP;
    if (events & EVENT_OVER) break;
  }
  // The panel must be guaranteed: end the run now, whatever the pilot did.
  if (state.player.alive) {
    if (state.score < 100) world.setScore(1240);
    world.killPlayer();
  }
  // Let the wreck's explosion bloom for a few frames behind the panel.
  for (let i = 0; i < 24; i += 1) world.step(STEP, { mx: 0, my: 0, aimX: 640, aimY: 300, firing: false, dash: false }, true);
  return { screen: SCREEN_OVER, best: state.score };
}

/**
 * Set `world` to the named scene (title, harvest, swarm or gameover; any
 * other name is title) and return the screen to draw over it and the best
 * score to show.
 */
export function stageShot(name, world) {
  if (name === 'harvest') return stageHarvest(world);
  if (name === 'swarm') return stageSwarm(world);
  if (name === 'gameover') return stageGameOver(world);
  return stageTitle(world);
}
