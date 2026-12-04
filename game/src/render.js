// Drawing only: the world's state and the current screen in, pixels out. The 1280x480
// logical field is scaled to fit the window and centred. The space view (left of the log
// panel) shows the world through the camera; the top bar holds the HUD and the right panel
// holds the discovery log and a minimap of the whole Veyl system.

import {
  FIELD, FONT, HUD_HEIGHT, LOG_VISIBLE, LOG_WIDTH, LOG_X, PALETTE, STAR, WORLD,
} from './config.js';
import { missionClock } from './log.js';
import { VIEW_HEIGHT, VIEW_WIDTH } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_VICTORY = 'victory';

const LOG_KIND_COLOR = {
  info: '#c3cede',
  chart: '#f2c94c',
  resource: '#7ddc8a',
  hazard: '#ff6b5e',
  beacon: '#6fe8e0',
};

/** The final score: what was found, plus what it is worth, plus a time bonus on victory. */
export function computeScore(state) {
  const timeBonus = state.won ? Math.max(0, 2400 - Math.floor(state.elapsed) * 3) : 0;
  return {
    data: state.data,
    credits: state.credits,
    alloy: state.alloy * 2,
    helium: Math.floor(state.helium) * 3,
    beacons: state.beaconsFound * 150,
    time: timeBonus,
    total: state.data + state.credits + state.alloy * 2 + Math.floor(state.helium) * 3 + state.beaconsFound * 150 + timeBonus,
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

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

  /** Screen (CSS) pixels to world coordinates, through the camera. */
  function screenToWorld(cssX, cssY, camera) {
    const ratio = window.devicePixelRatio || 1;
    const logicalX = (cssX * ratio - view.x) / view.scale;
    const logicalY = (cssY * ratio - view.y) / view.scale;
    return { x: logicalX + (camera ? camera.x : 0), y: logicalY + (camera ? camera.y : 0) };
  }

  function font(size, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawBackground(state) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.spaceTop);
    gradient.addColorStop(1, PALETTE.spaceBottom);
    context.fillStyle = gradient;
    context.fillRect(0, 0, VIEW_WIDTH, FIELD.height);
    // Nebulae, fixed in the world.
    for (const nebula of state.nebulae) {
      const x = nebula.x - state.camera.x;
      const y = nebula.y - state.camera.y;
      if (x < -nebula.radius || x > VIEW_WIDTH + nebula.radius || y < -nebula.radius || y > FIELD.height + nebula.radius) continue;
      const glow = context.createRadialGradient(x, y, 0, x, y, nebula.radius);
      glow.addColorStop(0, nebula.color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.28;
      context.fillStyle = glow;
      context.fillRect(x - nebula.radius, y - nebula.radius, nebula.radius * 2, nebula.radius * 2);
    }
    context.globalAlpha = 1;
    // Starfield: three layers, tiled across the view, each with its own parallax.
    const factors = [0.15, 0.4, 1];
    for (const star of state.stars) {
      const factor = factors[star.layer];
      let x = (star.x - state.camera.x * factor) % VIEW_WIDTH;
      if (x < 0) x += VIEW_WIDTH;
      let y = (star.y - state.camera.y * factor) % FIELD.height;
      if (y < 0) y += FIELD.height;
      const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * 1.5 + star.twinkle);
      context.globalAlpha = twinkle;
      context.fillStyle = star.layer === 2 ? '#ffffff' : '#bcd0f0';
      context.fillRect(x, y, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function starScreen(state) {
    return { x: STAR.x - state.camera.x, y: STAR.y - state.camera.y };
  }

  function drawStar(state) {
    const pos = starScreen(state);
    if (pos.x < -100 || pos.x > VIEW_WIDTH + 100 || pos.y < -100 || pos.y > FIELD.height + 100) return;
    const flicker = 1 + 0.03 * Math.sin(state.elapsed * 2.3);
    const glow = context.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, STAR.radius * 3.2 * flicker);
    glow.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
    glow.addColorStop(0.25, 'rgba(255, 190, 90, 0.55)');
    glow.addColorStop(0.6, 'rgba(255, 120, 40, 0.16)');
    glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
    context.fillStyle = glow;
    context.fillRect(pos.x - STAR.radius * 3.2, pos.y - STAR.radius * 3.2, STAR.radius * 6.4, STAR.radius * 6.4);
    const core = context.createRadialGradient(pos.x - 10, pos.y - 10, 4, pos.x, pos.y, STAR.radius);
    core.addColorStop(0, '#fffbe8');
    core.addColorStop(0.55, '#ffd76a');
    core.addColorStop(1, '#ff8a2a');
    context.fillStyle = core;
    context.beginPath();
    context.arc(pos.x, pos.y, STAR.radius, 0, Math.PI * 2);
    context.fill();
    // Flares, slowly rotating.
    context.strokeStyle = 'rgba(255, 200, 110, 0.5)';
    context.lineWidth = 2;
    for (let spike = 0; spike < 4; spike += 1) {
      const angle = state.elapsed * 0.12 + (spike * Math.PI) / 2;
      context.beginPath();
      context.moveTo(pos.x + Math.cos(angle) * (STAR.radius + 4), pos.y + Math.sin(angle) * (STAR.radius + 4));
      context.lineTo(pos.x + Math.cos(angle) * (STAR.radius + 26), pos.y + Math.sin(angle) * (STAR.radius + 26));
      context.stroke();
    }
    text('VEYL', pos.x, pos.y - STAR.radius - 28, 15, PALETTE.gold, 'center', '700');
    text('G-type star', pos.x, pos.y - STAR.radius - 12, 12, PALETTE.muted, 'center');
    if (!state.chartedStar) {
      context.setLineDash([4, 5]);
      context.strokeStyle = 'rgba(242, 201, 76, 0.5)';
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(pos.x, pos.y, STAR.radius + 150, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
    } else {
      text('✓ CHARTED', pos.x, pos.y + STAR.radius + 22, 13, PALETTE.gold, 'center', '700');
    }
  }

  function drawPlanets(state) {
    for (const planet of state.planets) {
      const x = planet.x - state.camera.x;
      const y = planet.y - state.camera.y;
      // Orbit ring, faint, centred on the star.
      const starPos = starScreen(state);
      context.setLineDash([2, 7]);
      context.strokeStyle = 'rgba(147, 161, 189, 0.28)';
      context.lineWidth = 1;
      context.beginPath();
      context.arc(starPos.x, starPos.y, planet.orbit, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      if (x < -120 || x > VIEW_WIDTH + 120 || y < -120 || y > FIELD.height + 120) continue;
      // Atmosphere glow.
      const glow = context.createRadialGradient(x, y, planet.size * 0.7, x, y, planet.size * 1.7);
      glow.addColorStop(0, planet.atmosphere);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      context.globalAlpha = 0.28;
      context.fillStyle = glow;
      context.fillRect(x - planet.size * 1.7, y - planet.size * 1.7, planet.size * 3.4, planet.size * 3.4);
      context.globalAlpha = 1;
      // Body.
      const body = context.createRadialGradient(x - planet.size * 0.35, y - planet.size * 0.35, planet.size * 0.1, x, y, planet.size);
      body.addColorStop(0, planet.colors[0]);
      body.addColorStop(0.55, planet.colors[1]);
      body.addColorStop(1, planet.colors[2]);
      context.fillStyle = body;
      context.beginPath();
      context.arc(x, y, planet.size, 0, Math.PI * 2);
      context.fill();
      if (planet.id === 'yllara') {
        // Gas giant bands.
        context.save();
        context.beginPath();
        context.arc(x, y, planet.size, 0, Math.PI * 2);
        context.clip();
        context.fillStyle = 'rgba(255, 220, 140, 0.35)';
        context.fillRect(x - planet.size, y - planet.size * 0.45, planet.size * 2, planet.size * 0.22);
        context.fillStyle = 'rgba(60, 20, 90, 0.35)';
        context.fillRect(x - planet.size, y + planet.size * 0.1, planet.size * 2, planet.size * 0.3);
        context.restore();
      } else {
        // Craters.
        context.fillStyle = 'rgba(0, 0, 0, 0.22)';
        for (const crater of planet.craters) {
          context.beginPath();
          context.arc(x + crater.dx * planet.size, y + crater.dy * planet.size, crater.r * planet.size, 0, Math.PI * 2);
          context.fill();
        }
      }
      // Labels.
      text(planet.name.toUpperCase(), x, y - planet.size - 10, 15, PALETTE.text, 'center', '700');
      text(planet.kind, x, y - planet.size + 6, 11, PALETTE.muted, 'center');
      if (planet.charted) {
        text('✓ CHARTED', x, y + planet.size + 20, 12, PALETTE.gold, 'center', '700');
      } else if (state.ship && Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y) < planet.size + 130) {
        context.setLineDash([5, 6]);
        context.strokeStyle = 'rgba(111, 232, 224, 0.7)';
        context.lineWidth = 1.5;
        context.beginPath();
        context.arc(x, y, planet.size + 130, 0, Math.PI * 2);
        context.stroke();
        context.setLineDash([]);
        text('IN SCAN RANGE — press E', x, y + planet.size + 20, 12, PALETTE.cyan, 'center', '700');
      }
    }
  }

  function drawAsteroids(state) {
    context.fillStyle = '#8a7a66';
    context.strokeStyle = '#5c5142';
    context.lineWidth = 1;
    for (const asteroid of state.asteroids) {
      const x = asteroid.x - state.camera.x;
      const y = asteroid.y - state.camera.y;
      if (x < -30 || x > VIEW_WIDTH + 30 || y < -30 || y > FIELD.height + 30) continue;
      context.beginPath();
      for (let index = 0; index < asteroid.vertices.length; index += 1) {
        const vertex = asteroid.vertices[index];
        const angle = vertex.angle + asteroid.spin;
        const px = x + Math.cos(angle) * vertex.r * asteroid.size;
        const py = y + Math.sin(angle) * vertex.r * asteroid.size;
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.globalAlpha = asteroid.mined ? 0.35 : 0.95;
      context.fill();
      context.globalAlpha = 1;
      context.stroke();
    }
  }

  function drawStations(state) {
    for (const station of state.stations) {
      const x = station.x - state.camera.x;
      const y = station.y - state.camera.y;
      if (x < -80 || x > VIEW_WIDTH + 80 || y < -80 || y > FIELD.height + 80) continue;
      const blink = 0.5 + 0.5 * Math.sin(state.elapsed * 3 + station.x);
      context.fillStyle = '#c8d4e8';
      context.fillRect(x - 18, y - 6, 36, 12);
      context.fillStyle = '#3a5a8c';
      context.fillRect(x - 34, y - 3, 14, 6);
      context.fillRect(x + 20, y - 3, 14, 6);
      context.fillStyle = blink > 0.5 ? '#ff6b5e' : '#7a2a22';
      context.beginPath();
      context.arc(x, y - 10, 3, 0, Math.PI * 2);
      context.fill();
      if (state.docked === station) {
        context.strokeStyle = PALETTE.green;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, station.radius + 8, 0, Math.PI * 2);
        context.stroke();
        text('DOCKED — refuelling', x, y + station.radius + 18, 12, PALETTE.green, 'center', '700');
      }
      text(station.name.toUpperCase(), x, y - 22, 13, PALETTE.text, 'center', '700');
      text('STATION — dock to refuel', x, y + 34, 11, PALETTE.muted, 'center');
    }
  }

  function drawBeacons(state) {
    for (const beacon of state.beacons) {
      if (beacon.found) continue;
      const x = beacon.x - state.camera.x;
      const y = beacon.y - state.camera.y;
      if (x < -60 || x > VIEW_WIDTH + 60 || y < -60 || y > FIELD.height + 60) continue;
      const pulse = 0.5 + 0.5 * Math.sin(beacon.pulse * 2.4);
      context.strokeStyle = `rgba(111, 232, 224, ${0.25 + pulse * 0.5})`;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, 14 + pulse * 10, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.cyan;
      context.save();
      context.translate(x, y);
      context.rotate(Math.PI / 4);
      context.fillRect(-6, -6, 12, 12);
      context.restore();
      text(beacon.name, x, y - 30, 12, PALETTE.cyan, 'center', '700');
    }
  }

  function drawShip(state) {
    const ship = state.ship;
    const x = ship.x - state.camera.x;
    const y = ship.y - state.camera.y;
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0) return;
    context.save();
    context.translate(x, y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flicker = 12 + Math.sin(state.elapsed * 40) * 4;
      const flame = context.createLinearGradient(-12, 0, -12 - flicker, 0);
      flame.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
      flame.addColorStop(1, 'rgba(255, 120, 40, 0)');
      context.fillStyle = flame;
      context.beginPath();
      context.moveTo(-12, -5);
      context.lineTo(-12 - flicker, 0);
      context.lineTo(-12, 5);
      context.closePath();
      context.fill();
    }
    // Hull: a sleek survey ship with twin nacelles.
    context.fillStyle = PALETTE.ship;
    context.strokeStyle = '#8fa3c0';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(18, 0);
    context.lineTo(8, -5);
    context.lineTo(-8, -8);
    context.lineTo(-13, -4);
    context.lineTo(-13, 4);
    context.lineTo(-8, 8);
    context.lineTo(8, 5);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#3a5a8c';
    context.fillRect(-9, -12, 9, 3);
    context.fillRect(-9, 9, 9, 3);
    context.fillStyle = PALETTE.cyan;
    context.beginPath();
    context.arc(8, 0, 3.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    text('KESTREL', x, y + 26, 11, PALETTE.muted, 'center', '700');
  }

  function drawParticles(state) {
    for (const particle of state.particles) {
      if (!particle.active) continue;
      const x = particle.x - state.camera.x;
      const y = particle.y - state.camera.y;
      if (x < 0 || x > VIEW_WIDTH || y < 0 || y > FIELD.height) continue;
      context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      context.fillStyle = particle.color;
      context.fillRect(x - particle.size / 2, y - particle.size / 2, particle.size, particle.size);
    }
    context.globalAlpha = 1;
  }

  function drawWaypoint(state) {
    if (!state.waypoint) return;
    const legs = state.waypoint.legs || [state.waypoint];
    const leg = legs[state.waypoint.leg || 0];
    const destination = legs[legs.length - 1];
    const shipX = state.ship.x - state.camera.x;
    const shipY = state.ship.y - state.camera.y;
    const legX = leg.x - state.camera.x;
    const legY = leg.y - state.camera.y;
    const destX = destination.x - state.camera.x;
    const destY = destination.y - state.camera.y;
    context.setLineDash([6, 6]);
    context.strokeStyle = 'rgba(111, 232, 224, 0.6)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(shipX, shipY);
    context.lineTo(legX, legY);
    if (leg !== destination) context.lineTo(destX, destY);
    context.stroke();
    context.setLineDash([]);
    const pulse = 0.6 + 0.4 * Math.sin(state.elapsed * 4);
    context.globalAlpha = pulse;
    context.strokeStyle = PALETTE.waypoint;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(destX, destY, 10, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(destX - 6, destY - 6);
    context.lineTo(destX + 6, destY + 6);
    context.moveTo(destX + 6, destY - 6);
    context.lineTo(destX - 6, destY + 6);
    context.stroke();
    context.globalAlpha = 1;
    text('WAYPOINT', destX, destY - 16, 11, PALETTE.waypoint, 'center', '700');
  }

  function drawScanEffects(state) {
    if (state.scan.active) {
      const target = state.scan.kind === 'star'
        ? { x: STAR.x, y: STAR.y }
        : state.scan.target;
      const x = target.x - state.camera.x;
      const y = target.y - state.camera.y;
      const radius = 20 + state.scan.progress * 150;
      context.strokeStyle = `rgba(111, 232, 224, ${1 - state.scan.progress})`;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(111, 232, 224, 0.8)';
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + Math.cos(state.elapsed * 6) * radius, y + Math.sin(state.elapsed * 6) * radius);
      context.stroke();
      const name = state.scan.kind === 'star' ? STAR.name : state.scan.target.name;
      const label = `SCANNING ${name.toUpperCase()} — ${Math.floor(state.scan.progress * 100)}%`;
      text(label, x, y - (state.scan.target ? state.scan.target.size : STAR.radius) - 34, 14, PALETTE.cyan, 'center', '700');
    }
    if (state.mine.active) {
      const asteroid = state.mine.asteroid;
      const x = asteroid.x - state.camera.x;
      const y = asteroid.y - state.camera.y;
      context.strokeStyle = 'rgba(242, 201, 76, 0.9)';
      context.lineWidth = 2;
      context.beginPath();
      context.arc(x, y, asteroid.size + 8 + state.mine.progress * 10, 0, Math.PI * 2);
      context.stroke();
      text(`MINING — ${Math.floor(state.mine.progress * 100)}%`, x, y - asteroid.size - 16, 13, PALETTE.gold, 'center', '700');
    }
    if (state.scooping) {
      const yllara = state.planets.find((planet) => planet.id === 'yllara');
      if (yllara) {
        text('SCOOPING He-3 — fuel rising', yllara.x - state.camera.x, yllara.y - state.camera.y + yllara.size + 22, 13, PALETTE.green, 'center', '700');
      }
    }
  }

  function drawBar(x, label, value, max, color) {
    text(label, x, HUD_HEIGHT - 17, 12, PALETTE.muted, 'left', '700');
    context.fillStyle = 'rgba(255, 255, 255, 0.14)';
    context.fillRect(x, HUD_HEIGHT - 13, 100, 9);
    context.fillStyle = color;
    context.fillRect(x, HUD_HEIGHT - 13, Math.max(0, Math.min(100, (value / max) * 100)), 9);
    text(String(Math.ceil(value)), x + 106, HUD_HEIGHT - 5, 14, PALETTE.text, 'left', '700');
  }

  function drawHud(state) {
    context.fillStyle = PALETTE.hud;
    context.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, HUD_HEIGHT - 1, FIELD.width, 1);
    text('KESTREL DEEP', 14, 29, 17, PALETTE.text, 'left', '800');
    text('VEYL SYSTEM', 168, 29, 12, PALETTE.muted, 'left');
    const fuelColor = state.fuel < 25 ? PALETTE.red : PALETTE.fuel;
    drawBar(268, 'FUEL', state.fuel, 100, fuelColor);
    const hullColor = state.hull < 30 ? PALETTE.red : PALETTE.hull;
    drawBar(438, 'HULL', state.hull, 100, hullColor);
    let x = 600;
    const stat = (label, value, color) => {
      text(label, x, 29, 12, PALETTE.muted, 'left', '700');
      text(String(value), x + 8 + label.length * 7.4, 29, 15, color || PALETTE.text, 'left', '700');
      x += 100;
    };
    stat('ALLOY', state.alloy);
    stat('HE-3', Math.floor(state.helium));
    stat('DATA', state.data, PALETTE.gold);
    stat('CR', state.credits);
    text(`CHARTED ${state.charted}/7`, 1000, 29, 15, PALETTE.gold, 'left', '700');
    text(`BEACONS ${state.beaconsFound}/3`, 1110, 29, 15, PALETTE.cyan, 'left', '700');
    text(missionClock(state.elapsed), 1266, 29, 15, PALETTE.text, 'right', '700');
  }

  function wrapText(value, maxChars) {
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > maxChars && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawLogPanel(state, log) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(LOG_X, HUD_HEIGHT, LOG_WIDTH, FIELD.height - HUD_HEIGHT);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(LOG_X, HUD_HEIGHT, 1, FIELD.height - HUD_HEIGHT);
    text('DISCOVERY LOG', LOG_X + 14, HUD_HEIGHT + 24, 15, PALETTE.text, 'left', '800');
    text(`${log.entries.length} entries`, FIELD.width - 14, HUD_HEIGHT + 24, 12, PALETTE.muted, 'right');
    const entries = log.latest(LOG_VISIBLE);
    let y = HUD_HEIGHT + 48;
    const minimapTop = 322;
    for (const entry of entries) {
      if (y > minimapTop - 20) break;
      const stamp = `[${missionClock(entry.time)}]`;
      const lines = wrapText(entry.text, 30);
      context.font = font(13, '700');
      context.fillStyle = PALETTE.dim;
      context.textAlign = 'left';
      context.fillText(stamp, LOG_X + 14, y);
      context.font = font(13);
      context.fillStyle = LOG_KIND_COLOR[entry.kind] || LOG_KIND_COLOR.info;
      context.fillText(lines[0], LOG_X + 88, y);
      y += 18;
      for (let line = 1; line < lines.length; line += 1) {
        if (y > minimapTop - 20) break;
        context.fillText(lines[line], LOG_X + 14, y);
        y += 18;
      }
      y += 4;
    }
    drawMinimap(state);
  }

  function drawMinimap(state) {
    const mapX = LOG_X + 12;
    const mapY = 330;
    const mapW = LOG_WIDTH - 24;
    const mapH = 128;
    text('VEYL SYSTEM — MINIMAP', mapX, mapY - 8, 12, PALETTE.muted, 'left', '700');
    context.fillStyle = 'rgba(3, 6, 16, 0.9)';
    context.fillRect(mapX, mapY, mapW, mapH);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.strokeRect(mapX, mapY, mapW, mapH);
    const scaleX = mapW / WORLD.width;
    const scaleY = mapH / WORLD.height;
    const toMap = (wx, wy) => ({ x: mapX + wx * scaleX, y: mapY + wy * scaleY });
    // Orbits.
    context.strokeStyle = 'rgba(147, 161, 189, 0.3)';
    for (const planet of state.planets) {
      const centre = toMap(STAR.x, STAR.y);
      context.beginPath();
      context.ellipse(centre.x, centre.y, planet.orbit * scaleX, planet.orbit * scaleY, 0, 0, Math.PI * 2);
      context.stroke();
    }
    const starPos = toMap(STAR.x, STAR.y);
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.arc(starPos.x, starPos.y, 4, 0, Math.PI * 2);
    context.fill();
    for (const planet of state.planets) {
      const pos = toMap(planet.x, planet.y);
      context.fillStyle = planet.colors[1];
      context.beginPath();
      context.arc(pos.x, pos.y, 3, 0, Math.PI * 2);
      context.fill();
      if (planet.charted) {
        context.strokeStyle = PALETTE.gold;
        context.beginPath();
        context.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
        context.stroke();
      }
    }
    for (const station of state.stations) {
      const pos = toMap(station.x, station.y);
      context.fillStyle = '#c8d4e8';
      context.fillRect(pos.x - 2, pos.y - 2, 4, 4);
    }
    for (const beacon of state.beacons) {
      if (beacon.found) continue;
      const pos = toMap(beacon.x, beacon.y);
      context.fillStyle = PALETTE.cyan;
      context.save();
      context.translate(pos.x, pos.y);
      context.rotate(Math.PI / 4);
      context.fillRect(-2.5, -2.5, 5, 5);
      context.restore();
    }
    const shipPos = toMap(state.ship.x, state.ship.y);
    context.fillStyle = '#ffffff';
    context.save();
    context.translate(shipPos.x, shipPos.y);
    context.rotate(state.ship.angle);
    context.beginPath();
    context.moveTo(6, 0);
    context.lineTo(-4, -4);
    context.lineTo(-4, 4);
    context.closePath();
    context.fill();
    context.restore();
    // The camera's view, faint.
    context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    context.strokeRect(
      mapX + state.camera.x * scaleX,
      mapY + state.camera.y * scaleY,
      VIEW_WIDTH * scaleX,
      VIEW_HEIGHT * scaleY,
    );
  }

  function drawObjective(state) {
    const line = `OBJECTIVE — Chart ${state.charted}/7 · Beacons ${state.beaconsFound}/3    ·    WASD thrust · E scan / mine · Click: waypoint · P pause`;
    text(line, 14, FIELD.height - 12, 13, PALETTE.muted, 'left');
    if (state.fuel <= 0 && !state.docked && !state.scooping) {
      const left = Math.max(0, 10 - state.strandedTimer);
      text(`⚠ OUT OF FUEL — rescue in ${Math.ceil(left)}s`, VIEW_WIDTH - 16, FIELD.height - 12, 14, PALETTE.red, 'right', '700');
    }
  }

  function drawPanel(x, y, width, height) {
    context.fillStyle = 'rgba(5, 10, 24, 0.88)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(x, y, width, height);
  }

  function drawTitle(state, best) {
    context.fillStyle = 'rgba(3, 5, 12, 0.45)';
    context.fillRect(0, 0, VIEW_WIDTH, FIELD.height);
    const panelX = 108;
    const panelY = 62;
    drawPanel(panelX, panelY, 720, 356);
    text('KESTREL DEEP', panelX + 360, panelY + 78, 58, PALETTE.text, 'center', '800');
    text('— EXPEDITION OF THE VEYL SYSTEM —', panelX + 360, panelY + 112, 17, PALETTE.gold, 'center', '700');
    const lines = [
      'Survey ship Kestrel has reached the uncharted Veyl system: one star, six worlds,',
      'a derelict ark and three lost beacons. Chart all seven bodies, recover the beacons,',
      'and bring the survey home. Fuel is life — dock at stations or scoop the gas giant.',
    ];
    lines.forEach((line, index) => {
      text(line, panelX + 360, panelY + 156 + index * 24, 16, '#c3cede', 'center');
    });
    text('WASD / arrows — thrust & steer      E — scan / mine      Click — set waypoint', panelX + 360, panelY + 248, 15, PALETTE.muted, 'center');
    text('P — pause      R — restart', panelX + 360, panelY + 274, 15, PALETTE.muted, 'center');
    const blink = 0.8 + 0.2 * Math.sin(state.elapsed * 3);
    context.globalAlpha = blink;
    text('PRESS SPACE OR CLICK TO LAUNCH', panelX + 360, panelY + 318, 19, PALETTE.gold, 'center', '800');
    context.globalAlpha = 1;
    if (best > 0) text(`Best expedition score: ${best}`, panelX + 360, panelY + 344, 14, PALETTE.muted, 'center');
  }

  function drawPaused() {
    context.fillStyle = 'rgba(3, 5, 12, 0.6)';
    context.fillRect(0, 0, VIEW_WIDTH, FIELD.height);
    drawPanel(318, 170, 300, 140);
    text('PAUSED', 468, 228, 40, PALETTE.text, 'center', '800');
    text('The Veyl system waits for you.', 468, 262, 15, PALETTE.muted, 'center');
    text('Press P to resume', 468, 290, 15, PALETTE.gold, 'center', '700');
  }

  function drawVictory(state) {
    context.fillStyle = 'rgba(3, 5, 12, 0.55)';
    context.fillRect(0, 0, VIEW_WIDTH, FIELD.height);
    drawPanel(238, 48, 460, 384);
    text('SYSTEM CHARTED', 468, 108, 44, PALETTE.gold, 'center', '800');
    text('EXPEDITION COMPLETE', 468, 136, 17, PALETTE.text, 'center', '700');
    const score = computeScore(state);
    const rows = [
      ['Data collected', score.data],
      ['Credits earned', score.credits],
      ['Alloy refined', score.alloy],
      ['Helium-3 banked', score.helium],
      ['Beacons recovered', score.beacons],
      ['Time bonus', score.time],
    ];
    rows.forEach(([label, value], index) => {
      const y = 176 + index * 26;
      text(label, 288, y, 16, '#c3cede', 'left');
      text(`+${value}`, 648, y, 16, PALETTE.text, 'right', '700');
    });
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(288, 336, 360, 1);
    text('FINAL SCORE', 288, 372, 16, PALETTE.muted, 'left', '700');
    text(String(score.total), 648, 376, 30, PALETTE.gold, 'right', '800');
    text(`Charted 7/7 · Beacons 3/3 · ${missionClock(state.elapsed)}`, 468, 408, 14, PALETTE.muted, 'center');
    text('Press R to fly again', 468, 424, 15, PALETTE.gold, 'center', '700');
  }

  function drawOver(state, best) {
    context.fillStyle = 'rgba(3, 5, 12, 0.6)';
    context.fillRect(0, 0, VIEW_WIDTH, FIELD.height);
    drawPanel(268, 88, 400, 304);
    text('MISSION LOST', 468, 148, 40, PALETTE.red, 'center', '800');
    text(state.overReason, 468, 182, 15, PALETTE.text, 'center');
    const score = computeScore(state);
    const rows = [
      [`Charted ${state.charted}/7 bodies`, `Data ${state.data}`],
      [`Beacons ${state.beaconsFound}/3 recovered`, `Score ${score.total}`],
      [`Mission time ${missionClock(state.elapsed)}`, `Best ${Math.max(best, score.total)}`],
    ];
    rows.forEach(([left, right], index) => {
      const y = 226 + index * 28;
      text(left, 300, y, 15, '#c3cede', 'left');
      text(right, 636, y, 15, PALETTE.text, 'right', '700');
    });
    text('Press R to try again', 468, 352, 16, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: the world, then the HUD, log and minimap, then the screen's overlay. */
  function draw(state, screen, best, log) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawBackground(state);
    drawStar(state);
    drawPlanets(state);
    drawAsteroids(state);
    drawStations(state);
    drawBeacons(state);
    drawParticles(state);
    drawWaypoint(state);
    drawShip(state);
    drawScanEffects(state);
    drawHud(state);
    drawLogPanel(state, log);
    drawObjective(state);
    if (screen === SCREEN_TITLE) drawTitle(state, best);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_VICTORY) drawVictory(state);
    else if (screen === SCREEN_OVER) drawOver(state, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld, resize };
}
