// RIDGE RUNNER — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Course layout, in metres. Rings are spaced along the valley; the runway ends the course. */
export const COURSE = {
  length: 9400,
  runwayStart: 9000,
  runwayEnd: 9400,
  runwayWidth: 26,
  ringCount: 8,
  firstRing: 1000,
  ringSpacing: 1000,
  ringRadius: 17,
  ringCentreBonus: 150,
  ringEdgeBonus: 60,
  landingBonus: 500,
  fuelBonusPerUnit: 5,
};

/** The plane: speeds in m/s, altitudes in metres above the valley datum. */
export const PLANE = {
  /** Target speed at throttle 0 and 1 (m/s). */
  minSpeed: 25,
  maxSpeed: 82,
  /** How fast speed chases its target (per second). */
  accel: 0.55,
  /** Lateral speed at full bank (m/s). */
  steerSpeed: 46,
  /** Climb/descent rate at full pitch and cruise speed (m/s). */
  climbRate: 15,
  /** Stall speed, clean and with flaps down (m/s). */
  stallClean: 30,
  stallFlaps: 22,
  /** Sink rate while stalled (m/s). */
  stallSink: 13,
  /** Fuel: units on board, burn per second at full / cruise throttle. */
  fuel: 100,
  burnFull: 0.62,
  burnCruise: 0.30,
  /** Flaps cap the speed and steady a landing approach. */
  flapsMaxSpeed: 46,
  /** Landing window: speed must be inside this band over the runway. */
  landSpeedMin: 24,
  landSpeedMax: 52,
  landLateralMax: 11,
  landHeightMax: 4,
};

/** Valley shape, in metres. */
export const VALLEY = {
  /** Half-width of the flat valley floor. */
  halfWidthBase: 95,
  halfWidthSwing: 38,
  /** How far the centreline meanders. */
  meander: 62,
  /** Floor altitude base and swell. */
  floorBase: 24,
  floorSwing: 16,
  /** Wall rise once past the floor edge. */
  wallSlope: 0.95,
  wallPower: 1.35,
};

export const PALETTE = {
  skyTop: '#1d3a5f',
  skyMid: '#e8927c',
  skyLow: '#f7c873',
  sun: '#ffe9a8',
  sunGlow: 'rgba(255, 214, 130, 0.55)',
  ridgeFar: '#6b7fa3',
  ridgeNear: '#4a5f7d',
  wallRock: '#8a6f5c',
  wallShade: '#6d5647',
  floorGrass: '#5d7d4a',
  floorDry: '#8a7d4e',
  river: '#4f8fb5',
  riverLight: '#8fc3dd',
  ringGlow: '#ffd94d',
  ringCore: '#fff3b0',
  ringMissed: '#8b93a3',
  runway: '#3a3f47',
  runwayMark: '#f2f2e8',
  runwayLight: '#ffcf5c',
  planeBody: '#e8642c',
  planeCream: '#f7ead2',
  planeTeal: '#1f7a6d',
  planeGlass: '#bfe3ee',
  panel: '#20242c',
  panelEdge: '#3a4150',
  gaugeFace: '#f4efe2',
  gaugeNeedle: '#d23b2e',
  gaugeGlow: '#ffd94d',
  text: '#f2ede0',
  muted: '#aab2bd',
  danger: '#ff5a4e',
  good: '#7ddc8a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'ridge-runner.best';
