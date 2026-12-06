// The sky and the air: a dithered sky for each time of day, a sun and moon that move with
// the clock, clouds lit by the sky, stars, rain and snow, fireflies, bees, and pools of
// lantern light. Everything is drawn pixel by pixel (with ordered dithering instead of smooth
// gradients) so it sits in the same pixel-art world as the garden.

import { hash32 } from '../core/rng.js';
import { Grid, fillEllipse, toCanvas } from './pixelart.js';
import { mix } from './palette.js';

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const bayer = (x, y) => BAYER[((y % 4) + 4) % 4][((x % 4) + 4) % 4] / 16;

// ------------------------------------------------------------------ sky

const SKY_BANDS = {
  day: ['#86bde3', '#9fcbe9', '#b8d9ef', '#cfe6f3'],
  dawn: ['#3e4c80', '#6e6496', '#b47f9c', '#e8a490', '#f6cf9c'],
  dusk: ['#2a2d5c', '#5a3d72', '#a5506e', '#e07f5c', '#f3b066'],
  night: ['#0b1130', '#111a3e', '#18244c', '#202e5a'],
};

function skyColors(sky) {
  const cols = SKY_BANDS[sky.tod] ?? SKY_BANDS.day;
  const grey = { cloudy: 0.15, overcast: 0.45, rain: 0.6 }[sky.weather] ?? 0;
  return grey ? cols.map((c) => mix(c, sky.tod === 'night' ? '#1c2232' : '#97a0ae', grey)) : cols;
}

/** Paint the sky from y = 0 to `height` as colour bands blended with a dither pattern. */
export function paintSky(g, W, height, sky) {
  const cols = skyColors(sky);
  const n = cols.length;
  for (let y = 0; y < height; y++) {
    const f = (y / Math.max(1, height - 1)) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const frac = f - i;
    let runStart = 0;
    let runColor = null;
    for (let x = 0; x <= W; x++) {
      const c = x < W ? (frac > bayer(x, y) ? cols[i + 1] : cols[i]) : null;
      if (c !== runColor) {
        if (runColor) { g.fillStyle = runColor; g.fillRect(runStart, y, x - runStart, 1); }
        runStart = x;
        runColor = c;
      }
    }
  }
}

/** A soft dithered halo ring around a point (sun, moon, lamp). */
function halo(ctx, x, y, inner, width, rgb, strength) {
  for (let dy = -inner - width; dy <= inner + width; dy++) {
    for (let dx = -inner - width; dx <= inner + width; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= inner || d > inner + width) continue;
      const t = 1 - (d - inner) / width;
      if (t * 0.95 < bayer(x + dx, y + dy)) continue;
      ctx.fillStyle = `rgba(${rgb}, ${strength * (0.35 + 0.65 * t)})`;
      ctx.fillRect(x + dx, y + dy, 1, 1);
    }
  }
}

function disc(ctx, x, y, r, colorAt) {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + r * 0.6) continue;
      ctx.fillStyle = colorAt(dx, dy);
      ctx.fillRect(x + dx, y + dy, 1, 1);
    }
  }
}

/** The sun: big and orange near the horizon, small and pale when high. */
export function drawSun(ctx, x, y, sky) {
  const low = sky.tod !== 'day';
  const r = low ? 8 : 6;
  halo(ctx, x, y, r, low ? 8 : 6, low ? '255, 168, 104' : '255, 242, 196', low ? 0.45 : 0.35);
  disc(ctx, x, y, r, (dx, dy) => {
    const d = Math.hypot(dx, dy);
    if (d > r - 1.2) return low ? '#f39a5a' : '#f6d77c';
    if (dx + dy < -r * 0.6) return low ? '#ffe7b0' : '#fffbe6';
    return low ? '#ffcc84' : '#fff2c0';
  });
}

/** The moon: pale, shaded on one side, a few craters, a faint halo. */
export function drawMoon(ctx, x, y) {
  halo(ctx, x, y, 6, 6, '190, 205, 240', 0.28);
  disc(ctx, x, y, 6, (dx, dy) => {
    if (dx + dy * 0.3 > 3.2) return '#b9b9aa';
    return dx + dy < -4 ? '#fbfbf0' : '#e9e8da';
  });
  ctx.fillStyle = '#cfcdbd';
  ctx.fillRect(x - 3, y - 1, 2, 2);
  ctx.fillRect(x + 1, y + 2, 2, 1);
  ctx.fillRect(x, y - 4, 1, 1);
}

/** Stars only in the sky band; `amount` 1 at night, less at dawn and dusk. */
export function drawStars(ctx, W, top, bottom, t, amount) {
  const count = Math.floor((W / 5) * amount);
  for (let i = 0; i < count; i++) {
    const x = hash32('star', i) % W;
    const y = top + (hash32('stary', i) % Math.max(1, bottom - top));
    const twinkle = (Math.sin(t * (1.5 + (i % 5) * 0.4) + i) + 1) / 2;
    const bright = i % 9 === 0;
    ctx.fillStyle = `rgba(255, 250, 228, ${(0.3 + twinkle * 0.6) * (bright ? 1 : 0.75)})`;
    ctx.fillRect(x, y, 1, 1);
    if (bright && twinkle > 0.7) {
      ctx.fillStyle = 'rgba(255, 250, 228, 0.35)';
      ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x + 1, y, 1, 1);
      ctx.fillRect(x, y - 1, 1, 1); ctx.fillRect(x, y + 1, 1, 1);
    }
  }
}

// ------------------------------------------------------------------ clouds

const CLOUD_PAL = {
  day: ['#f7f5ef', '#d4dde0'],
  dawn: ['#ffe0d2', '#c8a2b6'],
  dusk: ['#ffcf9e', '#a9728c'],
  night: ['#454f74', '#2e3656'],
};
const cloudCache = new Map();

function cloudSprite(width, sky) {
  const heavy = sky.weather === 'overcast' || sky.weather === 'rain';
  const key = `${width}|${sky.tod}|${heavy ? 1 : sky.weather === 'cloudy' ? 2 : 0}`;
  let s = cloudCache.get(key);
  if (s) return s;
  let [top, bottom] = CLOUD_PAL[sky.tod] ?? CLOUD_PAL.day;
  if (heavy) {
    const grey = sky.tod === 'night' ? '#2a3042' : '#8d95a3';
    top = mix(top, grey, 0.55);
    bottom = mix(bottom, grey, 0.6);
  }
  const h = Math.round(width * 0.42);
  const g = new Grid(width + 4, h + 4, Math.floor((width + 4) / 2));
  for (const [fx, fy, fr] of [[-0.28, 0.45, 0.24], [0, 0.55, 0.3], [0.3, 0.4, 0.22], [-0.05, 0.28, 0.22]]) {
    const cx = fx * width;
    const cy = -fy * h;
    const r = fr * width;
    fillEllipse(g, cx, cy, r, r * 0.85, (x, y) => (y > cy + r * 0.2 ? bottom : top));
  }
  s = { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
  cloudCache.set(key, s);
  return s;
}

/** Clouds drifting across the sky band; more and bigger when the weather is worse. */
export function drawClouds(ctx, W, top, sky, t, reduce) {
  const count = { sunny: 3, cloudy: 5, overcast: 7, rain: 8 }[sky.weather] ?? 3;
  const scale = sky.weather === 'overcast' || sky.weather === 'rain' ? 1.5 : 1;
  const drift = reduce ? 0 : t * 2.2;
  for (let i = 0; i < count; i++) {
    const width = Math.round((24 + (hash32('cw', i) % 18)) * scale);
    const s = cloudSprite(width, sky);
    const base = hash32('cx', i) % (W + 80);
    const speed = 0.6 + (i % 3) * 0.25;
    const x = ((base + drift * speed) % (W + 80)) - 40;
    ctx.drawImage(s.canvas, Math.round(x - s.ox), top + (hash32('cy', i) % 16));
  }
}

// ------------------------------------------------------------------ weather

/** A few leaves (autumn) or blossom petals (spring) drifting down, tumbling as they go. */
function drawDrifters(ctx, W, H, t, kind) {
  const n = Math.floor((W * H) / (kind === 'leaf' ? 3600 : 6500)); // a few, not confetti
  const colours = kind === 'leaf' ? ['#d9772b', '#c9502f', '#e3a83c', '#a8642e'] : ['#f6c9d6', '#fbe2ea', '#efb4c6'];
  for (let i = 0; i < n; i++) {
    const speed = 7 + (hash32(kind, 'v', i) % 6);
    const y = Math.round(((hash32(kind, 'y', i) % H) + t * speed) % H);
    const x = Math.round(((hash32(kind, 'x', i) % W) + Math.sin(t * 1.2 + i) * 6 + t * 4) % W);
    ctx.fillStyle = colours[i % colours.length];
    if (Math.floor(t * 4 + i) % 2) ctx.fillRect(x, y, 2, 1); else ctx.fillRect(x, y, 1, 2);
  }
}

/** Snow in winter (unless it is sunny): three layers, far flakes small and slow, near ones bigger. Rain otherwise. */
export function drawWeather(ctx, W, H, sky, t) {
  if (sky.weather !== 'rain') {
    if (sky.season === 'autumn') drawDrifters(ctx, W, H, t, 'leaf');
    if (sky.season === 'spring' && sky.tod !== 'night') drawDrifters(ctx, W, H, t, 'petal');
  }
  if (sky.season === 'winter' && sky.weather !== 'sunny') {
    const n = Math.floor((W * H) / (sky.weather === 'cloudy' ? 1600 : 900));
    for (let i = 0; i < n; i++) {
      const layer = i % 3;
      const speed = [5, 9, 15][layer];
      const y = Math.round(((hash32('sy', i) % H) + t * speed) % H);
      const x = Math.round(((hash32('sx', i) % W) + Math.sin(t * 0.7 + i) * (2 + layer) + W) % W);
      ctx.fillStyle = `rgba(255, 255, 255, ${[0.5, 0.75, 0.95][layer]})`;
      if (layer === 2) { ctx.fillRect(x, y - 1, 1, 3); ctx.fillRect(x - 1, y, 3, 1); } else ctx.fillRect(x, y, 1, 1);
    }
  } else if (sky.weather === 'rain') {
    const n = Math.floor((W * H) / 700);
    ctx.fillStyle = 'rgba(196, 210, 232, 0.5)';
    for (let i = 0; i < n; i++) {
      const speed = 90 + (hash32('rv', i) % 40);
      const y = ((hash32('ry', i) % (H + 12)) + t * speed) % (H + 12) - 12;
      const x = ((hash32('rx', i) % W) + y * 0.3) % W;
      for (let k = 0; k < 4; k++) ctx.fillRect(Math.round(x - k * 0.3), Math.round(y - k), 1, 1);
    }
    ctx.fillStyle = 'rgba(214, 226, 244, 0.65)'; // splashes
    for (let i = 0; i < n / 5; i++) {
      const phase = (t * 2 + (hash32('sp', i) % 100) / 100) % 1;
      if (phase > 0.22) continue;
      const x = hash32('spx', i) % W;
      const y = Math.round(H * 0.35 + (hash32('spy', i) % Math.round(H * 0.65)));
      ctx.fillRect(x - 1, y, 1, 1); ctx.fillRect(x + 1, y, 1, 1); ctx.fillRect(x, y - 1, 1, 1);
    }
  }
}

// ------------------------------------------------------------------ light and life

/** A pool of warm light on the ground (an ellipse), dithered in steps like the rest of the art. */
export function drawLightPool(ctx, cx, cy, r, rgb, strength = 0.5) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x, y * 1.6) / r;
      if (d > 1) continue;
      const px = Math.round(cx + x);
      const py = Math.round(cy + y);
      const intensity = 1 - d;
      if (intensity * 1.3 < bayer(px, py)) continue;
      const level = intensity > 0.66 ? 3 : intensity > 0.33 ? 2 : 1;
      ctx.fillStyle = `rgba(${rgb}, ${strength * level * 0.22})`;
      ctx.fillRect(px, py, 1, 1);
    }
  }
  ctx.restore();
}

/** A small dithered glow around a point (a lantern's glass, a moon flower's head). */
export function drawGlow(ctx, x, y, r, rgb, strength = 0.5) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  halo(ctx, Math.round(x), Math.round(y), 1, r, rgb, strength);
  ctx.restore();
}

/** Fireflies drifting about at night. */
export function drawFireflies(ctx, W, H, t, count, seed = 'ff') {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const x = Math.round((hash32(seed, 'x', i) % W) + Math.sin(t * 0.5 + i * 1.7) * 14);
    const y = Math.round((hash32(seed, 'y', i) % H) + Math.cos(t * 0.4 + i * 2.3) * 9);
    const blink = (Math.sin(t * 3 + i * 5) + 1) / 2;
    if (blink < 0.25) continue;
    ctx.fillStyle = `rgba(200, 255, 130, ${0.18 * blink})`;
    ctx.fillRect(x - 1, y, 3, 1);
    ctx.fillRect(x, y - 1, 1, 3);
    ctx.fillStyle = `rgba(240, 255, 190, ${0.5 + 0.5 * blink})`;
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.restore();
}

// Little outlined sprites, drawn from character grids, centred on (x, y).
function drawPixels(ctx, x, y, rows, pal) {
  const ox = Math.floor(rows[0].length / 2);
  const oy = Math.floor(rows.length / 2);
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x - ox + c, y - oy + r, 1, 1);
    }
  });
}

const BEE_FRAMES = [
  ['..ww..', '.wOOw.', 'OYKYKO', 'OYKYKO', '.OOOO.'],
  ['......', '.OOOO.', 'OYKYKO', 'wYKYKw', '.OOOO.'],
];
const BEE_PAL = { O: '#2b1d16', Y: '#f6cc3c', K: '#3b2a1e', w: 'rgba(255, 255, 255, 0.92)' };

const FLY_FRAMES = [
  ['OO.....OO', 'OWO...OWO', 'OWLO.OLWO', 'OWWWBWWWO', '.OWWBWWO.', '..OO.OO..'],
  ['.OO.OO.', '.OWBWO.', 'OWLBLWO', 'OWWBWWO', '.OOBOO.', '...O...'],
  ['.O.O.', 'OWBWO', 'OWBWO', 'OLBLO', '.OBO.', '..O..'],
];

/** A bee: striped, outlined, wings beating fast. */
export function drawBee(ctx, x, y, t, i = 0) {
  drawPixels(ctx, Math.round(x), Math.round(y), BEE_FRAMES[Math.floor(t * 18 + i) % 2], BEE_PAL);
}

/** A butterfly: outlined wings with pale spots, flapping open, half and closed. */
export function drawButterfly(ctx, x, y, t, i, wing) {
  const pal = { O: '#2b1d16', B: '#2b1d16', W: wing, L: mix(wing, '#ffffff', 0.6) };
  const frame = [0, 1, 2, 1][Math.floor(t * 8 + i) % 4];
  drawPixels(ctx, Math.round(x), Math.round(y), FLY_FRAMES[frame], pal);
}

/**
 * Bees working the flowers: each hovers at one flower head for a while, then flies to the
 * next. heads = [{ x, y }] in plot coordinates.
 */
export function drawBees(ctx, heads, t) {
  if (!heads.length) return;
  for (let i = 0; i < Math.min(3, heads.length); i++) {
    const cycle = t / 3 + i * 0.37;
    const k = Math.floor(cycle);
    const phase = cycle - k;
    const a = heads[(k * 7 + i * 3) % heads.length];
    const b = heads[((k + 1) * 7 + i * 3) % heads.length];
    let x;
    let y;
    if (phase < 0.6) { // hovering at a flower
      x = a.x + Math.cos(t * 5 + i) * 3;
      y = a.y - 3 + Math.sin(t * 7 + i) * 1.5;
    } else { // flying to the next, in a little arc
      const f = (phase - 0.6) / 0.4;
      x = a.x + (b.x - a.x) * f;
      y = a.y + (b.y - a.y) * f - 3 - Math.sin(f * Math.PI) * 8;
    }
    drawBee(ctx, x, y, t, i);
  }
}
