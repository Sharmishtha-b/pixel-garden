// Plot geometry helpers (logical pixels).

import { CONFIG } from './config.js';

/** Plot size for a habit that has `totalCheckins` check-ins so far. Plots grow with use. */
export function plotSize(totalCheckins) {
  let size = CONFIG.PLOT_SIZES[0];
  for (const s of CONFIG.PLOT_SIZES) if (totalCheckins >= s.at) size = s;
  return { w: size.w, h: size.h };
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function inBounds(size, x, y) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size.w && y < size.h;
}

/** How much room a plant of this kind takes. */
export function kindRadius(kind = 'flower') {
  return CONFIG.KINDS[kind].radius;
}

/** The least distance allowed between two plants of these kinds. */
export function spacingBetween(kindA = 'flower', kindB = 'flower') {
  return kindRadius(kindA) + kindRadius(kindB);
}

/**
 * Can a seed of `kind` go at (x, y)? `view` is one habit's derived view (plants, weeds, size).
 * It must be inside the plot, far enough from other plants (the sum of their radii: two
 * flowers need 16, a tree and a flower 26) and clear of weeds.
 * Pass `ignoreId` when moving an existing seed so it does not block itself.
 */
export function canPlant(view, x, y, ignoreId = null, kind = 'flower') {
  if (!inBounds(view.size, x, y)) return false;
  const spot = { x, y };
  for (const p of view.plants) {
    if (p.id !== ignoreId && dist(p, spot) < spacingBetween(kind, p.kind)) return false;
  }
  for (const d of view.decor ?? []) {
    if (dist(d, spot) < kindRadius(kind) + decorRadius(d.item)) return false;
  }
  const weedClear = Math.max(CONFIG.MIN_SPACING / 2, kindRadius(kind));
  for (const w of view.weeds) {
    if (dist(w, spot) < weedClear) return false;
  }
  return true;
}

/** How much room a decoration takes. */
export function decorRadius(item) {
  return CONFIG.DECOR[item].radius;
}

/**
 * Can a decoration go at (x, y)? Like canPlant: inside the plot, clear of plants, other
 * decorations and weeds. Pass `ignoreId` when moving a decoration so it does not block itself.
 */
export function canPlaceDecor(view, x, y, item, ignoreId = null) {
  if (!inBounds(view.size, x, y)) return false;
  const spot = { x, y };
  const r = decorRadius(item);
  for (const p of view.plants) {
    if (dist(p, spot) < r + kindRadius(p.kind)) return false;
  }
  for (const d of view.decor ?? []) {
    if (d.id !== ignoreId && dist(d, spot) < r + decorRadius(d.item)) return false;
  }
  for (const w of view.weeds) {
    if (dist(w, spot) < Math.max(CONFIG.MIN_SPACING / 2, r)) return false;
  }
  return true;
}

/** Is there any spot left in the bed for a plant of this kind? (Checked on a 3-pixel grid.) */
export function hasRoom(view, kind = 'flower') {
  for (let y = 0; y < view.size.h; y += 3) {
    for (let x = 0; x < view.size.w; x += 3) {
      if (canPlant(view, x, y, null, kind)) return true;
    }
  }
  return false;
}
