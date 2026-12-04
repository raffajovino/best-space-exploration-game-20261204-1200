// Scanning, mining and beacon recovery: the work that turns flying into charting. A scan
// takes time and answers with a radar ring; finishing one charts the body, pays Data and a
// bonus, and writes the discovery into the log. Mining cracks a nearby asteroid for alloy.
// Beacons are recovered on touch. All of it works on the world's state, so the demo scenes
// reach the same results through these same functions.

import { SCAN, STAR, STAR_SCAN } from './config.js';
import { circlesTouch, distance } from './physics.js';
import { KIND_BEACON, KIND_CHART, KIND_RESOURCE } from './log.js';

export const SCAN_EVENT_CHARTED = 1;
export const SCAN_EVENT_MINED = 2;
export const SCAN_EVENT_BEACON = 4;
export const SCAN_EVENT_STARTED = 8;

/** How far the ship must be from a planet's centre to scan it. */
export function scanRangeOf(body) {
  return body.size + 130;
}

/** The nearest body the ship can scan right now, or null. */
export function nearestScannable(state) {
  const ship = state.ship;
  for (const planet of state.planets) {
    if (planet.charted) continue;
    if (distance(ship.x, ship.y, planet.x, planet.y) < scanRangeOf(planet)) {
      return { kind: 'planet', target: planet };
    }
  }
  if (state.chartedStar !== true && distance(ship.x, ship.y, STAR.x, STAR.y) < STAR.radius + 150) {
    return { kind: 'star', target: null };
  }
  return null;
}

/** The nearest unmined asteroid in mining reach, or null. */
export function nearestMineable(state) {
  const ship = state.ship;
  for (const asteroid of state.asteroids) {
    if (asteroid.mined) continue;
    if (distance(ship.x, ship.y, asteroid.x, asteroid.y) < 110) return asteroid;
  }
  return null;
}

/** Begin a scan or a mine, if one is in reach and nothing is already running. */
export function requestAction(state, log) {
  if (state.scan.active || state.mine.active) return 0;
  const scannable = nearestScannable(state);
  if (scannable) {
    state.scan.active = true;
    state.scan.kind = scannable.kind;
    state.scan.target = scannable.target;
    state.scan.progress = 0;
    state.scan.duration = SCAN.time;
    const name = scannable.kind === 'star' ? STAR.name : scannable.target.name;
    log.add(`Scanning ${name}…`, 'info', state.elapsed);
    return SCAN_EVENT_STARTED;
  }
  const asteroid = nearestMineable(state);
  if (asteroid) {
    state.mine.active = true;
    state.mine.asteroid = asteroid;
    state.mine.progress = 0;
    state.mine.duration = SCAN.mineTime;
    return SCAN_EVENT_STARTED;
  }
  return 0;
}

/** Finish a scan: chart the body, pay Data and its bonus, and log the discovery. */
export function completeScan(state, kind, target, log) {
  if (kind === 'star') {
    state.chartedStar = true;
    state.charted += 1;
    state.data += STAR_SCAN.data;
    state.credits += STAR_SCAN.bonus.credits;
    log.add(
      `${STAR.name} charted: ${STAR_SCAN.discovery} — +${STAR_SCAN.data} Data`,
      KIND_CHART, state.elapsed,
    );
    return;
  }
  if (target.charted) return;
  target.charted = true;
  state.charted += 1;
  state.data += target.data;
  let bonusText = '';
  if (target.bonus.alloy) {
    state.alloy += target.bonus.alloy;
    bonusText += `, +${target.bonus.alloy} Alloy`;
  }
  if (target.bonus.helium) {
    state.helium += target.bonus.helium;
    bonusText += `, +${target.bonus.helium} He-3`;
  }
  if (target.bonus.credits) {
    state.credits += target.bonus.credits;
    bonusText += `, +${target.bonus.credits} Cr`;
  }
  log.add(
    `${target.name} charted: ${target.discovery} — +${target.data} Data${bonusText}`,
    KIND_CHART, state.elapsed,
  );
}

/** Recover one lost beacon: Data, credits and a log line. */
export function collectBeacon(state, beacon, log) {
  if (beacon.found) return;
  beacon.found = true;
  state.beaconsFound += 1;
  state.data += 60;
  state.credits += 150;
  log.add(`${beacon.name} recovered — +60 Data, +150 Cr`, KIND_BEACON, state.elapsed);
}

/**
 * Advance any scan or mine in progress. Mining pays alloy when it finishes; a scan pays
 * through completeScan. Beacons are picked up on touch, no key press needed. `random` is
 * the world's seeded generator, so mining stays deterministic.
 */
export function updateScan(state, dt, log, spawnParticle, random) {
  let events = 0;
  if (state.scan.active) {
    state.scan.progress += dt / state.scan.duration;
    if (state.scan.progress >= 1) {
      state.scan.active = false;
      completeScan(state, state.scan.kind, state.scan.target, log);
      events |= SCAN_EVENT_CHARTED;
    }
  }
  if (state.mine.active) {
    const asteroid = state.mine.asteroid;
    state.mine.progress += dt / state.mine.duration;
    if (random() < 0.4 && spawnParticle) {
      spawnParticle(
        asteroid.x, asteroid.y,
        (random() - 0.5) * 120, (random() - 0.5) * 120,
        0.5, 2, '#f2c94c',
      );
    }
    if (state.mine.progress >= 1) {
      state.mine.active = false;
      asteroid.mined = true;
      const alloy = 8 + Math.floor(random() * 9);
      state.alloy += alloy;
      log.add(`Asteroid mined — +${alloy} Alloy`, KIND_RESOURCE, state.elapsed);
      events |= SCAN_EVENT_MINED;
    }
  }
  for (const beacon of state.beacons) {
    if (beacon.found) continue;
    if (circlesTouch(state.ship.x, state.ship.y, state.ship.radius, beacon.x, beacon.y, SCAN.beaconRange)) {
      collectBeacon(state, beacon, log);
      events |= SCAN_EVENT_BEACON;
    }
  }
  return events;
}
