// The Veyl system and its rules, with no drawing and no browser in it: the star, its six
// planets on slow orbits, the asteroid belt, the two stations, the three lost beacons, the
// ship and its fuel, hull and cargo, and the particles a flight leaves behind. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens or sound. Scanning and
// mining live in scan.js and work on this same state.

import {
  BEACONS, BELT, FUEL, HULL, LOG_X, PLANETS, SCAN, SHIP, STAR, STATIONS, WORLD,
} from './config.js';
import { range } from './random.js';
import {
  applyGravity, applySteering, bounceOff, circlesTouch, integrateShip,
} from './physics.js';
import { KIND_HAZARD, KIND_INFO } from './log.js';

export const EVENT_HIT = 1;
export const EVENT_DOCK = 2;
export const EVENT_OVER_HULL = 4;
export const EVENT_OVER_FUEL = 8;
export const EVENT_VICTORY = 16;

export const VIEW_WIDTH = LOG_X;
export const VIEW_HEIGHT = 480;

/** How many particles can exist at once; the pool is allocated once, at boot. */
const PARTICLE_POOL = 320;

function makeShip() {
  return {
    x: 760, y: 470, vx: 0, vy: 0, angle: -0.6, radius: 11, invulnerable: 0, thrusting: false,
  };
}

export function createWorld(random) {
  // The starfield: three parallax layers of fixed stars across the whole system.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = [48, 38, 24][layer];
    for (let index = 0; index < count; index += 1) {
      stars.push({
        x: random() * WORLD.width,
        y: random() * WORLD.height,
        size: range(random, 0.6, 1.6 + layer * 0.5),
        twinkle: range(random, 0, Math.PI * 2),
        layer,
      });
    }
  }
  // Soft nebula blobs, fixed in the world so the sky has depth.
  const nebulae = [];
  const nebulaColors = ['#1c2a5e', '#3a1c5e', '#0e3a4a', '#4a1c2e'];
  for (let index = 0; index < 5; index += 1) {
    nebulae.push({
      x: random() * WORLD.width,
      y: random() * WORLD.height,
      radius: range(random, 260, 520),
      color: nebulaColors[index % nebulaColors.length],
    });
  }

  const planets = PLANETS.map((def) => ({
    ...def,
    angle: def.startAngle,
    angularSpeed: 14 / def.orbit,
    x: 0, y: 0,
    charted: false,
    craters: Array.from({ length: 7 }, () => ({
      dx: range(random, -0.6, 0.6), dy: range(random, -0.6, 0.6), r: range(random, 0.08, 0.22),
    })),
  }));
  const asteroids = [];
  for (let index = 0; index < BELT.count; index += 1) {
    const angle = (index / BELT.count) * Math.PI * 2 + range(random, -0.06, 0.06);
    asteroids.push({
      angle,
      orbit: BELT.orbit + range(random, -BELT.width, BELT.width),
      angularSpeed: 14 / BELT.orbit * range(random, 0.85, 1.15),
      size: range(random, BELT.minSize, BELT.maxSize),
      spin: range(random, 0, Math.PI * 2),
      spinSpeed: range(random, -0.4, 0.4),
      x: 0, y: 0,
      vertices: Array.from({ length: 8 }, (_, vertex) => ({
        angle: (vertex / 8) * Math.PI * 2,
        r: range(random, 0.7, 1.15),
      })),
      mined: false,
    });
  }
  const stations = STATIONS.map((def) => ({ ...def, dockedOnce: false }));
  const beacons = BEACONS.map((def) => ({ ...def, found: false, pulse: range(random, 0, Math.PI * 2) }));

  const particles = [];
  for (let index = 0; index < PARTICLE_POOL; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }

  const state = {
    stars, nebulae, planets, asteroids, stations, beacons, particles,
    ship: makeShip(),
    camera: { x: 0, y: 0 },
    waypoint: null,
    fuel: FUEL.max,
    hull: HULL.max,
    alloy: 0,
    helium: 0,
    data: 0,
    credits: 0,
    charted: 0,
    chartedStar: false,
    beaconsFound: 0,
    elapsed: 0,
    strandedTimer: 0,
    docked: null,
    scooping: false,
    won: false,
    over: false,
    overReason: '',
    scan: { active: false, kind: '', target: null, progress: 0, duration: 1 },
    mine: { active: false, asteroid: null, progress: 0, duration: 1 },
  };

  function reset() {
    state.ship = makeShip();
    state.camera.x = 0;
    state.camera.y = 0;
    state.waypoint = null;
    state.fuel = FUEL.max;
    state.hull = HULL.max;
    state.alloy = 0;
    state.helium = 0;
    state.data = 0;
    state.credits = 0;
    state.charted = 0;
    state.chartedStar = false;
    state.beaconsFound = 0;
    state.elapsed = 0;
    state.strandedTimer = 0;
    state.docked = null;
    state.scooping = false;
    state.won = false;
    state.over = false;
    state.overReason = '';
    state.scan = { active: false, kind: '', target: null, progress: 0, duration: 1 };
    state.mine = { active: false, asteroid: null, progress: 0, duration: 1 };
    for (const planet of planets) {
      planet.angle = planet.startAngle;
      planet.charted = false;
    }
    for (const asteroid of asteroids) asteroid.mined = false;
    for (const station of stations) station.dockedOnce = false;
    for (const beacon of beacons) beacon.found = false;
    for (const particle of particles) particle.active = false;
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      if (particle.active) continue;
      particle.active = true;
      particle.x = x;
      particle.y = y;
      particle.vx = vx;
      particle.vy = vy;
      particle.life = life;
      particle.maxLife = life;
      particle.size = size;
      particle.color = color;
      return;
    }
  }

  /** Exhaust behind the engine while the main drive burns. */
  function spawnExhaust(ship) {
    const backX = ship.x - Math.cos(ship.angle) * 14;
    const backY = ship.y - Math.sin(ship.angle) * 14;
    spawnParticle(
      backX, backY,
      -Math.cos(ship.angle) * 90 + range(random, -30, 30),
      -Math.sin(ship.angle) * 90 + range(random, -30, 30),
      0.5, 2.5, '#ff9a3c',
    );
  }

  function updateParticles(dt) {
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.active = false;
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  function updateCamera() {
    const targetX = state.ship.x - VIEW_WIDTH / 2;
    const targetY = state.ship.y - VIEW_HEIGHT / 2;
    state.camera.x += (targetX - state.camera.x) * 0.12;
    state.camera.y += (targetY - state.camera.y) * 0.12;
    state.camera.x = Math.max(0, Math.min(WORLD.width - VIEW_WIDTH, state.camera.x));
    state.camera.y = Math.max(0, Math.min(WORLD.height - VIEW_HEIGHT, state.camera.y));
  }

  /**
   * One fixed step. `steering` is { thrust, brake, turn }. `log` is the discovery log,
   * written to when the ship docks, scoops or takes a hit. Returns EVENT_* bit flags.
   */
  function step(dt, steering, log) {
    let events = 0;
    const ship = state.ship;
    state.elapsed += dt;

    // The system turns: planets and belt rocks creep along their orbits.
    for (const planet of planets) {
      planet.angle += planet.angularSpeed * dt;
      planet.x = STAR.x + Math.cos(planet.angle) * planet.orbit;
      planet.y = STAR.y + Math.sin(planet.angle) * planet.orbit;
    }
    for (const asteroid of asteroids) {
      asteroid.angle += asteroid.angularSpeed * dt;
      asteroid.spin += asteroid.spinSpeed * dt;
      asteroid.x = STAR.x + Math.cos(asteroid.angle) * asteroid.orbit;
      asteroid.y = STAR.y + Math.sin(asteroid.angle) * asteroid.orbit;
    }
    for (const beacon of beacons) beacon.pulse += dt;

    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // No fuel, no thrust: the ship drifts until rescue finds it.
    const canThrust = state.fuel > 0;
    const wanted = {
      thrust: steering.thrust && canThrust,
      brake: steering.brake,
      turn: steering.turn,
    };
    const burned = applySteering(ship, dt, wanted, { thrust: FUEL.thrustDrain, brake: FUEL.brakeDrain });
    state.fuel = Math.max(0, state.fuel - burned);
    ship.thrusting = wanted.thrust;
    if (wanted.thrust) spawnExhaust(ship);
    applyGravity(ship, dt, STAR.x, STAR.y);
    integrateShip(ship, dt);

    // Docking: slow and close to a station refuels and repairs the ship.
    state.docked = null;
    for (const station of stations) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (circlesTouch(ship.x, ship.y, ship.radius, station.x, station.y, SCAN.dockRange) && speed < 70) {
        state.docked = station;
        state.fuel = Math.min(FUEL.max, state.fuel + FUEL.dockRate * dt);
        state.hull = Math.min(HULL.max, state.hull + HULL.dockRepair * dt);
        state.strandedTimer = 0;
        if (!station.dockedOnce) {
          station.dockedOnce = true;
          events |= EVENT_DOCK;
          if (station.id === 'arkvonn') {
            state.data += station.firstDockData;
            log.add(`Ark Vonn: crew logs recovered — +${station.firstDockData} Data`, KIND_INFO, state.elapsed);
          } else {
            log.add('Halcyon: docked, tanks refilled', KIND_INFO, state.elapsed);
          }
        }
        break;
      }
    }

    // Scooping: low over the gas giant Yllara the intakes fill with helium-3 and fuel.
    const yllara = planets.find((planet) => planet.id === 'yllara');
    state.scooping = false;
    if (yllara && circlesTouch(ship.x, ship.y, ship.radius, yllara.x, yllara.y, yllara.size + SCAN.scoopRange)) {
      state.scooping = true;
      state.fuel = Math.min(FUEL.max, state.fuel + FUEL.scoopRate * dt);
      state.helium += 3 * dt;
      state.strandedTimer = 0;
    }

    // The star itself is a hazard up close: heat damage, then a bounce off the corona.
    if (circlesTouch(ship.x, ship.y, ship.radius, STAR.x, STAR.y, STAR.radius + 6)) {
      if (ship.invulnerable === 0) {
        state.hull -= HULL.planetBump;
        ship.invulnerable = SHIP.invulnerable;
        events |= EVENT_HIT;
        log.add('Corona burn — hull damaged', KIND_HAZARD, state.elapsed);
      }
      bounceOff(ship, STAR.x, STAR.y, STAR.radius + 6);
    }

    // Planets are solid: bump, take a little damage, bounce away.
    for (const planet of planets) {
      if (!circlesTouch(ship.x, ship.y, ship.radius, planet.x, planet.y, planet.size)) continue;
      if (ship.invulnerable === 0) {
        state.hull -= HULL.planetBump;
        ship.invulnerable = SHIP.invulnerable;
        events |= EVENT_HIT;
        log.add(`Clipped ${planet.name} — hull damaged`, KIND_HAZARD, state.elapsed);
      }
      bounceOff(ship, planet.x, planet.y, planet.size);
    }

    // Asteroids hit harder and knock the ship around.
    for (const asteroid of asteroids) {
      if (!circlesTouch(ship.x, ship.y, ship.radius, asteroid.x, asteroid.y, asteroid.size)) continue;
      if (ship.invulnerable === 0) {
        state.hull -= HULL.asteroidHit;
        ship.invulnerable = SHIP.invulnerable;
        events |= EVENT_HIT;
        log.add('Asteroid strike — hull damaged', KIND_HAZARD, state.elapsed);
        const dx = ship.x - asteroid.x;
        const dy = ship.y - asteroid.y;
        const dist = Math.hypot(dx, dy) || 1;
        for (let spark = 0; spark < 10; spark += 1) {
          spawnParticle(ship.x, ship.y, (dx / dist) * 120 + range(random, -60, 60), (dy / dist) * 120 + range(random, -60, 60), 0.6, 2, '#ffb347');
        }
      }
      bounceOff(ship, asteroid.x, asteroid.y, asteroid.size);
    }

    // Out of fuel and adrift: the rescue clock runs, then the expedition ends.
    if (state.fuel <= 0 && !state.docked && !state.scooping) {
      state.strandedTimer += dt;
      if (state.strandedTimer > 10) {
        state.over = true;
        state.overReason = 'OUT OF FUEL — rescue shuttle recovered the Kestrel';
        return events | EVENT_OVER_FUEL;
      }
    } else {
      state.strandedTimer = 0;
    }

    if (state.hull <= 0) {
      state.hull = 0;
      state.over = true;
      state.overReason = 'HULL BREACH — the Kestrel broke apart';
      return events | EVENT_OVER_HULL;
    }

    if (state.charted >= 7 && state.beaconsFound >= 3 && !state.won) {
      state.won = true;
      return events | EVENT_VICTORY;
    }

    updateParticles(dt);
    updateCamera();
    return events;
  }

  reset();
  return { state, reset, step, spawnParticle };
}
