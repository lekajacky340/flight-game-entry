// The valley the course flies through: a meandering centreline, a flat
// floor with a river, walls that rise steeply past the floor edge, eight
// glowing target rings and the runway that ends the course. Everything is a
// pure function of distance along the course, so the renderer and the flight
// model always agree about where the ground is.

import { COURSE, VALLEY } from './config.js';
import { makeNoise } from './random.js';

export function createTerrain(random) {
  const wobble = makeNoise(random, 24);
  const swell = makeNoise(random, 18);
  const ringJitter = [];
  for (let i = 0; i < COURSE.ringCount; i += 1) {
    ringJitter.push({ dx: (random() - 0.5) * 110, dh: random() * 55 });
  }

  /** Lateral offset of the valley centreline at distance `s` (metres). */
  function centre(s) {
    return VALLEY.meander * Math.sin(s * 0.0011)
      + VALLEY.meander * 0.45 * Math.sin(s * 0.0029 + 1.7)
      + (wobble(s / COURSE.length) - 0.5) * 36;
  }

  /** Half-width of the flat floor at distance `s`. */
  function halfWidth(s) {
    return VALLEY.halfWidthBase
      + VALLEY.halfWidthSwing * Math.sin(s * 0.0016 + 0.6)
      + (swell(s / COURSE.length) - 0.5) * 30;
  }

  /** Altitude of the valley floor at distance `s`. */
  function floorAlt(s) {
    return VALLEY.floorBase
      + VALLEY.floorSwing * Math.sin(s * 0.004 + 0.4)
      + (swell(0.5 + s / COURSE.length / 2) - 0.5) * 12;
  }

  /** Runway strip at the end of the course, centred on the centreline. */
  const runway = {
    start: COURSE.runwayStart,
    end: COURSE.runwayEnd,
    x: centre(COURSE.runwayStart),
    alt: floorAlt(COURSE.runwayStart),
    width: COURSE.runwayWidth,
  };

  /** Altitude of the ground at distance `s` and lateral offset `x` from the datum centre. */
  function groundAlt(s, x) {
    // Runway plateau: flat ground around the runway strip and its approach,
    // blending back to the natural valley over 100 m to each side.
    if (s >= 8600 && s <= COURSE.runwayEnd + 60) {
      const du = Math.abs(x - runway.x);
      if (du <= 60) return runway.alt;
      const natural = naturalGroundAlt(s, x);
      const t = Math.min(1, (du - 60) / 100);
      return runway.alt + (natural - runway.alt) * t;
    }
    return naturalGroundAlt(s, x);
  }

  function naturalGroundAlt(s, x) {
    const u = Math.abs(x - centre(s));
    const half = halfWidth(s);
    if (u <= half) return floorAlt(s);
    const over = u - half;
    return floorAlt(s) + VALLEY.wallSlope * Math.pow(over, VALLEY.wallPower) * 0.55
      + over * 0.12;
  }

  /** The eight target rings, placed along the course at seeded offsets. */
  const rings = [];
  for (let i = 0; i < COURSE.ringCount; i += 1) {
    const s = COURSE.firstRing + i * COURSE.ringSpacing;
    rings.push({
      index: i,
      s,
      x: centre(s) + ringJitter[i].dx,
      alt: floorAlt(s) + 62 + ringJitter[i].dh,
      radius: COURSE.ringRadius,
      state: 'pending',
    });
  }

  function resetRings() {
    for (const ring of rings) ring.state = 'pending';
  }

  return { centre, halfWidth, floorAlt, groundAlt, rings, runway, resetRings };
}
