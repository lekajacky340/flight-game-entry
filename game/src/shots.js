// The screenshot scenes behind ?shot=cover|title|cockpit|win. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (aim at the next ring's centre, hold cruise
// throttle, drop the flaps and slow down for the runway), so the frame is
// what a short game really looks like and the same seed always gives the
// same frame.
import { STEP } from './config.js';
import { EVENT_CRASH, EVENT_LAND } from './flight.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const SAMPLE = 1 / 30;
/** How long each scene flies before its frame is taken (seconds). */
const COVER_SECONDS = 46;
const COCKPIT_SECONDS = 128;
const WIN_LIMIT_SECONDS = 400;

/**
 * The autopilot's controls for one step: steer toward the next ring (or the
 * runway centreline on final), climb or descend toward its altitude, hold
 * cruise throttle, and slow down with flaps once the runway is close.
 */
function autopilot(flight, terrain) {
  const state = flight.state;
  const next = flight.nextRing();
  let targetX;
  let targetAlt;
  let throttleDown = false;
  let throttleUp = false;
  let flaps = false;
  if (next) {
    targetX = next.x;
    targetAlt = next.alt;
  } else {
    targetX = terrain.runway.x;
    targetAlt = terrain.runway.alt + 3;
  }
  const toRunway = terrain.runway.start - state.s;
  if (!next && toRunway < 1200) {
    // Final approach: glide down to the runway on a shallow slope, flaps
    // down, speed held inside the landing window.
    targetX = terrain.runway.x;
    targetAlt = terrain.runway.alt + Math.max(3, toRunway * 0.05 + 3);
    flaps = !state.flaps;
    if (state.speed > 42) throttleDown = true;
    else if (state.speed < 34) throttleUp = true;
  } else if (state.throttle < 0.62) throttleUp = true;
  else if (state.throttle > 0.68) throttleDown = true;
  const steer = Math.max(-1, Math.min(1, (targetX - state.x) / 26));
  // On final, never dive: keep the sink rate inside the landing window.
  let climb = Math.max(-1, Math.min(1, (targetAlt - state.alt) / 22));
  if (!next && toRunway < 1200) climb = Math.max(-0.45, climb);
  return { steer, climb, throttleUp, throttleDown, flaps };
}

/**
 * Set `flight` to the named scene (cover, title, cockpit or win; any other
 * name is title) and return the screen to draw over it, the best score to
 * show, and whether the cockpit close-up panel is wanted.
 */
export function stageShot(name, flight, terrain) {
  flight.reset();
  if (name !== 'cover' && name !== 'cockpit' && name !== 'win') {
    for (let index = 0; index < 8 / STEP; index += 1) {
      flight.step(STEP, { steer: 0, climb: 0, throttleUp: false, throttleDown: false, flaps: false }, true);
    }
    return { screen: SCREEN_TITLE, best: 0, cockpit: false };
  }
  const limit = name === 'win' ? WIN_LIMIT_SECONDS : name === 'cockpit' ? COCKPIT_SECONDS : COVER_SECONDS;
  let events = 0;
  for (let index = 0; index < limit / STEP; index += 1) {
    events = flight.step(STEP, autopilot(flight, terrain), false);
    if (events & EVENT_LAND) break;
    if (events & EVENT_CRASH) break;
    if (flight.state.over) break;
  }
  if (name === 'cover') {
    // Bank into the next ring for the last 0.8 s, so the cover shows a
    // turn (a rolled plane, a heading off 000) with the ring still close:
    // aim past the ring's centre, on the side the ring sits off the
    // centreline, so the stick is held over for the whole burst.
    for (let index = 0; index < 48; index += 1) {
      const state = flight.state;
      const next = flight.nextRing();
      if (!next || flight.state.over) break;
      const side = next.x >= terrain.centre(next.s) ? 1 : -1;
      const steer = Math.max(-1, Math.min(1, (next.x + 30 * side - state.x) / 8));
      const climb = Math.max(-1, Math.min(1, (next.alt - state.alt) / 22));
      events = flight.step(STEP, { steer, climb, throttleUp: false, throttleDown: false, flaps: false }, false);
      if (flight.state.over) break;
    }
  }
  if (name === 'win') {
    if (flight.state.landed) return { screen: SCREEN_WIN, best: flight.state.score, cockpit: false };
    return { screen: SCREEN_OVER, best: flight.state.score, cockpit: false };
  }
  if (name === 'cockpit') {
    return { screen: SCREEN_PLAY, best: flight.state.score, cockpit: true };
  }
  return { screen: SCREEN_PLAY, best: flight.state.score, cockpit: false };
}
