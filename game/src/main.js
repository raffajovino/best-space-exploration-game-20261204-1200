// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, victory and game over.
//
// ?demo=title|explore|scan|victory (with &seed=N) stages that scene instead of running the
// loop, paints it twice and sets window.__shotReady for a screenshot. ?shot= is accepted
// as an alias for ?demo=.

import { BEST_KEY, DEFAULT_SEED, LOG_X, STEP } from './config.js';
import { createRandom } from './random.js';
import { createLog } from './log.js';
import { createWorld, EVENT_DOCK, EVENT_HIT, EVENT_OVER_FUEL, EVENT_OVER_HULL, EVENT_VICTORY } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, ACTION_SCAN, createInput } from './input.js';
import { computeAutopilot, distance, planRoute } from './physics.js';
import { SCAN_EVENT_BEACON, SCAN_EVENT_CHARTED, SCAN_EVENT_MINED, SCAN_EVENT_STARTED, nearestMineable, nearestScannable, requestAction, updateScan } from './scan.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_VICTORY, computeScore } from './render.js';
import { stageDemo } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const demo = params.get('demo') ?? params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const world = createWorld(random);
const renderer = createRenderer(canvas);
const audio = createAudio();
let log = createLog();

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

function runDemo(name) {
  const scene = stageDemo(name, { world, log, random });
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, readBest(), log);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => {
    const logical = renderer.screenToWorld(x, y, world.state.camera);
    return { x: logical.x, y: logical.y };
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    log = createLog();
    log.add('Kestrel launched — survey of Veyl begins', 'info', 0);
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.ensure();
    announce('Playing. Chart all seven bodies and recover three beacons.');
  }

  function endGame(reason) {
    screen = reason === 'victory' ? SCREEN_VICTORY : SCREEN_OVER;
    const score = computeScore(world.state).total;
    if (score > best) {
      best = score;
      saveBest(best);
    }
    announce(reason === 'victory'
      ? `System charted. Final score ${score}.`
      : `Mission lost. ${world.state.overReason}. Score ${score}.`);
  }

  /** A click in the space view: scan or mine what is in reach, else set a waypoint. */
  function handleClick(click) {
    if (screen !== SCREEN_PLAY || !click) return;
    const logical = renderer.screenToWorld(click.x, click.y, null);
    if (logical.x >= LOG_X) return;
    const scannable = nearestScannable(world.state);
    if (scannable) {
      const target = scannable.kind === 'star' ? { x: 1300, y: 800 } : scannable.target;
      if (distance(click.world.x, click.world.y, target.x, target.y) < (scannable.target ? scannable.target.size : 64) + 60) {
        requestAction(world.state, log);
        return;
      }
    }
    const mineable = nearestMineable(world.state);
    if (mineable && distance(click.world.x, click.world.y, mineable.x, mineable.y) < 60) {
      requestAction(world.state, log);
      return;
    }
    world.state.waypoint = {
      x: click.world.x,
      y: click.world.y,
      legs: planRoute(world.state.ship.x, world.state.ship.y, click.world.x, click.world.y),
      leg: 0,
    };
    audio.ensure();
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_VICTORY)) {
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (actions & ACTION_SCAN && screen === SCREEN_PLAY) {
      const events = requestAction(world.state, log);
      if (events & SCAN_EVENT_STARTED) audio.scanBlip();
    }
    if (click) {
      audio.ensure();
      handleClick(click);
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { thrust: false, brake: false, turn: 0 }, log);
      return;
    }
    const steering = input.steering();
    if (input.hasManualInput()) world.state.waypoint = null;
    let flight = steering;
    if (!input.hasManualInput() && world.state.waypoint) {
      const waypoint = world.state.waypoint;
      const legs = waypoint.legs || [waypoint];
      let leg = waypoint.leg || 0;
      let target = legs[leg];
      const ship = world.state.ship;
      if (leg < legs.length - 1 && distance(ship.x, ship.y, target.x, target.y) < 220) {
        leg += 1;
        waypoint.leg = leg;
        target = legs[leg];
      }
      flight = computeAutopilot(ship, target.x, target.y, leg === legs.length - 1);
      const destination = legs[legs.length - 1];
      if (leg === legs.length - 1 && distance(ship.x, ship.y, destination.x, destination.y) < 24) {
        world.state.waypoint = null;
      }
    }
    const events = world.step(STEP, flight, log);
    const scanEvents = updateScan(world.state, STEP, log, world.spawnParticle, random);
    audio.setThrust(world.state.ship.thrusting);
    if (events & EVENT_HIT) audio.hitThud();
    if (events & EVENT_DOCK) audio.dockClick();
    if (scanEvents & SCAN_EVENT_CHARTED) audio.discoveryChime();
    if (scanEvents & SCAN_EVENT_BEACON) audio.discoveryChime();
    if (scanEvents & SCAN_EVENT_MINED) audio.scanBlip();
    if (events & EVENT_VICTORY) endGame('victory');
    else if (events & (EVENT_OVER_FUEL | EVENT_OVER_HULL)) endGame('over');
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, log);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  // Read-only state for automated play-testing (the game itself never reads this back).
  window.__kestrelState = () => ({
    screen,
    fuel: world.state.fuel,
    hull: world.state.hull,
    x: world.state.ship.x,
    y: world.state.ship.y,
    speed: Math.hypot(world.state.ship.vx, world.state.ship.vy),
    waypoint: world.state.waypoint,
    charted: world.state.charted,
    beacons: world.state.beaconsFound,
    scanActive: world.state.scan.active,
  });

  announce('Kestrel Deep. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (demo) runDemo(demo);
else runGame();
