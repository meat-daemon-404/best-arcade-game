// A tiny seeded RNG (mulberry32): one function returning a 0–1 float, created
// from a 32-bit seed. The same seed always gives the same stream, which is what
// makes the screenshot scenes deterministic.

export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [min, max) from the given stream. */
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

/** An integer in [min, max] from the given stream. */
export function int(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** One of the array's entries, picked from the given stream. */
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}
