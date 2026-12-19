// A small seeded random number generator (splitmix32): the same seed gives
// the same valley, the same rings and the same flight, which is what makes
// the screenshot scenes repeatable.

export function createRandom(seed) {
  let state = (seed | 0) >>> 0;
  return function random() {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    z = (z ^ (z >>> 15)) >>> 0;
    return z / 4294967296;
  };
}

/** A 1-D value-noise helper built on the same stream: smooth wobble in [0, 1). */
export function makeNoise(random, points) {
  const values = [];
  for (let i = 0; i < points; i += 1) values.push(random());
  return function noise(t) {
    const scaled = t * (points - 1);
    const i = Math.min(points - 2, Math.floor(scaled));
    const f = scaled - i;
    const smooth = f * f * (3 - 2 * f);
    return values[i] * (1 - smooth) + values[i + 1] * smooth;
  };
}
