// Void Harvest — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const LIVES = 3;

export const PLAYER = {
  radius: 16,
  speed: 300,
  /** Dash burst speed while the dash lasts. */
  dashSpeed: 620,
  /** How long one dash lasts, in seconds. */
  dashTime: 0.18,
  /** Seconds before the next dash is allowed. */
  dashCooldown: 1.2,
  /** Seconds of mercy after taking a hit. */
  invulnerable: 1.5,
  /** Seconds the ship is knocked back after a hit. */
  knockback: 0.35,
  knockbackSpeed: 420,
};

export const CANNON = {
  /** Shots per second while the trigger is held. */
  fireRate: 6,
  bulletSpeed: 640,
  /** Bullets die after travelling this far, in pixels. */
  range: 420,
  bulletRadius: 4,
};

export const CORE = {
  radius: 11,
  /** A new core drifts in this often, in seconds, while the field is under its cap. */
  spawnInterval: 1.5,
  maxActive: 10,
  /** Drift speed of a fresh core, in pixels per second. */
  driftSpeed: 24,
  /** Seconds a core lives before it blinks out. */
  lifetime: 20,
  /** Seconds of blinking before a core despawns. */
  blinkBefore: 3,
  points: 10,
  /** Gold cores (near the edges) pay this many points instead. */
  goldPoints: 20,
  /** Gold cores pay this many credits instead of one. */
  goldCredits: 2,
  /** How close to an edge a core must spawn to be gold, in pixels. */
  goldEdge: 90,
  /** Extra cores dropped when a drone is destroyed (1 or 2). */
  dropMin: 1,
  dropMax: 2,
};

/** Chaining cores: collect again inside this window to raise the multiplier. */
export const COMBO = {
  window: 2,
  max: 8,
};

/** Drone kinds, keyed by name. Speeds are base values; chasers gain speed per wave. */
export const DRONE = {
  chaser: { radius: 15, speed: 140, speedPerWave: 12, hp: 1, score: 25, colour: '#ff5d5d' },
  weaver: { radius: 14, speed: 180, speedPerWave: 6, hp: 1, score: 25, colour: '#ff9f43', sineAmp: 70, sineFreq: 3.2 },
  splitter: { radius: 22, speed: 100, speedPerWave: 5, hp: 2, score: 40, colour: '#c678dd' },
  mini: { radius: 9, speed: 220, speedPerWave: 8, hp: 1, score: 15, colour: '#ff7ab8' },
};

/** Wave N spawns this many drones, trickling in from random edges. */
export const WAVE = {
  base: 4,
  perWave: 2,
  /** Seconds between trickled spawns. */
  trickle: 1.2,
  /** Seconds of breather (and a bonus core cluster) after a wave is cleared. */
  breather: 3,
  /** First wave a weaver can appear in; splitters from wave 6. */
  weaverFrom: 3,
  splitterFrom: 6,
  /** Bonus cores dropped in the middle of the field on a wave clear. */
  clearBonusCores: 5,
};

/** How many things can exist at once; the pools are allocated once, at boot. */
export const POOLS = {
  cores: 24,
  drones: 64,
  bullets: 48,
  particles: 160,
};

export const PALETTE = {
  backdrop: '#070b16',
  grid: '#121a2e',
  star: '#8fa3c8',
  player: '#4fc3f7',
  playerGlow: '#9be2ff',
  bullet: '#dff6ff',
  core: '#f2c94c',
  goldCore: '#ffd94d',
  panel: '#141a2a',
  panelEdge: '#2a3550',
  text: '#eef1f5',
  muted: '#8b93a3',
  danger: '#ff5d5d',
  combo: '#7dffb0',
  wave: '#ffb347',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'void-harvest.best';
