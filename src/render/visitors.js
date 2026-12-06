// Visitors and seasonal surprises, all small outlined pixel sprites drawn from character grids:
// a cat napping in the garden you tend most, a hedgehog on night walks after a long streak, a
// bird at the bird bath, a snowman in winter, pumpkins in autumn, a rainbow after rain, and
// constellations made from each garden's best streak. All cosmetic and derived from the log.

import { rngFor } from '../core/rng.js';

/**
 * Draw a sprite grid with its bottom centre at (x, y), each cell k x k pixels (the garden view
 * draws visitors at 2x so they read clearly next to the plants). `look` recolours for the light.
 */
function sprite(ctx, x, y, rows, pal, look, k = 1) {
  const ox = Math.floor((rows[0].length * k) / 2);
  const top = y - rows.length * k + 1;
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === '.') continue;
      const col = pal[ch];
      ctx.fillStyle = look && col.startsWith('#') ? look.hex(col) : col;
      ctx.fillRect(Math.round(x) - ox + c * k, top + r * k, k, k);
    }
  });
}

const INK = '#2b1d16';

// ------------------------------------------------------------------ the cat

const CAT = [
  '..O.O.......',
  '.OFOFO......',
  '.OFEFFOOOO..',
  'OWFFFSFSFFO.',
  'OWWFFFFFFFFO',
  '.OOOOOOOOOO.',
];
const CAT_PAL = { O: INK, F: '#e8a35a', S: '#c97a35', W: '#fff3e0', E: INK };

/** A ginger cat curled up asleep, with a little "z" drifting up now and then. */
export function drawCat(ctx, x, y, t, look, reduce = false, k = 1) {
  sprite(ctx, x, y, CAT, CAT_PAL, look, k);
  if (reduce) return;
  const phase = (t * 0.6) % 1;
  const zx = Math.round(x - 4 * k + phase * 3 * k);
  const zy = Math.round(y - 7 * k - 1 - phase * 8);
  ctx.fillStyle = `rgba(255, 255, 255, ${1 - phase})`;
  ctx.fillRect(zx, zy, 3, 1);
  ctx.fillRect(zx + 1, zy + 1, 1, 1);
  ctx.fillRect(zx, zy + 2, 3, 1);
}

// ------------------------------------------------------------------ the hedgehog

const HOG = [
  ['..OOOOO...', '.OSKSKSO..', 'OSKSKSKSO.', 'OKSKSKSSFO', '.OOOOOOFFN', '..O...OO..'],
  ['..OOOOO...', '.OSKSKSO..', 'OSKSKSKSO.', 'OKSKSKSSFO', '.OOOOOOFFN', '...O.O....'],
];
const HOG_PAL = { O: INK, S: '#8a6a4a', K: '#5e4530', F: '#e8c9a0', N: INK };

/** A hedgehog snuffling along, legs ticking as it walks. */
export function drawHedgehog(ctx, x, y, t, look, k = 1) {
  sprite(ctx, x, y, HOG[Math.floor(t * 4) % 2], HOG_PAL, look, k);
}

// ------------------------------------------------------------------ the bird at the bath

const BIRD = [
  ['..OO..', '.OBBO.', 'OBBBBA', '.OBWO.', '..O...'],
  ['......', '..OO..', '.OBBOA', 'OBBBWO', '.OOOO.'],
];
const BIRD_PAL = { O: INK, B: '#9a6a44', W: '#f3e6d0', A: '#e8a548' };

/** A sparrow perched on the bird bath rim, dipping in now and then with a splash. */
export function drawBirdAtBath(ctx, x, y, t, look) {
  const dipping = Math.sin(t * 1.3) > 0.7;
  sprite(ctx, x, y, BIRD[dipping ? 1 : 0], BIRD_PAL, look);
  if (dipping) {
    ctx.fillStyle = 'rgba(190, 225, 245, 0.95)';
    ctx.fillRect(x - 4, y - 2, 1, 1);
    ctx.fillRect(x - 2, y - 4, 1, 1);
    ctx.fillRect(x + 1, y - 5, 1, 1);
  }
}

// ------------------------------------------------------------------ winter and autumn

const SNOWMAN = [
  '...OOO...', '..OHHHO..', '.OOOOOOO.', '..OWWWO..', '.OWKWKWO.', '.OWWCCWO.', '..ORRRO..',
  '.OWWWWWO.', 'OWWKWWWSO', 'OWWWWWWSO', '.OWWKWWO.', '.OWWWWSO.', 'OWWWWWWSO', 'OWWWWWWSO', '.OOOOOOO.',
];
const SNOWMAN_PAL = { O: INK, H: '#3b2a1e', W: '#f4f7fa', S: '#c8d4e0', K: INK, C: '#f08a3a', R: '#cf4f42' };

export function drawSnowman(ctx, x, y, look, k = 1) {
  sprite(ctx, x, y, SNOWMAN, SNOWMAN_PAL, look, k);
}

const PUMPKIN = ['...G...', '.OOGOO.', 'OPpPpPO', 'OPpPpPO', '.OOOOO.'];
const PUMPKIN_PAL = { O: INK, P: '#e8862e', p: '#c96a1a', G: '#5e7a2e' };

export function drawPumpkin(ctx, x, y, look, k = 1) {
  sprite(ctx, x, y, PUMPKIN, PUMPKIN_PAL, look, k);
}

// ------------------------------------------------------------------ sky surprises

/** A rainbow after rain: soft bands arcing over the hills. */
export function drawRainbow(ctx, cx, cy, radius) {
  const bands = ['#e85a5a', '#f2a03c', '#f3d65a', '#7cc46a', '#5aa8e0', '#8a6ad0'];
  ctx.save();
  ctx.globalAlpha = 0.5;
  bands.forEach((col, i) => {
    const r = radius - i;
    ctx.fillStyle = col;
    for (let a = Math.PI * 1.05; a <= Math.PI * 1.95; a += 0.6 / r) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
  });
  ctx.restore();
}

/**
 * Constellations: each garden's best streak becomes a small figure of stars in the night sky,
 * one more star for every week of its best streak (3 to 10 stars). gardens = [{ seed, best }].
 */
export function drawConstellations(ctx, W, top, bottom, gardens, t) {
  const shown = gardens.filter((g) => g.best >= 5);
  shown.forEach((g, i) => {
    const rng = rngFor(g.seed, 'stars');
    const left = (i / shown.length) * W;
    const width = W / shown.length;
    const count = Math.min(10, 3 + Math.floor(g.best / 7));
    let x = left + width * (0.3 + rng() * 0.4);
    let y = top + (bottom - top) * (0.3 + rng() * 0.3);
    const stars = [];
    for (let k = 0; k < count; k++) {
      stars.push({ x: Math.round(x), y: Math.round(y) });
      const a = rng() * Math.PI * 2;
      const step = 6 + rng() * 5;
      x = Math.min(left + width - 4, Math.max(left + 4, x + Math.cos(a) * step));
      y = Math.min(bottom - 2, Math.max(top + 2, y + Math.sin(a) * step * 0.6));
    }
    ctx.fillStyle = 'rgba(190, 205, 255, 0.35)';
    for (let k = 1; k < stars.length; k++) { // faint dotted lines joining the stars
      const a = stars[k - 1];
      const b = stars[k];
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      for (let s = 1; s < n; s += 2) ctx.fillRect(Math.round(a.x + ((b.x - a.x) * s) / n), Math.round(a.y + ((b.y - a.y) * s) / n), 1, 1);
    }
    stars.forEach((s, k) => {
      const tw = (Math.sin(t * 2 + k * 1.3 + i) + 1) / 2;
      ctx.fillStyle = `rgba(255, 248, 220, ${0.65 + tw * 0.35})`;
      ctx.fillRect(s.x, s.y, 1, 1);
      if (tw > 0.5) { ctx.fillRect(s.x - 1, s.y, 3, 1); ctx.fillRect(s.x, s.y - 1, 1, 3); }
    });
  });
}
