// Trees and bushes for the edges of the scene. The map and plot views extend their
// scenery to fill whatever space the screen gives them, so these are scattered
// deterministically around the parts that are not otherwise in use.

import { COLORS, LEAF } from './palette.js';
import { Grid, fillEllipse, lit, addOutline, toCanvas } from './pixelart.js';
import { hash32 } from '../core/rng.js';

let assets = null;

function treeSprite(blossom) {
  const g = new Grid(44, 50, 22);
  for (let y = 0; y <= 13; y++) {
    for (let x = -2; x <= 2; x++) g.set(x, -y, x < 0 ? COLORS.woodHi : x > 0 ? COLORS.woodSh : COLORS.wood);
  }
  for (const [cx, cy, r] of [[0, -28, 13], [-10, -21, 9], [10, -21, 9], [0, -37, 8], [-6, -33, 8], [6, -33, 8]]) {
    fillEllipse(g, cx, cy, r, r, (x, y) => lit(LEAF, x, y, cx, cy, r));
  }
  const tag = blossom ? 'b' : 'g';
  for (let i = 0; i < (blossom ? 14 : 5); i++) {
    const x = -14 + (hash32('tree', tag, i) % 29);
    const y = -18 - (hash32('tree', tag, 'y', i) % 24);
    g.set(x, y, blossom ? (i % 3 ? '#efbccb' : '#f8dbe4') : LEAF.hi);
  }
  addOutline(g, '#2b3d1c');
  return { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
}

function bushSprite() {
  const g = new Grid(28, 18, 14);
  for (const [cx, cy, r] of [[-7, -6, 6], [7, -6, 6], [0, -8, 7]]) {
    fillEllipse(g, cx, cy, r, r, (x, y) => lit(LEAF, x, y, cx, cy, r));
  }
  for (let i = 0; i < 6; i++) g.set(-10 + (hash32('bush', i) % 21), -4 - (hash32('bush', 'y', i) % 10), '#f1d77a');
  addOutline(g, '#2b3d1c');
  return { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
}

/** A copy of a sprite with snow lying along every upper edge (just inside the outline). */
function snowCapped(sprite) {
  const c = document.createElement('canvas');
  c.width = sprite.w;
  c.height = sprite.h;
  const ctx = c.getContext('2d');
  ctx.drawImage(sprite.canvas, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const opaque = (x, y) => y >= 0 && d[(y * c.width + x) * 4 + 3] > 0;
  const paint = (x, y, [r, g, b]) => { const i = (y * c.width + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; };
  for (let x = 0; x < c.width; x++) {
    for (let y = 1; y < c.height - 2; y++) {
      // An outline pixel with open air above it: the two pixels under it get snow.
      if (opaque(x, y) && !opaque(x, y - 1) && opaque(x, y + 1)) {
        paint(x, y + 1, [242, 246, 250]);
        if (opaque(x, y + 2) && (x + y) % 3) paint(x, y + 2, [214, 224, 234]);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: c, w: sprite.w, h: sprite.h, ox: sprite.ox };
}

export function sceneryAssets() {
  if (!assets) {
    const tree = treeSprite(false);
    const bush = bushSprite();
    assets = { blossomTree: treeSprite(true), tree, bush, snowTree: snowCapped(tree), snowBush: snowCapped(bush) };
  }
  return assets;
}

/** Which tree and bush sprites suit the season: blossom in spring, snow caps in winter. */
export function seasonalScenery(season, roll = 0) {
  const a = sceneryAssets();
  if (season === 'winter') return { tree: a.snowTree, bush: a.snowBush };
  if (season === 'spring' || (season === 'summer' && roll % 3 === 0)) return { tree: a.blossomTree, bush: a.bush };
  return { tree: a.tree, bush: a.bush };
}

const hits = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Scatter trees and bushes over a W x H region, keeping out of every rectangle in `keepOut`
 * and above `top`. The same seed always gives the same arrangement.
 */
export function scatterScenery(g, W, H, keepOut, seed, top = 0, season = 'summer') {
  const items = [];
  const stepX = 46;
  const stepY = 38;
  for (let cy = top; cy < H; cy += stepY) {
    for (let cx = 0; cx < W; cx += stepX) {
      const n = hash32(seed, 'scatter', cx, cy);
      if (n % 100 > 62) continue;
      const x = cx + 14 + ((n >>> 8) % 20);
      const y = cy + 30 + ((n >>> 16) % 14);
      const r = (n >>> 4) % 10;
      const { tree, bush } = seasonalScenery(season, n >>> 12);
      const sprite = r < 4 ? tree : bush;
      const rect = { x: x - sprite.ox, y: y - sprite.h + 1, w: sprite.w, h: sprite.h };
      if (rect.x < 0 || rect.x + rect.w > W || y > H || rect.y < top - 8) continue;
      if (keepOut.some((k) => hits(rect, k))) continue;
      items.push({ sprite, x, y });
    }
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) g.drawImage(it.sprite.canvas, it.x - it.sprite.ox, it.y - (it.sprite.h - 1));
}
