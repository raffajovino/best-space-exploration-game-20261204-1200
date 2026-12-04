// Motion only: Newtonian thrust and drift, the star's gravity, bouncing off round bodies,
// and the autopilot that steers the ship toward a waypoint. No drawing and no browser here,
// so the same code drives both live play and the scripted demo flights.

import { GRAVITY, SHIP, STAR, WORLD } from './config.js';

/** The smallest signed turn from `from` to `to`, in (-PI, PI]. */
export function angleDifference(from, to) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** Distance between two points. */
export function distance(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Steer the ship toward a waypoint: turn at full rate toward it, thrust only once the nose
 * is roughly on target. When `stopAt` is set the ship eases off as it arrives, stopping
 * on the mark instead of overshooting into it; when it is not set (an intermediate leg
 * of a route) the ship passes through at speed, so a route is flown as one smooth
 * curve instead of a stop at every bend. Coasting saves fuel, and fuel is the
 * expedition's scarcest resource.
 */
export function computeAutopilot(ship, waypointX, waypointY, stopAt) {
  const dist = distance(ship.x, ship.y, waypointX, waypointY);
  if (dist < 24) return { thrust: false, brake: true, turn: 0 };
  const wanted = Math.atan2(waypointY - ship.y, waypointX - ship.x);
  const diff = angleDifference(ship.angle, wanted);
  const turn = diff > 0.08 ? 1 : diff < -0.08 ? -1 : 0;
  const speedToward = ship.vx * Math.cos(wanted) + ship.vy * Math.sin(wanted);
  const speed = Math.hypot(ship.vx, ship.vy);
  // Cruise speed is capped so the ship can actually turn onto a leg point: at full
  // thrust the tightest turn has radius v*v/300, and a leg only counts inside 100 px,
  // so cruising faster than ~170 px/s would orbit the point forever, out of reach.
  const targetSpeed = stopAt ? Math.min(200, dist * 0.9) : 140;
  // Damp the whole velocity whenever it exceeds what the approach allows. Checking
  // only the speed toward the target lets the ship hold a stable orbit around it —
  // thrust square to the velocity keeps the speed up while the distance never closes.
  // The final leg damps harder, so the ship arrives slow enough to close the last gap.
  const cap = targetSpeed + (stopAt ? 30 : 60);
  if (speed > cap) {
    return { thrust: false, brake: true, turn };
  }
  // Turning hard at speed is hopeless: the nose cannot catch the velocity, so the ship
  // would spiral around the point. Slow down first, then thrust once it is lined up.
  if (Math.abs(diff) > 0.6) {
    return { thrust: false, brake: speed > 100, turn };
  }
  return {
    thrust: Math.abs(diff) < 0.5 && speedToward < targetSpeed,
    brake: speedToward > targetSpeed + 30,
    turn,
  };
}

/**
 * Plan a route from one point to another as legs: the direct leg, unless the straight
 * line would cross the star's danger zone — then the ship arcs around the star on a
 * fixed circle, one leg per step along the arc, and only then turns in to the target.
 * Every leg of the arc stays outside the danger zone, and the arc points are fixed
 * when the route is planned, so the ship flies one steady curve instead of chasing a
 * target that slides around the star.
 */
export function planRoute(fromX, fromY, toX, toY) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return [{ x: toX, y: toY }];
  const t = Math.max(0, Math.min(1, ((STAR.x - fromX) * dx + (STAR.y - fromY) * dy) / lenSq));
  const closestX = fromX + t * dx;
  const closestY = fromY + t * dy;
  if (Math.hypot(closestX - STAR.x, closestY - STAR.y) >= 170) {
    return [{ x: toX, y: toY }];
  }
  const radius = 320;
  const fromAngle = Math.atan2(fromY - STAR.y, fromX - STAR.x);
  const toAngle = Math.atan2(toY - STAR.y, toX - STAR.x);
  let delta = toAngle - fromAngle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta <= -Math.PI) delta += Math.PI * 2;
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / 0.5));
  const legs = [];
  // The first leg is radial, at the ship's own angle, so the ship dives straight in to
  // the safe circle instead of cutting a chord across the star.
  for (let index = 0; index <= steps; index += 1) {
    const angle = fromAngle + (delta * index) / steps;
    legs.push({ x: STAR.x + Math.cos(angle) * radius, y: STAR.y + Math.sin(angle) * radius });
  }
  // The last leg is the target itself — unless the target sits inside the safe circle,
  // in which case the ship stops on the circle rather than flying into the corona.
  const toDist = Math.hypot(toX - STAR.x, toY - STAR.y);
  if (toDist < 180) {
    legs.push({ x: STAR.x + Math.cos(toAngle) * 180, y: STAR.y + Math.sin(toAngle) * 180 });
  } else {
    legs.push({ x: toX, y: toY });
  }
  return legs;
}

/**
 * Apply one step of steering to the ship: rotate, add thrust along the nose (or brake
 * against the velocity), and pay the speed cap. Returns the fuel the step burned.
 */
export function applySteering(ship, dt, steering, fuelDrain) {
  ship.angle += steering.turn * SHIP.turnSpeed * dt;
  let burned = 0;
  if (steering.thrust) {
    ship.vx += Math.cos(ship.angle) * SHIP.thrustAccel * dt;
    ship.vy += Math.sin(ship.angle) * SHIP.thrustAccel * dt;
    burned += fuelDrain.thrust * dt;
  }
  if (steering.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const stop = Math.min(speed, SHIP.brakeAccel * dt);
      ship.vx -= (ship.vx / speed) * stop;
      ship.vy -= (ship.vy / speed) * stop;
    }
    burned += fuelDrain.brake * dt;
  }
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > SHIP.maxSpeed) {
    ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
    ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
  }
  return burned;
}

/** The star's pull on the ship: light far out, a real tug close in. */
export function applyGravity(ship, dt, starX, starY) {
  const dx = starX - ship.x;
  const dy = starY - ship.y;
  const distSq = dx * dx + dy * dy;
  if (distSq < 1) return;
  const accel = Math.min(GRAVITY.maxAccel, GRAVITY.strength / distSq);
  const dist = Math.sqrt(distSq);
  ship.vx += (dx / dist) * accel * dt;
  ship.vy += (dy / dist) * accel * dt;
}

/** Move the ship by its velocity and keep it inside the system, bouncing off the edge. */
export function integrateShip(ship, dt) {
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  if (ship.x < SHIP.radius) {
    ship.x = SHIP.radius;
    ship.vx = Math.abs(ship.vx) * 0.5;
  } else if (ship.x > WORLD.width - SHIP.radius) {
    ship.x = WORLD.width - SHIP.radius;
    ship.vx = -Math.abs(ship.vx) * 0.5;
  }
  if (ship.y < SHIP.radius) {
    ship.y = SHIP.radius;
    ship.vy = Math.abs(ship.vy) * 0.5;
  } else if (ship.y > WORLD.height - SHIP.radius) {
    ship.y = WORLD.height - SHIP.radius;
    ship.vy = -Math.abs(ship.vy) * 0.5;
  }
}

/** True when two circles touch. */
export function circlesTouch(ax, ay, aRadius, bx, by, bRadius) {
  const dx = bx - ax;
  const dy = by - ay;
  const reach = aRadius + bRadius;
  return dx * dx + dy * dy < reach * reach;
}

/**
 * Bounce the ship off a round body and push it out of the overlap. Returns the impact
 * speed, so the caller can decide how hard the hit was.
 */
export function bounceOff(ship, bodyX, bodyY, bodyRadius) {
  const dx = ship.x - bodyX;
  const dy = ship.y - bodyY;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = SHIP.radius + bodyRadius - dist;
  if (push > 0) {
    ship.x += nx * push;
    ship.y += ny * push;
  }
  const into = ship.vx * nx + ship.vy * ny;
  const impact = Math.abs(into);
  if (into < 0) {
    ship.vx -= 2 * into * nx;
    ship.vy -= 2 * into * ny;
    ship.vx *= 0.6;
    ship.vy *= 0.6;
  }
  return impact;
}
