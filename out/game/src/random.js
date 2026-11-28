// Deterministic randomness for world building: a small 32-bit generator and a value-noise
// field on top of it. Same seed, same isles, every load.

/** multiply-xorshift, seeded; returns () => float in [0, 1). */
export function seededRandom(seed) {
  let s = (seed | 0) || 0x9e3779b9;
  return function next() {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s |= 0;
    return ((s >>> 0) % 4294967296) / 4294967296;
  };
}

/** A stable 0..1 value for an integer coordinate, salted. */
export function hash3(x, y, z, salt = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(salt | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Smooth, tileable-enough 2D value noise in [0, 1]. */
export function noise2(x, y, salt = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash3(xi, yi, 0, salt);
  const b = hash3(xi + 1, yi, 0, salt);
  const c = hash3(xi, yi + 1, 0, salt);
  const d = hash3(xi + 1, yi + 1, 0, salt);
  const top = a + (b - a) * xf;
  const bottom = c + (d - c) * xf;
  return top + (bottom - top) * yf;
}

/** Two octaves of the above, still in [0, 1]. */
export function fbm2(x, y, salt = 0) {
  return noise2(x, y, salt) * 0.65 + noise2(x * 2.07 + 11.3, y * 2.07 - 4.7, salt + 91) * 0.35;
}

/** Pick one entry, seeded. */
export function pick(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length];
}
