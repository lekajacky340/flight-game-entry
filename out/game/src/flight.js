// The flight model: no drawing and no browser in it. The plane flies a
// fixed course down a river valley, through eight target rings, to a runway.
// step() advances one fixed step and returns what happened as bit flags, so
// the caller can react (sound, messages, screens) without the model knowing
// about them. Nothing here allocates after createFlight returns.

import { COURSE, PLANE } from './config.js';

export const EVENT_RING = 1;
export const EVENT_MISS = 2;
export const EVENT_CRASH = 4;
export const EVENT_LAND = 8;
export const EVENT_FUEL_LOW = 16;
export const EVENT_STALL = 32;

const LOW_FUEL_MARK = 25;

export function createFlight(terrain) {
  const state = {
    s: 0,
    x: 0,
    alt: 0,
    speed: 0,
    throttle: 0.65,
    flaps: false,
    fuel: PLANE.fuel,
    bank: 0,
    pitch: 0,
    vspeed: 0,
    score: 0,
    ringsHit: 0,
    ringsMissed: 0,
    elapsed: 0,
    over: false,
    landed: false,
    crashCause: '',
    fuelWarned: false,
    stalled: false,
    lastRingPoints: 0,
    lastRingText: '',
  };

  function reset() {
    state.s = 0;
    state.x = terrain.centre(0);
    state.alt = terrain.floorAlt(0) + 70;
    state.speed = 55;
    state.throttle = 0.65;
    state.flaps = false;
    state.fuel = PLANE.fuel;
    state.bank = 0;
    state.pitch = 0;
    state.vspeed = 0;
    state.score = 0;
    state.ringsHit = 0;
    state.ringsMissed = 0;
    state.elapsed = 0;
    state.over = false;
    state.landed = false;
    state.crashCause = '';
    state.fuelWarned = false;
    state.stalled = false;
    state.lastRingPoints = 0;
    state.lastRingText = '';
    terrain.resetRings();
  }

  /** The next ring still ahead, or null once the last one is passed. */
  function nextRing() {
    for (const ring of terrain.rings) {
      if (ring.state === 'pending' && ring.s > state.s) return ring;
    }
    return null;
  }

  /** Compass heading in degrees: 000 is straight down the valley. */
  function headingDeg() {
    const drift = Math.atan2(state.bank * PLANE.steerSpeed, Math.max(1, state.speed));
    return (360 + Math.round((drift * 180) / Math.PI)) % 360;
  }

  function crash(cause) {
    state.over = true;
    state.landed = false;
    state.crashCause = cause;
  }

  function land() {
    state.over = true;
    state.landed = true;
    const fuelBonus = Math.round(state.fuel) * COURSE.fuelBonusPerUnit;
    state.score += COURSE.landingBonus + fuelBonus;
  }

  /**
   * One fixed step. `controls` is { steer (-1..1), climb (-1..1),
   * throttleUp, throttleDown, flaps } for this step. With `harmless` set
   * (the title screen's backdrop) the plane flies but nothing scores and
   * nothing can crash it.
   */
  function step(dt, controls, harmless) {
    if (state.over) return 0;
    let events = 0;
    state.elapsed += dt;

    if (controls.throttleUp) state.throttle = Math.min(1, state.throttle + dt * 0.7);
    if (controls.throttleDown) state.throttle = Math.max(0, state.throttle - dt * 0.7);
    if (controls.flaps) state.flaps = !state.flaps;
    if (state.fuel <= 0) state.throttle = 0;

    const stallSpeed = state.flaps ? PLANE.stallFlaps : PLANE.stallClean;
    const maxSpeed = state.flaps ? Math.min(PLANE.maxSpeed, PLANE.flapsMaxSpeed) : PLANE.maxSpeed;
    const targetSpeed = state.fuel <= 0
      ? 8
      : PLANE.minSpeed + state.throttle * (maxSpeed - PLANE.minSpeed);
    state.speed += (targetSpeed - state.speed) * Math.min(1, PLANE.accel * dt);
    state.stalled = state.speed < stallSpeed;

    // Bank follows the stick with a little lag, so the plane visibly rolls.
    const wantBank = controls.steer;
    state.bank += (wantBank - state.bank) * Math.min(1, dt * 5);
    state.x += state.bank * PLANE.steerSpeed * dt;
    state.pitch += (controls.climb - state.pitch) * Math.min(1, dt * 4);

    let vspeed = state.pitch * PLANE.climbRate * (state.speed / 60);
    if (state.stalled) {
      vspeed -= PLANE.stallSink;
      if (state.stalled && !harmless) events |= EVENT_STALL;
    }
    state.vspeed = vspeed;
    state.alt = Math.max(0, state.alt + vspeed * dt);
    state.s += state.speed * dt;

    const burn = PLANE.burnCruise + (PLANE.burnFull - PLANE.burnCruise) * state.throttle;
    state.fuel = Math.max(0, state.fuel - burn * dt);
    if (state.fuel <= LOW_FUEL_MARK && !state.fuelWarned) {
      state.fuelWarned = true;
      events |= EVENT_FUEL_LOW;
    }

    // Rings: crossing a ring's distance scores or misses it (not in attract mode).
    const prevS = state.s - state.speed * dt;
    if (!harmless) for (const ring of terrain.rings) {
      if (ring.state !== 'pending' || prevS >= ring.s || state.s < ring.s) continue;
      const dx = state.x - ring.x;
      const dh = state.alt - ring.alt;
      const dist = Math.hypot(dx, dh);
      if (dist < ring.radius * 0.55) {
        ring.state = 'hit-centre';
        state.ringsHit += 1;
        state.score += COURSE.ringCentreBonus;
        state.lastRingPoints = COURSE.ringCentreBonus;
        state.lastRingText = 'DEAD CENTRE';
        events |= EVENT_RING;
      } else if (dist < ring.radius) {
        ring.state = 'hit-edge';
        state.ringsHit += 1;
        state.score += COURSE.ringEdgeBonus;
        state.lastRingPoints = COURSE.ringEdgeBonus;
        state.lastRingText = 'RING';
        events |= EVENT_RING;
      } else {
        ring.state = 'missed';
        state.ringsMissed += 1;
        state.lastRingPoints = 0;
        state.lastRingText = 'MISSED';
        events |= EVENT_MISS;
      }
    }

    if (harmless) return events;

    // Runway: a gentle touchdown inside the window lands the plane.
    const runway = terrain.runway;
    if (state.s >= runway.start && state.s <= runway.end) {
      const heightOver = state.alt - runway.alt;
      if (heightOver <= PLANE.landHeightMax) {
        const lateral = Math.abs(state.x - runway.x);
        if (
          lateral <= PLANE.landLateralMax
          && state.speed >= PLANE.landSpeedMin
          && state.speed <= PLANE.landSpeedMax
          && state.vspeed >= -7
        ) {
          land();
          return events | EVENT_LAND;
        }
        crash(state.speed > PLANE.landSpeedMax ? 'Too fast for the runway' : 'Hard landing on the runway');
        return events | EVENT_CRASH;
      }
    } else if (state.s > runway.end) {
      crash('Overshot the runway');
      return events | EVENT_CRASH;
    }

    // Terrain: the valley floor and its walls.
    const ground = terrain.groundAlt(state.s, state.x);
    if (state.alt <= ground + 1) {
      crash(Math.abs(state.x - terrain.centre(state.s)) > terrain.halfWidth(state.s) ? 'Clipped the canyon wall' : 'Hit the valley floor');
      return events | EVENT_CRASH;
    }
    if (state.fuel <= 0 && state.speed < PLANE.stallFlaps) {
      crash('Out of fuel');
      return events | EVENT_CRASH;
    }
    return events;
  }

  reset();
  return { state, reset, step, nextRing, headingDeg };
}
