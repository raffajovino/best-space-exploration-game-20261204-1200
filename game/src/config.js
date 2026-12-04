// Every tuning number, colour and piece of world data in one place. The game draws a
// 1280x480 logical field: a top HUD bar, the space view on the left and the discovery log
// plus minimap panel on the right. The world itself is a 2600x1600 star system that the
// camera follows the ship through; the minimap shows the whole system at a glance.

export const FIELD = { width: 1280, height: 480 };
export const HUD_HEIGHT = 46;
export const LOG_X = 936;
export const LOG_WIDTH = FIELD.width - LOG_X;
export const WORLD = { width: 2600, height: 1600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The seed every demo screenshot and every fresh world starts from, so a layout is repeatable. */
export const DEFAULT_SEED = 20261204;

export const SHIP = {
  radius: 11,
  thrustAccel: 300,
  turnSpeed: 3.4,
  brakeAccel: 240,
  maxSpeed: 320,
  invulnerable: 1.2,
};

export const FUEL = { max: 100, thrustDrain: 5.5, brakeDrain: 2.5, dockRate: 30, scoopRate: 10 };
export const HULL = { max: 100, asteroidHit: 12, planetBump: 6, dockRepair: 6 };
export const GRAVITY = { strength: 42000, maxAccel: 26 };

export const SCAN = { time: 1.6, mineTime: 1.2, beaconRange: 46, dockRange: 52, scoopRange: 44 };
export const STAR = { x: 1300, y: 800, radius: 64, name: 'Veyl' };

/**
 * The six planets of the Veyl system. Every name is invented for this game. `orbit` is the
 * radius of the circular orbit around the star; `startAngle` is where the planet sits when
 * a fresh world begins. `discovery` is the log line a scan writes; `bonus` is what else the
 * scan pays out.
 */
export const PLANETS = [
  {
    id: 'thessa', name: 'Thessa', orbit: 180, size: 20, startAngle: 2.4,
    colors: ['#cfeaff', '#7fb6e8', '#3d6f9e'], atmosphere: '#9fd0ff',
    kind: 'Ice world', data: 40, bonus: { alloy: 12, credits: 0 },
    discovery: 'Cryo vents under blue ice, liquid water below',
  },
  {
    id: 'mirell', name: 'Mirell', orbit: 300, size: 24, startAngle: 0.6,
    colors: ['#8fe8d8', '#2fa08c', '#14655a'], atmosphere: '#6fe8c8',
    kind: 'Ocean world', data: 55, bonus: { alloy: 0, credits: 120 },
    discovery: 'Shallow seas, microbial mats along the shore',
  },
  {
    id: 'kargoth', name: 'Kargoth', orbit: 430, size: 22, startAngle: 4.1,
    colors: ['#ffb08a', '#d95f2e', '#7a2a12'], atmosphere: '#ff9a5c',
    kind: 'Volcanic world', data: 65, bonus: { alloy: 25, credits: 0 },
    discovery: 'Magma rivers, rare-metal veins near the caldera',
  },
  {
    id: 'sable', name: 'Sable', orbit: 560, size: 26, startAngle: 5.5,
    colors: ['#f2d49a', '#c99a4e', '#8a6428'], atmosphere: '#e8c88a',
    kind: 'Desert world', data: 70, bonus: { alloy: 0, credits: 200 },
    discovery: 'Buried ruins under the dunes, an old signal',
  },
  {
    id: 'yllara', name: 'Yllara', orbit: 700, size: 44, startAngle: 1.9,
    colors: ['#d9b8ff', '#8a5fd0', '#4a2a7a'], atmosphere: '#b98aff',
    kind: 'Gas giant', data: 80, bonus: { alloy: 0, credits: 0, helium: 30 },
    discovery: 'Helium-3 clouds — scoopable from low orbit',
  },
  {
    id: 'vonn', name: 'Vonn', orbit: 840, size: 15, startAngle: 3.3,
    colors: ['#d8d8d8', '#9a9a9a', '#5c5c5c'], atmosphere: '#b8b8b8',
    kind: 'Cratered rock', data: 45, bonus: { alloy: 10, credits: 0 },
    discovery: 'Impact glass fields, an old beacon mount',
  },
];

/** What scanning the star itself pays: the seventh charted body. */
export const STAR_SCAN = {
  name: 'Veyl', kind: 'G-type star', data: 50, bonus: { alloy: 0, credits: 100 },
  discovery: 'Flare cycle mapped, corona stable for approach',
};

export const STATIONS = [
  {
    id: 'halcyon', name: 'Waystation Halcyon', x: 700, y: 420, radius: 26,
    blurb: 'Fuel and hull service, free for survey ships',
  },
  {
    id: 'arkvonn', name: 'Derelict Ark Vonn', x: 2100, y: 300, radius: 30,
    blurb: 'Abandoned colony ark, crew logs still aboard',
    firstDockData: 30,
  },
];

export const BEACONS = [
  { id: 'vy1', name: 'Beacon VY-1 “Lantern”', x: 1080, y: 1180 },
  { id: 'vy2', name: 'Beacon VY-2 “Drifter”', x: 2050, y: 1250 },
  { id: 'vy3', name: 'Beacon VY-3 “Quiet”', x: 380, y: 1330 },
];

export const BELT = { orbit: 490, width: 30, count: 26, minSize: 6, maxSize: 16 };

export const PALETTE = {
  backdrop: '#04060f',
  spaceTop: '#070b1d',
  spaceBottom: '#03040a',
  hud: 'rgba(5, 10, 24, 0.86)',
  panel: 'rgba(7, 13, 30, 0.88)',
  panelEdge: '#233258',
  text: '#eef2fa',
  muted: '#93a1bd',
  dim: '#5f6d8c',
  gold: '#f2c94c',
  cyan: '#6fe8e0',
  green: '#7ddc8a',
  red: '#ff6b5e',
  orange: '#ff9a3c',
  fuel: '#ffb347',
  hull: '#7ddc8a',
  ship: '#dfe8f5',
  waypoint: '#6fe8e0',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'kestrel-deep.best';

/** How many log lines the side panel shows; older lines scroll out of view. */
export const LOG_VISIBLE = 10;
