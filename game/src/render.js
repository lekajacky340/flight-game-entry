// Drawing only: the flight state and the current screen in, pixels out.
// The 1280x720 playfield is scaled to fit the window and centred. The world
// is a pseudo-3D chase view: the valley is drawn as depth slices projected
// from the plane's nose, rings and the runway are projected the same way,
// and the plane itself is drawn big in the foreground with a lit instrument
// panel along the bottom. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.
import { FIELD, FONT, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

/** Camera: metres of focal length, and where the horizon sits in the field. */
const FOCAL = 520;
const HORIZON_Y = 296;
/** How far ahead the valley is drawn (metres). */
const VIEW_DEPTH = 1100;
const SLICE_STEP = 32;

function hexRgb(hex) {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function mix(a, b, t) {
  const ca = hexRgb(a);
  const cb = hexRgb(b);
  return `rgb(${Math.round(ca[0] + (cb[0] - ca[0]) * t)},${Math.round(ca[1] + (cb[1] - ca[1]) * t)},${Math.round(ca[2] + (cb[2] - ca[2]) * t)})`;
}

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, terrain) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const altLabel = cachedLabel('ALT ');
  const spdLabel = cachedLabel('SPD ');
  const hdgLabel = cachedLabel('HDG ');
  const scoreLabel = cachedLabel('SCORE ');
  const ringLabel = cachedLabel('RING ');
  const fuelLabel = cachedLabel('FUEL ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    // A soft dark halo keeps light text readable against the bright sky.
    context.shadowColor = 'rgba(10, 12, 18, 0.6)';
    context.shadowBlur = 5;
    context.shadowOffsetY = 2;
    context.fillText(value, x, y);
    context.shadowBlur = 0;
    context.shadowOffsetY = 0;
  }

  /** Project a world point (s, x, alt) to field coordinates from the camera. */
  function project(state, s, x, alt) {
    const d = Math.max(10, s - state.s);
    const scale = FOCAL / d;
    return {
      x: FIELD.width / 2 + (x - state.x) * scale,
      y: HORIZON_Y - (alt - (state.alt + 4)) * scale,
      scale,
      d,
    };
  }

  function drawSky(state) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.42, PALETTE.skyMid);
    grad.addColorStop(0.62, PALETTE.skyLow);
    grad.addColorStop(1, PALETTE.floorDry);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Low sun, upper right.
    context.fillStyle = PALETTE.sunGlow;
    context.beginPath();
    context.arc(1040, 150, 74, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1040, 150, 40, 0, Math.PI * 2);
    context.fill();
    // A few flat evening clouds, drifting slowly with distance down the course.
    context.fillStyle = 'rgba(255, 244, 224, 0.5)';
    const clouds = [[300, 92, 90], [720, 58, 120], [1120, 118, 80]];
    for (const [cx, cy, w] of clouds) {
      const x = ((cx - state.s * 0.05) % 1500 + 1500) % 1500 - 110;
      context.beginPath();
      context.ellipse(x, cy, w, w * 0.22, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Two far ridge silhouettes, parallaxed by how far down the course we are. */
  function drawRidges(state) {
    const layers = [
      { amp: 46, base: 268, color: PALETTE.ridgeFar, shift: 0.012 },
      { amp: 62, base: 300, color: PALETTE.ridgeNear, shift: 0.03 },
    ];
    for (const layer of layers) {
      context.fillStyle = layer.color;
      context.beginPath();
      context.moveTo(0, FIELD.height);
      const offset = state.s * layer.shift;
      for (let x = 0; x <= FIELD.width; x += 32) {
        const y = layer.base
          + Math.sin((x + offset) * 0.006) * layer.amp
          + Math.sin((x + offset) * 0.017 + 2) * layer.amp * 0.35;
        context.lineTo(x, y);
      }
      context.lineTo(FIELD.width, FIELD.height);
      context.closePath();
      context.fill();
    }
  }

  function quad(points, fill) {
    context.fillStyle = fill;
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
    context.fill();
  }

  /** The valley floor, walls and river, drawn far to near in depth slices. */
  function drawValley(state) {
    const slices = [];
    for (let d = VIEW_DEPTH; d >= 25; d -= SLICE_STEP) {
      const s = state.s + d;
      const centre = terrain.centre(s);
      const half = terrain.halfWidth(s);
      // The ground under the centreline: the runway plateau flattens it near
      // the strip, so what is drawn is what the flight model flies over.
      const floor = terrain.groundAlt(s, centre);
      const haze = Math.min(0.72, d / VIEW_DEPTH);
      slices.push({
        d,
        leftFloor: project(state, s, centre - half, floor),
        rightFloor: project(state, s, centre + half, floor),
        leftTop: project(state, s, centre - half - 130, floor + 105),
        rightTop: project(state, s, centre + half + 130, floor + 105),
        riverL: project(state, s, centre - 10, floor + 0.6),
        riverR: project(state, s, centre + 10, floor + 0.6),
        floorColor: mix(PALETTE.floorGrass, PALETTE.skyLow, haze),
        wallColor: mix(PALETTE.wallRock, PALETTE.skyLow, haze),
        wallShade: mix(PALETTE.wallShade, PALETTE.skyLow, haze),
        riverColor: mix(PALETTE.river, PALETTE.skyLow, haze * 0.7),
      });
    }
    for (let i = 0; i + 1 < slices.length; i += 1) {
      const far = slices[i];
      const near = slices[i + 1];
      quad([far.leftTop, far.leftFloor, near.leftFloor, near.leftTop], far.wallShade);
      quad([far.rightFloor, far.rightTop, near.rightTop, near.rightFloor], far.wallColor);
      quad([far.leftFloor, far.rightFloor, near.rightFloor, near.leftFloor], far.floorColor);
      quad([far.riverL, far.riverR, near.riverR, near.riverL], far.riverColor);
    }
    // A soft depth gradient over the valley floor: near ground a touch
    // darker, which reads as distance and softens the slice seams.
    const shade = context.createLinearGradient(0, HORIZON_Y, 0, FIELD.height);
    shade.addColorStop(0, 'rgba(24, 18, 10, 0)');
    shade.addColorStop(1, 'rgba(24, 18, 10, 0.20)');
    context.fillStyle = shade;
    context.fillRect(0, HORIZON_Y, FIELD.width, FIELD.height - HORIZON_Y);
  }

  function drawRings(state) {
    for (const ring of terrain.rings) {
      const d = ring.s - state.s;
      if (d < 12 || d > VIEW_DEPTH) continue;
      const p = project(state, ring.s, ring.x, ring.alt);
      const rx = ring.radius * p.scale;
      const ry = rx * 0.72;
      const passed = ring.state === 'hit-centre' || ring.state === 'hit-edge';
      const missed = ring.state === 'missed';
      const glow = missed ? PALETTE.ringMissed : passed ? PALETTE.good : PALETTE.ringGlow;
      const core = missed ? PALETTE.ringMissed : PALETTE.ringCore;
      context.save();
      context.shadowColor = glow;
      context.shadowBlur = missed ? 0 : 22;
      context.strokeStyle = glow;
      context.lineWidth = Math.max(3, rx * 0.16);
      context.beginPath();
      context.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.shadowBlur = 0;
      context.strokeStyle = core;
      context.lineWidth = Math.max(1.5, rx * 0.05);
      context.beginPath();
      context.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      if (!missed && !passed) {
        text(`R${ring.index + 1}`, p.x, p.y - ry - 10, Math.max(14, rx * 0.28), PALETTE.text, 'center');
      }
    }
  }

  function drawRunway(state) {
    const runway = terrain.runway;
    if (runway.end - state.s < 10 || runway.start - state.s > VIEW_DEPTH) return;
    const s0 = Math.max(runway.start, state.s + 12);
    const s1 = runway.end;
    const a = project(state, s0, runway.x - runway.width / 2, runway.alt + 0.6);
    const b = project(state, s0, runway.x + runway.width / 2, runway.alt + 0.6);
    const c = project(state, s1, runway.x + runway.width / 2, runway.alt + 0.6);
    const d2 = project(state, s1, runway.x - runway.width / 2, runway.alt + 0.6);
    quad([a, b, c, d2], PALETTE.runway);
    // Centreline dashes.
    context.fillStyle = PALETTE.runwayMark;
    for (let s = s0 + 40; s < s1; s += 90) {
      const p1 = project(state, s, runway.x - 1.2, runway.alt + 0.8);
      const p2 = project(state, s + 34, runway.x + 1.2, runway.alt + 0.8);
      context.fillRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x) + 2, Math.abs(p2.y - p1.y) + 2);
    }
    // Threshold bars and edge lights at the near end.
    const t1 = project(state, s0, runway.x - runway.width / 2 + 2, runway.alt + 0.8);
    const t2 = project(state, s0, runway.x + runway.width / 2 - 2, runway.alt + 0.8);
    context.fillStyle = PALETTE.runwayMark;
    context.fillRect(t1.x, Math.min(t1.y, t2.y) - 3, t2.x - t1.x, 6);
    context.fillStyle = PALETTE.runwayLight;
    for (const side of [-1, 1]) {
      const lp = project(state, s0, runway.x + side * (runway.width / 2 + 2), runway.alt + 1);
      context.beginPath();
      context.arc(lp.x, lp.y, 4, 0, Math.PI * 2);
      context.fill();
    }
    text('RWY 36', (a.x + b.x) / 2, a.y - 16, 20, PALETTE.text, 'center');
  }

  /** The plane, chase view, banking with the stick and pitching with climb. */
  function drawPlane(state, scale = 1, yShift = 0) {
    const cx = FIELD.width / 2;
    const cy = 452 - state.pitch * 38 + yShift;
    const w = 168 * scale;
    const h = 92 * scale;
    context.save();
    context.translate(cx, cy);
    context.rotate(state.bank * 0.28);
    context.scale(scale, scale);
    // Prop blur: two translucent discs, spinning with elapsed time.
    const spin = state.elapsed * 9;
    context.save();
    context.translate(0, -6);
    context.rotate(spin % Math.PI);
    context.fillStyle = 'rgba(220, 230, 235, 0.28)';
    context.beginPath();
    context.ellipse(0, 0, 10, 52, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Tail fin.
    context.fillStyle = PALETTE.planeTeal;
    context.beginPath();
    context.moveTo(-16, 26);
    context.lineTo(-30, 58);
    context.lineTo(-6, 52);
    context.closePath();
    context.fill();
    // Wings: cream, swept slightly back, with teal tips.
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.moveTo(-84, 6);
    context.lineTo(84, 6);
    context.lineTo(66, 26);
    context.lineTo(-66, 26);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.planeTeal;
    context.fillRect(-84, 6, 16, 16);
    context.fillRect(68, 6, 16, 16);
    // Fuselage: sunset orange, tapering to the nose.
    context.fillStyle = PALETTE.planeBody;
    context.beginPath();
    context.moveTo(-14, -46);
    context.lineTo(14, -46);
    context.lineTo(20, 34);
    context.lineTo(10, 52);
    context.lineTo(-10, 52);
    context.lineTo(-20, 34);
    context.closePath();
    context.fill();
    // Cream cheatline and teal stripe down the fuselage.
    context.fillStyle = PALETTE.planeCream;
    context.fillRect(-14, -18, 28, 7);
    context.fillStyle = PALETTE.planeTeal;
    context.fillRect(-3, -46, 6, 98);
    // Cockpit glass.
    context.fillStyle = PALETTE.planeGlass;
    context.beginPath();
    context.ellipse(0, -30, 9, 13, 0, 0, Math.PI * 2);
    context.fill();
    // Spinner.
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.arc(0, -6, 7, 0, Math.PI * 2);
    context.fill();
    context.restore();
    return { w, h };
  }

  /** One round gauge: face, ticks, needle, label and digital value. */
  function drawGauge(cx, cy, r, label, value, frac, danger) {
    context.save();
    context.shadowColor = PALETTE.gaugeGlow;
    context.shadowBlur = danger ? 16 : 8;
    context.fillStyle = PALETTE.gaugeFace;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.strokeStyle = '#8a6d3b';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(cx, cy, r - 4, 0, Math.PI * 2);
    context.stroke();
    // Ticks.
    context.strokeStyle = '#5a5142';
    context.lineWidth = 2;
    for (let i = 0; i <= 10; i += 1) {
      const a = (-210 + i * 24) * (Math.PI / 180);
      const x1 = cx + Math.cos(a) * (r - 4);
      const y1 = cy + Math.sin(a) * (r - 4);
      const x2 = cx + Math.cos(a) * (r - 12);
      const y2 = cy + Math.sin(a) * (r - 12);
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    // Needle.
    const angle = (-210 + Math.max(0, Math.min(1, frac)) * 240) * (Math.PI / 180);
    context.strokeStyle = danger ? PALETTE.danger : PALETTE.gaugeNeedle;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(cx, cy);
    context.lineTo(cx + Math.cos(angle) * (r - 14), cy + Math.sin(angle) * (r - 14));
    context.stroke();
    context.fillStyle = '#2a2a2a';
    context.beginPath();
    context.arc(cx, cy, 5, 0, Math.PI * 2);
    context.fill();
    text(label, cx, cy + r + 16, 17, PALETTE.text, 'center');
    text(value, cx, cy + r + 34, 18, danger ? PALETTE.danger : PALETTE.text, 'center');
  }

  /** The lit instrument panel along the bottom, with the big HUD numbers. */
  function drawInstruments(state, heading, big) {
    const panelH = big ? 300 : 148;
    const panelY = FIELD.height - panelH;
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, panelY, FIELD.width, panelH);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, panelY, FIELD.width, 3);
    const r = big ? 82 : 40;
    const cy = panelY + (big ? 118 : 56);
    const gap = big ? 300 : 210;
    const cx0 = FIELD.width / 2 - gap * 1.5;
    const altFt = Math.round(state.alt * 3.281);
    const spdKt = Math.round(state.speed * 1.944);
    drawGauge(cx0, cy, r, 'ALT ft', String(altFt), Math.min(1, state.alt / 220), state.alt < 45);
    drawGauge(cx0 + gap, cy, r, 'SPD kt', String(spdKt), Math.min(1, state.speed / 90), state.stalled);
    drawGauge(cx0 + gap * 2, cy, r, 'HDG', String(heading).padStart(3, '0'), heading / 360, false);
    drawGauge(cx0 + gap * 3, cy, r, 'FUEL', `${Math.round(state.fuel)}`, state.fuel / 100, state.fuel < 25);
    if (big) {
      // Flaps + throttle readouts below the gauges in cockpit close-up.
      text(`THR ${Math.round(state.throttle * 100)}%`, FIELD.width / 2 - gap * 1.5, panelY + 276, 22, PALETTE.text, 'left');
      text(state.flaps ? 'FLAPS DOWN' : 'FLAPS UP', FIELD.width / 2 + gap * 0.5, panelY + 276, 22, state.flaps ? PALETTE.good : PALETTE.muted, 'left');
    }
    // Throttle bar across the panel top.
    context.fillStyle = '#10131a';
    context.fillRect(24, panelY + 14, 220, 12);
    context.fillStyle = PALETTE.planeTeal;
    context.fillRect(24, panelY + 14, 220 * state.throttle, 12);
    text(`THR ${Math.round(state.throttle * 100)}%`, 252, panelY + 25, 15, PALETTE.muted, 'left');
  }

  function drawHud(state, heading) {
    const altFt = Math.round(state.alt * 3.281);
    const spdKt = Math.round(state.speed * 1.944);
    const next = terrain.rings.find((ring) => ring.state === 'pending' && ring.s > state.s);
    context.textBaseline = 'top';
    text(altLabel(altFt), 24, 18, 34, PALETTE.text, 'left');
    text('FT', 24 + 34 * String(altFt).length * 0.62 + 90, 26, 18, PALETTE.muted, 'left');
    text(spdLabel(spdKt), 24, 58, 34, PALETTE.text, 'left');
    text('KT', 24 + 34 * String(spdKt).length * 0.62 + 90, 66, 18, PALETTE.muted, 'left');
    text(hdgLabel(String(heading).padStart(3, '0')), 24, 98, 34, PALETTE.text, 'left');
    const vs = Math.abs(state.vspeed) < 0.05 ? 0 : state.vspeed;
    text(`V/S ${vs >= 0 ? '+' : ''}${vs.toFixed(1)} m/s`, 24, 138, 24, vs < -7 ? PALETTE.danger : PALETTE.muted, 'left');
    text(scoreLabel(state.score), FIELD.width - 24, 18, 34, PALETTE.text, 'right');
    text(ringLabel(`${state.ringsHit}/${terrain.rings.length}`), FIELD.width - 24, 58, 26, PALETTE.text, 'right');
    text(fuelLabel(`${Math.round(state.fuel)}`), FIELD.width - 24, 92, 26, state.fuel < 25 ? PALETTE.danger : PALETTE.text, 'right');
    if (next) {
      const dist = Math.max(0, Math.round(next.s - state.s));
      text(`NEXT RING ${Math.round(dist * 3.281)} FT`, FIELD.width / 2, 18, 24, PALETTE.ringGlow, 'center');
    } else if (state.s < terrain.runway.start) {
      text('RUNWAY AHEAD', FIELD.width / 2, 18, 24, PALETTE.runwayLight, 'center');
    }
    if (state.stalled) text('STALL — NOSE DOWN, ADD POWER', FIELD.width / 2, 150, 26, PALETTE.danger, 'center');
    else if (state.fuel < 25 && !state.over) text('LOW FUEL', FIELD.width / 2, 150, 26, PALETTE.danger, 'center');
  }

  function drawMessage(message, age) {
    if (!message) return;
    const alpha = Math.max(0, 1 - age / 2.2);
    context.save();
    context.globalAlpha = alpha;
    text(message, FIELD.width / 2, 210, 44, PALETTE.ringGlow, 'center');
    context.restore();
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineH = 32;
    const height = 120 + lines.length * lineH + 76;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(16, 19, 26, 0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 52, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * lineH, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 24, PALETTE.ringGlow, 'center');
  }

  const TITLE_LINES = [
    'Fly the canyon. Thread the rings. Land her home.',
    'Steer with ← → or the mouse, climb with ↑ ↓,',
    'throttle with + −, flaps with F. Eight rings, one runway.',
    '',
  ];

  /** Paint one frame: the world, then the HUD, panel or screen over it. */
  function draw(state, screen, best, opts = {}) {
    const heading = opts.heading ?? 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#10131a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state);
    drawRidges(state);
    drawValley(state);
    drawRunway(state);
    drawRings(state);
    if (screen === SCREEN_TITLE) {
      drawPlane(state, 1.15);
      drawInstruments(state, heading, false);
      TITLE_LINES[3] = `Best ${best}`;
      drawPanel('RIDGE RUNNER', TITLE_LINES, 'Press Space or click to fly');
      return;
    }
    drawPlane(state, opts.cockpit ? 0.72 : 1.12, opts.cockpit ? -150 : 0);
    drawInstruments(state, heading, !!opts.cockpit);
    drawHud(state, heading);
    drawMessage(opts.message, opts.messageAge ?? 0);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The valley will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const lines = [
        state.crashCause,
        `Score ${state.score}   Rings ${state.ringsHit}/${terrain.rings.length}`,
        `Best ${best}`,
      ];
      drawPanel('CRASHED', lines, 'Press Space or click to fly again');
    } else if (screen === SCREEN_WIN) {
      const fuelBonus = Math.round(state.fuel) * 5;
      const lines = [
        `Rings ${state.ringsHit}/${terrain.rings.length}   Landing +500   Fuel +${fuelBonus}`,
        `Score ${state.score}`,
        `Best ${best}`,
      ];
      drawPanel('TOUCHDOWN!', lines, 'Press Space or click to fly again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
