// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// play, paused, crashed and landed.
//
// ?seed=N fixes the valley and the rings. ?shot=cover|title|cockpit|win
// (with &seed=N) stages that scene instead of running the loop, paints it
// twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createTerrain } from './terrain.js';
import { createFlight, EVENT_CRASH, EVENT_FUEL_LOW, EVENT_LAND, EVENT_MISS, EVENT_RING } from './flight.js';
import { ACTION_CONFIRM, ACTION_FLAPS, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const terrain = createTerrain(createRandom(seed));
const flight = createFlight(terrain);
const renderer = createRenderer(canvas, terrain);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

// Exposed for play-testing from the console and the CDP smoke driver.
window.__game = { flight, terrain, screen: SCREEN_TITLE };

function runShot(name) {
  const scene = stageShot(name, flight, terrain);
  window.__game.screen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(flight.state, scene.screen, scene.best, {
      heading: flight.headingDeg(),
      cockpit: scene.cockpit,
    });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let message = '';
  let messageAge = 99;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each ring.
  function announce(text) {
    status.textContent = text;
  }

  function flash(text) {
    message = text;
    messageAge = 0;
  }

  function startGame() {
    flight.reset();
    accumulator = 0;
    message = '';
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Flying. Eight rings, then land on the runway.');
  }

  function endGame(landed) {
    screen = landed ? SCREEN_WIN : SCREEN_OVER;
    if (flight.state.score > best) {
      best = flight.state.score;
      saveBest(best);
    }
    announce(landed ? `Landed. Score ${flight.state.score}. Best ${best}.` : `Crashed. ${flight.state.crashCause} Score ${flight.state.score}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_RING) {
      flash(`${flight.state.lastRingText} +${flight.state.lastRingPoints}`);
      audio.ring(flight.state.lastRingPoints >= 150);
      announce(`Ring. ${flight.state.lastRingText}, ${flight.state.lastRingPoints} points.`);
    }
    if (events & EVENT_MISS) {
      flash('MISSED RING');
      audio.miss();
    }
    if (events & EVENT_FUEL_LOW) {
      flash('LOW FUEL');
      audio.fuelLow();
    }
    if (events & EVENT_LAND) {
      audio.land();
      endGame(true);
    } else if (events & EVENT_CRASH) {
      audio.crash();
      endGame(false);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) {
      startGame();
      return actions;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Flying.');
    }
    return actions;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      flight.step(STEP, { steer: 0, climb: 0, throttleUp: false, throttleDown: false, flaps: false }, true);
      return;
    }
    const controls = input.controls();
    controls.flaps = (actions & ACTION_FLAPS) !== 0;
    const events = flight.step(STEP, controls, false);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    messageAge += 1 / 60;
    audio.update(flight.state);
    window.__game.screen = screen;
    renderer.draw(flight.state, screen, best, {
      heading: flight.headingDeg(),
      message,
      messageAge,
      cockpit: false,
    });
  }

  // Leaving the tab pauses a running game rather than letting the valley fly by unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ridge Runner. Press Space or click to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
