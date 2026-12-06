// Painted ground: grass, tilled soil, wooden fences and wild flowers. Each painter fills
// a region of a 2D canvas context; renderers paint once into a cached canvas and reuse it.
// Noise comes from hashing coordinates, so the same seed always paints the same ground.

import { COLORS } from './palette.js';
import { hash32 } from '../core/rng.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Textured grass: 2x2 patches of three greens, with small blades. */
export function paintGrass(g, x0, y0, w, h, seed) {
  g.fillStyle = COLORS.grass;
  g.fillRect(x0, y0, w, h);
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const n = hash32(seed, 'g', x, y) % 100;
      if (n < 13) { g.fillStyle = COLORS.grassSh; g.fillRect(x0 + x, y0 + y, 2, 2); }
      else if (n > 88) { g.fillStyle = COLORS.grassHi; g.fillRect(x0 + x, y0 + y, 2, 2); }
    }
  }
  const blades = Math.floor((w * h) / 80);
  for (let i = 0; i < blades; i++) {
    const bx = hash32(seed, 'bx', i) % w;
    const by = hash32(seed, 'by', i) % h;
    g.fillStyle = COLORS.blade;
    g.fillRect(x0 + bx, y0 + by + 1, 1, 2);
    g.fillStyle = COLORS.grassHi;
    g.fillRect(x0 + bx, y0 + by, 1, 1);
  }
}

/** Tilled soil at the context origin: speckled earth, furrow ridges, a few pebbles. */
export function paintSoil(g, w, h, seed) {
  g.fillStyle = COLORS.soil;
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = hash32(seed, 's', x, y) % 100;
      if (n < 8) { g.fillStyle = COLORS.soilSh; g.fillRect(x, y, 1, 1); }
      else if (n > 92) { g.fillStyle = COLORS.soilHi; g.fillRect(x, y, 1, 1); }
    }
  }
  // Furrows: a dark groove with a light ridge below it, broken up a little.
  for (let fy = 14; fy < h - 3; fy += 16) {
    for (let x = 0; x < w; x++) {
      if (hash32(seed, 'f', x, fy) % 100 < 86) {
        g.fillStyle = COLORS.soilSh;
        g.fillRect(x, fy, 1, 2);
        g.fillStyle = COLORS.soilHi;
        g.fillRect(x, fy + 2, 1, 1);
      }
    }
  }
  for (let i = 0; i < Math.max(4, Math.floor((w * h) / 3000)); i++) {
    const px = 6 + (hash32(seed, 'px', i) % Math.max(1, w - 12));
    const py = 6 + (hash32(seed, 'py', i) % Math.max(1, h - 12));
    g.fillStyle = COLORS.pebbleSh;
    g.fillRect(px, py + 1, 3, 1);
    g.fillStyle = COLORS.pebble;
    g.fillRect(px, py, 3, 1);
    g.fillRect(px + 1, py - 1, 1, 1);
  }
  // Soft shade along the top and left edges, where the fence shadows the bed.
  g.fillStyle = 'rgba(30, 16, 8, 0.28)';
  g.fillRect(0, 0, w, 2);
  g.fillRect(0, 0, 2, h);
}

/** A wooden fence of thickness t around the rectangle (x, y, w, h), with corner and mid posts. */
export function paintFence(g, x, y, w, h, t) {
  const rail = (rx, ry, rw, rh, horizontal) => {
    g.fillStyle = COLORS.wood;
    g.fillRect(rx, ry, rw, rh);
    g.fillStyle = COLORS.woodHi;
    if (horizontal) g.fillRect(rx, ry, rw, 1); else g.fillRect(rx, ry, 1, rh);
    g.fillStyle = COLORS.woodSh;
    if (horizontal) g.fillRect(rx, ry + rh - 1, rw, 1); else g.fillRect(rx + rw - 1, ry, 1, rh);
  };

  g.fillStyle = COLORS.woodDark;
  g.fillRect(x - t - 1, y - t - 1, w + 2 * t + 2, 1);
  g.fillRect(x - t - 1, y + h + t, w + 2 * t + 2, 1);
  g.fillRect(x - t - 1, y - t - 1, 1, h + 2 * t + 2);
  g.fillRect(x + w + t, y - t - 1, 1, h + 2 * t + 2);

  rail(x - t, y - t, w + 2 * t, t, true);
  rail(x - t, y + h, w + 2 * t, t, true);
  rail(x - t, y, t, h, false);
  rail(x + w, y, t, h, false);

  const hw = Math.floor(t / 2) + 2;
  const hh = t + 3;
  const post = (cx, cy) => {
    g.fillStyle = COLORS.woodDark;
    g.fillRect(cx - hw - 1, cy - hh - 1, hw * 2 + 2, hh + 3);
    g.fillStyle = COLORS.wood;
    g.fillRect(cx - hw, cy - hh, hw * 2, hh + 1);
    g.fillStyle = COLORS.woodHi;
    g.fillRect(cx - hw, cy - hh, hw * 2, 2);
    g.fillRect(cx - hw, cy - hh, 1, hh + 1);
    g.fillStyle = COLORS.woodSh;
    g.fillRect(cx + hw - 1, cy - hh + 2, 1, hh - 1);
  };
  const xs = [x - t / 2, x + w + t / 2];
  const ys = [y - t / 2, y + h + t / 2];
  for (let px = x - t / 2 + 64; px < x + w; px += 64) post(Math.round(px), Math.round(ys[0]));
  for (let px = x - t / 2 + 64; px < x + w; px += 64) post(Math.round(px), Math.round(ys[1]));
  for (const cx of xs) for (const cy of ys) post(Math.round(cx), Math.round(cy));
}

/** Tiny wild flowers sprinkled in a region, skipping any rectangle in `avoid`. */
export function paintWildflowers(g, w, h, seed, count, avoid = []) {
  const colours = [
    ['#ffffff', '#f7c548'], ['#ffb3d1', '#f7c548'], ['#c9b8ff', '#ffffff'], ['#ffd45c', '#d98a1b'],
  ];
  for (let i = 0; i < count; i++) {
    const x = 3 + (hash32(seed, 'wx', i) % Math.max(1, w - 6));
    const y = 3 + (hash32(seed, 'wy', i) % Math.max(1, h - 6));
    if (avoid.some((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h)) continue;
    const [petal, centre] = colours[hash32(seed, 'wc', i) % colours.length];
    g.fillStyle = COLORS.blade;
    g.fillRect(x, y + 1, 1, 2);
    g.fillStyle = petal;
    g.fillRect(x - 1, y, 3, 1);
    g.fillRect(x, y - 1, 1, 3);
    g.fillStyle = centre;
    g.fillRect(x, y, 1, 1);
  }
}

// Smooth noise from hashed grid corners, for natural-looking snow drifts.
function valueNoise(seed, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const r = (a, b) => (hash32(seed, a, b) % 1000) / 1000;
  const s = (t) => t * t * (3 - 2 * t);
  const top = r(xi, yi) + (r(xi + 1, yi) - r(xi, yi)) * s(xf);
  const bottom = r(xi, yi + 1) + (r(xi + 1, yi + 1) - r(xi, yi + 1)) * s(xf);
  return top + (bottom - top) * s(yf);
}

/**
 * Lying snow over a region, in drifts: `cover` is roughly how much of the ground it hides
 * (0 to 1). Painted in 2x2 blocks with a blue-grey edge so the drifts read as soft mounds.
 */
export function paintSnow(g, x0, y0, w, h, seed, cover = 0.5) {
  const threshold = 1 - cover;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const n = valueNoise(seed, x / 16, y / 10) * 0.8 + valueNoise(`${seed}f`, x / 6, y / 5) * 0.2;
      if (n <= threshold) continue;
      const edge = n < threshold + 0.04;
      g.fillStyle = edge ? '#c6d2de' : (hash32(seed, 'sn', x, y) % 9 === 0 ? '#dde6ee' : '#eef3f7');
      g.fillRect(x0 + x, y0 + y, 2, 2);
    }
  }
}

/** Fallen autumn leaves, gathered in drifts: small two-tone shapes in orange, red, gold and brown. */
export function paintLeaves(g, x0, y0, w, h, seed, density = 1) {
  const colours = [['#d9772b', '#a8501c'], ['#c9502f', '#8f3220'], ['#e3a83c', '#b07a22'], ['#a8642e', '#704018']];
  const n = Math.floor(((w * h) / 70) * density);
  for (let i = 0; i < n; i++) {
    const x = hash32(seed, 'lx', i) % w;
    const y = hash32(seed, 'ly', i) % h;
    // Most leaves gather in drifts; only a few strays lie elsewhere.
    if (valueNoise(`${seed}drift`, x / 26, y / 16) < 0.55 && hash32(seed, 'lk', i) % 14) continue;
    const [c, dark] = colours[hash32(seed, 'lc', i) % colours.length];
    const px = x0 + x;
    const py = y0 + y;
    g.fillStyle = c;
    switch (hash32(seed, 'ls', i) % 3) {
      case 0: g.fillRect(px, py, 2, 1); g.fillStyle = dark; g.fillRect(px + 1, py + 1, 1, 1); break;
      case 1: g.fillRect(px, py, 1, 2); g.fillStyle = dark; g.fillRect(px + 1, py, 1, 1); break;
      default: g.fillRect(px, py, 2, 2); g.fillStyle = dark; g.fillRect(px + 1, py + 1, 1, 1); break;
    }
  }
}

/** How many wild flowers a season brings, relative to summer. */
export const WILDFLOWERS = Object.freeze({ spring: 3, summer: 1, autumn: 0.35, winter: 0 });
