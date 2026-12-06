// Decoration sprites, drawn from code like the plants: scarecrow, bird bath, bench,
// lantern and garden gnome. Shaded from the top left, outlined, cached as tiny canvases.

import { Grid, fillEllipse, lit, addOutline, toCanvas } from './pixelart.js';
import { graded } from './grading.js';
import { castShadow } from './sprites.js';

const WOOD = { hi: '#c29b6d', base: '#a67c52', sh: '#7a5536' };
const STONE = { hi: '#e2ddd2', base: '#bdb5a6', sh: '#8c8476' };
const WATER = { hi: '#e3f4fb', base: '#9fd0ea', sh: '#6aa6c8' };
const STRAW = { hi: '#f3dc8a', base: '#d9b54e', sh: '#a8832c' };
const SHIRT = { hi: '#d9968a', base: '#b9645a', sh: '#84423a' };
const SACK = { hi: '#f2e3c2', base: '#dcc69a', sh: '#b39d72' };
const IRON = { hi: '#7b7570', base: '#58524d', sh: '#3a3531' };
const GLOW = { hi: '#fff7cf', base: '#ffe28a', sh: '#f0b84a' };
const RED = { hi: '#ec8a7c', base: '#cf4f42', sh: '#93302a' };
const BLUE = { hi: '#9cb8e6', base: '#6a8cc9', sh: '#475f99' };
const BEARD = { hi: '#ffffff', base: '#ece7dc', sh: '#c9c1b0' };
const SKIN = '#f0c9a4';

const rect = (g, x0, y0, x1, y1, pal) => {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) g.set(x, y, x === x0 ? pal.hi : x === x1 ? pal.sh : pal.base);
  }
};

function scarecrow() {
  const g = new Grid(21, 29, 10);
  rect(g, 0, -20, 0, 0, WOOD); // the post
  for (let x = -8; x <= 8; x++) g.set(x, -15, WOOD.base); // the crossbar
  rect(g, -4, -16, 4, -8, SHIRT); // body
  for (let x = -8; x <= 8; x++) { g.set(x, -15, SHIRT.base); g.set(x, -14, SHIRT.sh); } // sleeves on the bar
  for (const x of [-9, 9]) { g.set(x, -15, STRAW.hi); g.set(x, -14, STRAW.base); g.set(x + Math.sign(x), -13, STRAW.sh); }
  for (const x of [-2, 0, 2]) g.set(x, -7, STRAW.base); // straw poking out of the shirt
  fillEllipse(g, 0, -19.5, 3.2, 3, (x, y) => lit(SACK, x, y, 0, -19.5, 3.2)); // sack head
  g.set(-1, -20, '#3b2a1e');
  g.set(1, -20, '#3b2a1e');
  for (let x = -5; x <= 5; x++) g.set(x, -23, STRAW.base); // hat brim
  rect(g, -3, -26, 3, -24, STRAW); // hat crown
  for (let x = -3; x <= 3; x++) g.set(x, -24, RED.base); // hat band
  return g;
}

function birdbath() {
  const g = new Grid(17, 17, 8);
  fillEllipse(g, 0, -0.5, 4, 1.4, (x, y) => lit(STONE, x, y, 0, -0.5, 4));
  rect(g, -1, -7, 1, -1, STONE);
  fillEllipse(g, 0, -9, 6.4, 2.4, (x, y) => lit(STONE, x, y, 0, -9, 6.4));
  fillEllipse(g, 0, -10, 4.6, 1.2, (x, y) => lit(WATER, x, y, 0, -10, 4.6));
  // A small bird perched on the rim.
  g.set(4, -12, '#7a5536'); g.set(5, -12, '#7a5536'); g.set(5, -13, '#a67c52'); g.set(6, -13, '#e8a548');
  return g;
}

function bench() {
  const g = new Grid(29, 16, 14);
  for (const x of [-10, 10]) rect(g, x - 1, -5, x, 0, WOOD); // legs
  rect(g, -12, -6, 12, -5, WOOD); // seat
  for (let x = -12; x <= 12; x++) g.set(x, -6, WOOD.hi);
  for (const x of [-10, 10]) rect(g, x - 1, -13, x, -7, WOOD); // back supports
  for (const y of [-12, -9]) for (let x = -12; x <= 12; x++) { g.set(x, y, WOOD.base); g.set(x, y - 1, WOOD.hi); } // back slats
  return g;
}

function lantern() {
  const g = new Grid(11, 24, 5);
  fillEllipse(g, 0, -0.4, 2.4, 1, (x, y) => lit(IRON, x, y, 0, -0.4, 2.4));
  rect(g, 0, -14, 0, -1, IRON); // the post
  rect(g, -2, -19, 2, -15, IRON); // lamp housing
  rect(g, -1, -18, 1, -16, GLOW); // glass
  g.set(0, -17, GLOW.hi);
  for (let x = -3; x <= 3; x++) g.set(x, -20, IRON.base); // cap
  for (let x = -1; x <= 1; x++) g.set(x, -21, IRON.hi);
  return g;
}

function gnome() {
  const g = new Grid(13, 18, 6);
  g.set(-2, 0, '#3b2a1e'); g.set(-1, 0, '#3b2a1e'); g.set(1, 0, '#3b2a1e'); g.set(2, 0, '#3b2a1e'); // boots
  fillEllipse(g, 0, -4, 3.6, 3.4, (x, y) => lit(BLUE, x, y, 0, -4, 3.6)); // body
  for (let r = 0; r < 4; r++) for (let x = -2 + Math.floor(r / 2); x <= 2 - Math.floor(r / 2); x++) g.set(x, -7 + r, r === 0 ? BEARD.hi : BEARD.base); // beard
  g.set(-1, -8, SKIN); g.set(0, -8, SKIN); g.set(1, -8, SKIN); g.set(0, -7, '#e0a98a'); // face and nose
  for (let r = 0; r < 7; r++) { // pointed red hat
    const hw = Math.floor((r + 1) / 2);
    for (let x = -hw; x <= hw; x++) g.set(x, -15 + r, x < 0 ? RED.hi : x > 0 ? RED.sh : RED.base);
  }
  return g;
}

const BUILDERS = { scarecrow, birdbath, bench, lantern, gnome };
const HEIGHT = { scarecrow: 27, birdbath: 13, bench: 14, lantern: 21, gnome: 15 };

export const DECOR_COLORS = {
  scarecrow: STRAW.base, birdbath: WATER.base, bench: WOOD.base, lantern: GLOW.base, gnome: RED.base,
};

const cache = new Map();

export function getDecorSprite(item) {
  let s = cache.get(item);
  if (!s) {
    const g = BUILDERS[item]();
    addOutline(g, '#2b1d16');
    s = { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
    cache.set(item, s);
  }
  return s;
}

export function decorHeight(item) {
  return HEIGHT[item];
}

/** Draw a decoration with its base at (x, y). */
export function drawDecor(ctx, x, y, item, alpha = 1, look = null, sun = null) {
  const s = getDecorSprite(item);
  ctx.globalAlpha = alpha;
  castShadow(ctx, x, y, [Math.min(15, s.w - 4), Math.min(11, s.w - 8)], sun);
  ctx.drawImage(graded(s.canvas, look), x - s.ox, y - (s.h - 1));
  ctx.globalAlpha = 1;
}

/** A <canvas> element showing a decoration, for the page (the decorate picker). */
export function decorThumb(item, scale = 2) {
  const s = getDecorSprite(item);
  const c = document.createElement('canvas');
  c.width = s.w;
  c.height = s.h;
  c.getContext('2d').drawImage(s.canvas, 0, 0);
  c.className = 'thumb';
  c.style.width = `${s.w * scale}px`;
  c.style.height = `${s.h * scale}px`;
  c.setAttribute('aria-hidden', 'true');
  return c;
}

/** The decoration under a plot-space point, if any. */
export function hitDecor(view, x, y) {
  for (const d of view.decor ?? []) {
    const halfW = Math.ceil(getDecorSprite(d.item).w / 2) - 1;
    if (Math.abs(x - d.x) <= halfW && y <= d.y + 3 && y >= d.y - HEIGHT[d.item] - 1) return d;
  }
  return null;
}
