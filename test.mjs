// RIDGE RUNNER — deterministic checks. Runs in plain Node, no browser:
// the flight model and the terrain are pure functions, and the file checks
// read the entry itself.
//   node test.mjs
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRandom } from './game/src/random.js';
import { createTerrain } from './game/src/terrain.js';
import { createFlight, EVENT_CRASH, EVENT_LAND, EVENT_RING } from './game/src/flight.js';
import { stageShot } from './game/src/shots.js';
import { COURSE, PLANE, STEP } from './game/src/config.js';

const here = fileURLToPath(new URL('.', import.meta.url));
let passed = 0;
let failed = 0;
function check(name, cond) {
  if (cond) { passed += 1; console.log(`  ok ${name}`); }
  else { failed += 1; console.log(`FAIL ${name}`); }
}

const idle = { steer: 0, climb: 0, throttleUp: false, throttleDown: false, flaps: false };

console.log('RIDGE RUNNER deterministic tests');

// 1. Same seed -> identical RNG stream.
{
  const a = createRandom(7);
  const b = createRandom(7);
  const a1 = a(); const b1 = b();
  const a2 = a(); const b2 = b();
  check('same seed -> identical rng', a1 === b1 && a2 === b2 && a1 !== a2);
}
// 2. Same seed -> identical terrain (centre, floor, rings).
{
  const t1 = createTerrain(createRandom(7));
  const t2 = createTerrain(createRandom(7));
  const same = t1.centre(3000) === t2.centre(3000)
    && t1.floorAlt(3000) === t2.floorAlt(3000)
    && t1.rings.every((r, i) => r.x === t2.rings[i].x && r.alt === t2.rings[i].alt);
  check('same seed -> identical terrain', same);
}
// 3. Eight rings, in order, inside the valley, radius as configured.
{
  const t = createTerrain(createRandom(7));
  check('8 rings', t.rings.length === COURSE.ringCount);
  let ordered = true;
  for (let i = 1; i < t.rings.length; i += 1) if (t.rings[i].s <= t.rings[i - 1].s) ordered = false;
  check('rings in increasing distance', ordered);
  const inside = t.rings.every((r) => Math.abs(r.x - t.centre(r.s)) < t.halfWidth(r.s) + 60 && r.radius === COURSE.ringRadius);
  check('rings sit over the valley', inside);
}
// 4. Runway after the last ring, centred on the centreline.
{
  const t = createTerrain(createRandom(7));
  check('runway after last ring', t.runway.start > t.rings[t.rings.length - 1].s);
  check('runway on centreline', Math.abs(t.runway.x - t.centre(t.runway.start)) < 0.01);
}
// 5. Reset puts the plane above the valley floor, moving, with full fuel.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  check('starts above ground', f.state.alt > t.groundAlt(0, f.state.x) + 10);
  check('starts with full fuel', f.state.fuel === PLANE.fuel);
  check('starts with 0 score', f.state.score === 0);
}
// 6. Flying straight ahead keeps the plane airborne over the floor.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  let crashed = false;
  for (let i = 0; i < 600; i += 1) {
    const e = f.step(STEP, { ...idle, throttleUp: true }, false);
    if (e & EVENT_CRASH) { crashed = true; break; }
  }
  check('10s straight flight, no crash', !crashed && f.state.s > 300);
}
// 7. Threading a ring dead centre scores +150.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  const ring = t.rings[0];
  f.state.s = ring.s - 0.5;
  f.state.x = ring.x;
  f.state.alt = ring.alt;
  const before = f.state.score;
  const e = f.step(STEP, idle, false);
  check('dead centre ring scores +150', (e & EVENT_RING) !== 0 && f.state.score - before === COURSE.ringCentreBonus);
}
// 8. Flying through a ring's edge band scores +60.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  const ring = t.rings[0];
  f.state.s = ring.s - 0.5;
  f.state.x = ring.x + ring.radius * 0.8;
  f.state.alt = ring.alt;
  const before = f.state.score;
  const e = f.step(STEP, idle, false);
  check('ring edge scores +60', (e & EVENT_RING) !== 0 && f.state.score - before === COURSE.ringEdgeBonus);
}
// 9. Missing a ring scores nothing and counts a miss.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  const ring = t.rings[0];
  f.state.s = ring.s - 0.5;
  f.state.x = ring.x + ring.radius * 3;
  f.state.alt = ring.alt;
  const before = f.state.score;
  const e = f.step(STEP, idle, false);
  check('missed ring scores 0', f.state.score === before && f.state.ringsMissed === 1 && (e & EVENT_RING) === 0);
}
// 10. Dropping into the valley floor crashes the plane.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.alt = t.groundAlt(f.state.s, f.state.x) + 0.5;
  const e = f.step(STEP, idle, false);
  check('valley floor crash', (e & EVENT_CRASH) !== 0 && f.state.over && f.state.crashCause.length > 0);
}
// 11. Clipping the canyon wall crashes the plane.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.x = t.centre(0) + t.halfWidth(0) + 120;
  f.state.alt = t.groundAlt(0, f.state.x) + 0.5;
  const e = f.step(STEP, idle, false);
  check('canyon wall crash', (e & EVENT_CRASH) !== 0 && /wall/.test(f.state.crashCause));
}
// 12. A gentle touchdown inside the window lands the plane.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.s = t.runway.start + 100;
  f.state.x = t.runway.x;
  f.state.alt = t.runway.alt + 2;
  f.state.speed = 40;
  f.state.vspeed = -2;
  const before = f.state.score;
  const e = f.step(STEP, idle, false);
  check('landing inside window lands', (e & EVENT_LAND) !== 0 && f.state.landed && f.state.score > before);
}
// 13. Touching down too fast crashes instead of landing.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.s = t.runway.start + 100;
  f.state.x = t.runway.x;
  f.state.alt = t.runway.alt + 2;
  f.state.speed = 75;
  const e = f.step(STEP, idle, false);
  check('too-fast touchdown crashes', (e & EVENT_CRASH) !== 0 && !f.state.landed);
}
// 14. Fuel burns with throttle; empty tanks bleed speed and stall.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.fuel = 0.05;
  f.state.alt = 400;
  let stalled = false;
  for (let i = 0; i < 60 * 20; i += 1) {
    f.step(STEP, idle, false);
    if (f.state.stalled) { stalled = true; break; }
    if (f.state.over) break;
  }
  check('empty fuel -> stall', stalled);
}
// 15. Heading is 000 flying straight down the valley.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  f.state.bank = 0;
  check('heading 000 straight', f.headingDeg() === 0);
}
// 16. The autopilot flies the whole course and lands (winnability proof).
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  const scene = stageShot('win', f, t);
  console.log(`  autopilot: score ${f.state.score}, rings ${f.state.ringsHit}/${t.rings.length}, fuel ${Math.round(f.state.fuel)}, elapsed ${Math.round(f.state.elapsed)}s`);
  check('autopilot lands the plane', f.state.landed && scene.screen === 'win');
  check('autopilot threads at least 5 rings', f.state.ringsHit >= 5);
}
// 17. The cover scene flies through ring country without crashing.
{
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  const scene = stageShot('cover', f, t);
  check('cover scene is mid-flight play', scene.screen === 'play' && !f.state.over && f.state.s > 1500);
}
// 18. No network references anywhere in the game files.
{
  const bad = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(html|js|mjs|css|json)$/.test(entry.name)) {
        const text = readFileSync(p, 'utf8');
        if (/https?:\/\//.test(text) || /\/\/[a-z0-9.-]+\//i.test(text) || /fetch\s*\(/.test(text) || /XMLHttpRequest/.test(text)) bad.push(p);
      }
    }
  };
  walk(join(here, 'game'));
  check('zero network requests in game/', bad.length === 0);
  if (bad.length > 0) console.log('  bad files:', bad);
}
// 19. game/ stays inside the gate caps (993 entries, 48 MiB, index.html <= 1 MiB).
{
  let entries = 0;
  let bytes = 0;
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      entries += 1;
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else bytes += statSync(p).size;
    }
  };
  walk(join(here, 'game'));
  check('game/ within caps', entries <= 993 && bytes <= 48 * 1024 * 1024);
  const indexBytes = statSync(join(here, 'game', 'index.html')).size;
  check('index.html <= 1 MiB', indexBytes <= 1024 * 1024);
  console.log(`  game/: ${entries} entries, ${bytes} bytes`);
}
// 20. shots.json names the four staged scenes the game stages.
{
  const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
  const names = shots.map((s) => s.name);
  check('shots.json has 4 scenes', shots.length === 4);
  check('shots are cover/title/cockpit/win', names.join(',') === '1-cover.jpg,2-title.jpg,3-cockpit.jpg,4-win.jpg');
  const t = createTerrain(createRandom(7));
  const f = createFlight(t);
  let staged = true;
  for (const shot of ['cover', 'title', 'cockpit', 'win']) {
    try { stageShot(shot, f, t); } catch { staged = false; }
  }
  check('all four scenes stage without throwing', staged);
}
// 21. main.ts is the starter's hand-in (copies game/ + screenshots/, builds dossier).
{
  const main = readFileSync(join(here, 'main.ts'), 'utf8');
  check('main.ts builds dossier', main.includes('buildDossier') && main.includes("cpSync(join(here, 'game')"));
  const vendor = readFileSync(join(here, 'vendor', 'makefun-game.ts'), 'utf8');
  const kitVendor = readFileSync('/home/hatch/workspace/makefun/best-flight-game-20261219-1200-kit/best-flight-game-20261219-1200-kit/starter/vendor/makefun-game.ts', 'utf8');
  check('vendor/makefun-game.ts byte-identical to kit', vendor === kitVendor);
}
// 22. Entry point runs: main.ts writes out/ with dossier.json.
{
  let ran = false;
  let errText = '';
  try {
    execSync('rm -rf out && mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts', { cwd: here, stdio: 'pipe' });
    ran = true;
  } catch (err) {
    errText = String(err.stderr || err.stdout || err.message).slice(0, 300);
  }
  const dossier = existsSync(join(here, 'out', 'dossier.json'));
  const dossierBytes = dossier ? statSync(join(here, 'out', 'dossier.json')).size : 0;
  check('main.ts writes dossier.json', ran && dossier && dossierBytes > 0 && dossierBytes <= 1572864);
  if (!ran) console.log(`  main.ts failed: ${errText}`);
  console.log(`  dossier.json: ${dossierBytes} bytes`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
