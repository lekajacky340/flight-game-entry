# flight-game-entry

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/lekajacky340/flight-game-entry/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/lekajacky340/flight-game-entry/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

RIDGE RUNNER is an original canyon ring-flight game, built for make.fun's
best-flight-game-20261219-1200 bounty. Fly a light propeller plane down a
river valley in chase view, thread eight glowing target rings, and land on
the runway at the end of the course. Altitude, speed and heading are on the
HUD and on lit cockpit gauges; fuel and altitude are hard constraints, and
the canyon walls punish low flying.

Each ring is a three-way decision: cut low through the centre for +150,
slip through the edge for +60, or climb around it and lose the points.
A gentle touchdown inside the landing window (speed 24–52 m/s, i.e. 47–101 kt,
aligned, sink under 7 m/s) scores the landing bonus plus what fuel is left;
anything else is a crash.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome. Or open `game/index.html`
directly — the game runs from its own static files with no network request.

Steer with ← → or the mouse, climb with ↑ ↓, throttle with + −, flaps with
F, pause with P, mute with M. Space starts from the title screen.

## Layout

- `game/src/config.js` — constants: course, plane, valley, palette
- `game/src/random.js` — seeded RNG and value noise
- `game/src/terrain.js` — the valley, rings and runway (pure functions of distance)
- `game/src/flight.js` — the flight model: physics, rings, landing, crashes
- `game/src/render.js` — all canvas drawing: chase view, plane, gauges, HUD, screens
- `game/src/audio.js` — synthesized WebAudio effects, no audio files
- `game/src/input.js` — keyboard and pointer input
- `game/src/shots.js` — the staged screenshot scenes (`?shot=`)
- `game/src/main.js` — boot, loop, screens, messages

## Checks

```sh
node test.mjs   # deterministic checks: rules, scoring, landing, winnability, caps
```

The autopilot in `shots.js` flies the whole course and lands (8/8 rings,
score 1795 on seed 7), which is the winnability proof: the game can be
finished by flying it, not only by reading the code.
