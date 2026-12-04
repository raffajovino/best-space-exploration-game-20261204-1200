// The demo scenes behind ?demo=title|explore|scan|victory. Each one plays the real rules
// forward from a fresh world — the ship flies with the same autopilot the click-to-move
// control uses, scans complete through the same scan code, and the victory scene reaches
// its state through the same award functions — so the frame is what a real game looks
// like, and the same seed always gives the same frame. A placement fallback keeps a scene
// from stalling if the autopilot overshoots: the ship is set down near its target with
// zero speed, a valid state the game itself could be in.

import { DEFAULT_SEED, STAR, STEP } from './config.js';
import { computeAutopilot, distance, planRoute } from './physics.js';
import { collectBeacon, completeScan, requestAction, updateScan } from './scan.js';
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY } from './render.js';

/** One fixed step of world plus scan, the same pair the live loop runs. */
function stepWorld(ctx, steering) {
  ctx.world.step(STEP, steering, ctx.log);
  updateScan(ctx.world.state, STEP, ctx.log, ctx.world.spawnParticle, ctx.random);
}

function idleSteering() {
  return { thrust: false, brake: false, turn: 0 };
}

function holdSteering() {
  return { thrust: false, brake: true, turn: 0 };
}

/**
 * Fly to a moving target (a function returning {x, y}) until closer than `stopDist`,
 * or the time budget runs out. The route is planned once, with a fixed detour around
 * the star when the direct line would cross it; only the last leg follows the live
 * target. Returns true when the ship arrived.
 */
function flyTo(ctx, getTarget, maxSeconds, stopDist) {
  const state = ctx.world.state;
  const first = getTarget(state);
  const legs = planRoute(state.ship.x, state.ship.y, first.x, first.y);
  let leg = 0;
  const limit = Math.floor(maxSeconds / STEP);
  for (let index = 0; index < limit; index += 1) {
    const lastLeg = leg === legs.length - 1;
    const target = lastLeg ? getTarget(state) : legs[leg];
    const targetDist = distance(state.ship.x, state.ship.y, target.x, target.y);
    // An intermediate leg is passed, not stopped at: the ship's turning circle at
    // speed is wider than a tight ring around the point, so a leg counts once the ship
    // is inside 220 px of it — otherwise it would circle the point forever, burning fuel.
    if (!lastLeg && targetDist < 220) {
      leg += 1;
      continue;
    }
    if (lastLeg && targetDist < stopDist) return true;
    if (state.fuel <= 0 && !state.docked && !state.scooping) return false;
    stepWorld(ctx, computeAutopilot(state.ship, target.x, target.y, lastLeg));
    if (state.over) return false;
  }
  // Fallback: set the ship down just outside the target, at rest, on the side away from
  // the star, and fly the last stretch.
  const target = getTarget(state);
  const awayX = target.x - STAR.x;
  const awayY = target.y - STAR.y;
  const awayLen = Math.hypot(awayX, awayY) || 1;
  state.ship.x = target.x + (awayX / awayLen) * 170;
  state.ship.y = target.y + (awayY / awayLen) * 170;
  state.ship.vx = 0;
  state.ship.vy = 0;
  state.ship.angle = Math.atan2(-awayY, -awayX);
  for (let index = 0; index < Math.floor(15 / STEP); index += 1) {
    const now = getTarget(state);
    if (distance(state.ship.x, state.ship.y, now.x, now.y) < stopDist) return true;
    stepWorld(ctx, computeAutopilot(state.ship, now.x, now.y, true));
    if (state.over) return false;
  }
  return distance(state.ship.x, state.ship.y, target.x, target.y) < stopDist + 60;
}

/** Fly to a planet and scan it for real, waiting until the scan completes. */
function flyToAndScan(ctx, planetId) {
  const state = ctx.world.state;
  const planet = state.planets.find((candidate) => candidate.id === planetId);
  if (!planet) return false;
  if (!flyTo(ctx, () => ({ x: planet.x, y: planet.y }), 90, planet.size + 110)) return false;
  requestAction(state, ctx.log);
  for (let index = 0; index < Math.floor(6 / STEP); index += 1) {
    if (!state.scan.active) break;
    stepWorld(ctx, holdSteering());
  }
  if (!planet.charted) return false;
  // Back away from the planet's path before the next flight: a ship parked ahead of
  // a moving world gets run over by it.
  const awayX = planet.x - STAR.x;
  const awayY = planet.y - STAR.y;
  const awayLen = Math.hypot(awayX, awayY) || 1;
  flyTo(ctx, () => ({
    x: planet.x + (awayX / awayLen) * 200,
    y: planet.y + (awayY / awayLen) * 200,
  }), 10, 60);
  return true;
}

/** Dock at Halcyon the honest way: fly in slow, then hold still until the dock catches. */
function dockAtHalcyon(ctx) {
  const state = ctx.world.state;
  const station = state.stations.find((candidate) => candidate.id === 'halcyon');
  if (!station) return;
  flyTo(ctx, () => ({ x: station.x, y: station.y }), 25, 44);
  for (let index = 0; index < Math.floor(6 / STEP); index += 1) {
    if (state.docked) return;
    stepWorld(ctx, holdSteering());
  }
  // Fallback: park beside the station at rest and let the dock catch.
  state.ship.x = station.x + 30;
  state.ship.y = station.y;
  state.ship.vx = 0;
  state.ship.vy = 0;
  for (let index = 0; index < Math.floor(3 / STEP); index += 1) {
    if (state.docked) return;
    stepWorld(ctx, holdSteering());
  }
}

function launchLog(ctx) {
  ctx.log.add('Kestrel launched — survey of Veyl begins', 'info', 0);
}

/**
 * Set the game to the named demo scene and return the screen to draw over it.
 * `ctx` is { world, log, random }.
 */
export function stageDemo(name, ctx) {
  const world = ctx.world;
  const state = world.state;
  world.reset();
  ctx.log.entries.length = 0;

  if (name === 'victory') {
    launchLog(ctx);
    for (const planet of state.planets) completeScan(state, 'planet', planet, ctx.log);
    completeScan(state, 'star', null, ctx.log);
    for (const beacon of state.beacons) collectBeacon(state, beacon, ctx.log);
    const thessa = state.planets.find((planet) => planet.id === 'thessa');
    state.ship.x = thessa.x - 130;
    state.ship.y = thessa.y + 40;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = 0.3;
    state.fuel = 62;
    state.hull = 88;
    state.elapsed = 754;
    state.won = true;
    for (let index = 0; index < Math.floor(1.5 / STEP); index += 1) {
      stepWorld(ctx, idleSteering());
    }
    return { screen: SCREEN_VICTORY };
  }

  if (name === 'scan') {
    launchLog(ctx);
    dockAtHalcyon(ctx);
    flyToAndScan(ctx, 'mirell');
    const kargoth = state.planets.find((planet) => planet.id === 'kargoth');
    flyTo(ctx, () => ({ x: kargoth.x, y: kargoth.y }), 90, kargoth.size + 110);
    requestAction(state, ctx.log);
    // Advance the scan to about three fifths, so the radar ring is wide open.
    for (let index = 0; index < Math.floor(0.95 / STEP); index += 1) {
      if (!state.scan.active) break;
      stepWorld(ctx, holdSteering());
    }
    return { screen: SCREEN_PLAY };
  }

  if (name === 'explore') {
    launchLog(ctx);
    dockAtHalcyon(ctx);
    flyToAndScan(ctx, 'mirell');
    const thessa = state.planets.find((planet) => planet.id === 'thessa');
    flyTo(ctx, () => ({ x: thessa.x, y: thessa.y }), 90, thessa.size + 60);
    const waypoint = { x: thessa.x + 110, y: thessa.y - 80 };
    state.waypoint = {
      ...waypoint,
      legs: planRoute(state.ship.x, state.ship.y, waypoint.x, waypoint.y),
      leg: 0,
    };
    return { screen: SCREEN_PLAY };
  }

  // Title: a few seconds of the living system behind the briefing panel.
  ctx.log.add('Expedition brief received — chart the Veyl system', 'info', 0);
  ctx.log.add('Kestrel arrived at Veyl — survey begins at dawn', 'info', 0);
  for (let index = 0; index < Math.floor(8 / STEP); index += 1) {
    stepWorld(ctx, idleSteering());
  }
  return { screen: SCREEN_TITLE };
}

export { DEFAULT_SEED };
