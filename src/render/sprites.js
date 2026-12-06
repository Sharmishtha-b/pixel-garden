// Plant sprites, drawn from code: flowers, shrubs and trees. Each species has its own shape;
// every shape is shaded (light from the top left), given a dark outline, and cached as a
// tiny canvas. A plant looks slightly different per variant (lean, size, tint) so a bed
// never looks stamped. Everything that draws a plant goes through drawPlant().

import {
  COLORS, FAMILY_COLORS, GOLD, RARE, STEM, LEAF, SOIL, SEED, TRUNK, MOODS, mix, mixPal,
} from './palette.js';
import {
  Grid, fillEllipse, line, lit, addOutline, shearRows, toCanvas,
} from './pixelart.js';
import { hash32 } from '../core/rng.js';
import { CONFIG } from '../core/config.js';
import { graded } from './grading.js';

const TAU = Math.PI * 2;

// Grid size per kind and stage, and the plant's height in pixels (for hit-testing).
const SEED_SPEC = { w: 9, h: 6, ox: 4, height: 4 };
const SPECS = {
  flower: {
    seed: SEED_SPEC,
    sprout: { w: 13, h: 11, ox: 6, height: 9 },
    bud: { w: 15, h: 18, ox: 7, height: 15 },
    bloom: { w: 21, h: 23, ox: 10, height: 20 },
    mature: { w: 27, h: 32, ox: 13, height: 29 },
  },
  shrub: {
    seed: SEED_SPEC,
    sprout: { w: 13, h: 11, ox: 6, height: 9 },
    bud: { w: 17, h: 14, ox: 8, height: 12 },
    bloom: { w: 23, h: 18, ox: 11, height: 16 },
    mature: { w: 29, h: 24, ox: 14, height: 21 },
  },
  tree: {
    seed: SEED_SPEC,
    sprout: { w: 13, h: 12, ox: 6, height: 10 },
    bud: { w: 21, h: 22, ox: 10, height: 19 },
    bloom: { w: 29, h: 32, ox: 14, height: 29 },
    mature: { w: 37, h: 42, ox: 18, height: 39 },
  },
};

export const STAGES = Object.keys(SPECS.flower);

export function plantHeight(stage, kind = 'flower') {
  return SPECS[kind][stage].height;
}

/** The stage that shows a species best in a small preview (packets, cards). */
export function previewStage(family) {
  return CONFIG.SPECIES[family] === 'tree' ? 'bloom' : 'mature';
}

// ------------------------------------------------------------------ palettes

function palFor(family, state, golden, variant, mood = null, rare = null) {
  const f = FAMILY_COLORS[family];
  const kind = CONFIG.SPECIES[family];
  let petal = golden ? GOLD.petalPal : f.petalPal;
  let center = golden ? GOLD.centerPal : f.centerPal;
  let leaf = golden && kind !== 'flower' ? GOLD.leafPal : (f.leafPal ?? LEAF);
  if (rare && RARE[rare]) {
    petal = RARE[rare].petalPal;
    center = RARE[rare].centerPal;
  }
  let stem = STEM;
  let trunk = TRUNK;

  const tint = [0, 0.07, -0.07, 0.12, -0.1, 0.04][variant];
  if (tint) {
    const to = tint > 0 ? '#ffffff' : '#000000';
    petal = mixPal(petal, to, Math.abs(tint));
    center = mixPal(center, to, Math.abs(tint) * 0.5);
  }
  // Mood tints the blossom: cool for a rough day, warm and bright for a great one.
  const tintForMood = mood === null || mood === undefined ? null : MOODS[mood];
  if (tintForMood && tintForMood.strength) {
    petal = mixPal(petal, tintForMood.color, tintForMood.strength);
    center = mixPal(center, tintForMood.color, tintForMood.strength * 0.6);
  }
  if (state === 'wilt') {
    petal = mixPal(petal, COLORS.wilt, 0.55);
    center = mixPal(center, COLORS.wilt, 0.5);
    stem = mixPal(stem, COLORS.wilt, 0.4);
    leaf = mixPal(leaf, COLORS.wilt, 0.45);
    trunk = mixPal(trunk, COLORS.wilt, 0.2);
  } else if (state === 'dust') {
    petal = mixPal(petal, COLORS.dust, 0.35);
    center = mixPal(center, COLORS.dust, 0.3);
    stem = mixPal(stem, COLORS.dust, 0.25);
    leaf = mixPal(leaf, COLORS.dust, 0.3);
    trunk = mixPal(trunk, COLORS.dust, 0.15);
  }
  // A touch of warm grey keeps every species harmonious with the scene.
  if (!rare) petal = mixPal(petal, '#cfc3ae', 0.06);
  const ink = mix(kind === 'flower' ? petal.sh : leaf.sh, '#1c120d', 0.72);
  return { petal, center, stem, leaf, trunk, soil: SOIL, seed: SEED, ink };
}

// ------------------------------------------------------------------ parts

const petalAt = (pal, cx, cy, radius) => (x, y) => lit(pal, x, y, cx, cy, radius);

function drawStem(g, pal, height, lean, width) {
  for (let y = 0; y <= height; y++) {
    const x = Math.round(lean * (y / height) ** 2);
    g.set(x, -y, y > height * 0.65 ? pal.stem.hi : pal.stem.base);
    if (width === 2) g.set(x + 1, -y, pal.stem.sh);
  }
  return Math.round(lean);
}

const stemX = (lean, y, height) => Math.round(lean * (y / height) ** 2);

function drawLeaf(g, pal, x, y, side, len) {
  const cx = x + side * len * 0.55;
  const cy = y - len * 0.3;
  fillEllipse(g, cx, cy, len * 0.62, Math.max(1.1, len * 0.26),
    (px, py) => lit(pal.leaf, px, py, cx, cy, len * 0.6), side > 0 ? -0.5 : 0.5);
}

function drawMound(g, pal, rx) {
  fillEllipse(g, 0, -0.4, rx, 1.3, (x, y) => (y < -0.4 ? pal.soil.hi : pal.soil.base));
}

/** A repeatable pseudo-random point inside an ellipse, for scattering blossoms, fruit and berries. */
function pointIn(family, variant, i, cx, cy, rx, ry) {
  const n = hash32(family, variant, 'd', i);
  const angle = (n % 628) / 100;
  const r = Math.sqrt(((n >>> 10) % 100) / 100);
  return [Math.round(cx + Math.cos(angle) * rx * r * 0.92), Math.round(cy + Math.sin(angle) * ry * r * 0.92)];
}

// ------------------------------------------------------------------ flower heads
// (hx, hy) is the head centre; r is its radius in pixels.

function headDaisy(g, pal, hx, hy, r) {
  const n = r >= 5.5 ? 12 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2;
    const cx = hx + Math.cos(a) * r * 0.58;
    const cy = hy + Math.sin(a) * r * 0.58;
    fillEllipse(g, cx, cy, r * 0.5, Math.max(1.0, r * 0.2), petalAt(pal.petal, cx, cy, r * 0.5), a);
  }
  fillEllipse(g, hx, hy, r * 0.4, r * 0.4, petalAt(pal.center, hx, hy, r * 0.4));
}

function headTulip(g, pal, hx, hy, r) {
  const petal = (cx, cy, rx, ry, a) => fillEllipse(g, cx, cy, rx, ry, petalAt(pal.petal, cx, cy, ry), a);
  // Two tall back petals make the pointed tips; a shorter front petal sits lower between them.
  petal(hx - r * 0.45, hy - r * 0.05, r * 0.46, r * 1.05, -0.22);
  petal(hx + r * 0.45, hy - r * 0.05, r * 0.46, r * 1.05, 0.22);
  petal(hx, hy + r * 0.3, r * 0.55, r * 0.75, 0);
}

function headPoppy(g, pal, hx, hy, r) {
  for (const [ox, oy] of [[-0.45, 0.35], [0.45, 0.35], [-0.45, -0.3], [0.45, -0.3]]) {
    const cx = hx + ox * r;
    const cy = hy + oy * r;
    fillEllipse(g, cx, cy, r * 0.62, r * 0.6, petalAt(pal.petal, cx, cy, r * 0.6));
  }
  fillEllipse(g, hx, hy, r * 0.28, r * 0.28, petalAt(pal.center, hx, hy, r * 0.28));
  g.set(hx - 1, hy - 1, pal.center.hi);
}

function headSunflower(g, pal, hx, hy, r) {
  const n = r >= 5.5 ? 14 : 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const cx = hx + Math.cos(a) * r * 0.72;
    const cy = hy + Math.sin(a) * r * 0.72;
    fillEllipse(g, cx, cy, r * 0.42, 1.15, petalAt(pal.petal, cx, cy, r * 0.42), a);
  }
  fillEllipse(g, hx, hy, r * 0.58, r * 0.58, (x, y) => {
    if (((x * 7 + y * 13) & 7) === 0) return pal.center.hi;
    return (x + y) & 1 ? pal.center.base : pal.center.sh;
  });
}

function headLavender(g, pal, hx, hy, r) {
  const n = Math.max(4, Math.round(r) + 1);
  for (let k = 0; k < n; k++) {
    const y = hy - k * 2;
    const x = hx + (k % 2 === 0 ? -1 : 1) * (k === n - 1 ? 0 : 1);
    const size = k >= n - 2 ? 0.9 : 1.4;
    fillEllipse(g, x, y, size, size + 0.5, petalAt(pal.petal, x, y, 1.6));
  }
}

function headBell(g, pal, hx, hy, r) {
  // Three small bells hanging from arched stalks: narrow neck, flared skirt, light rim.
  for (const [ox, oy] of [[-1.25, 0.2], [1.25, 0.55], [0.05, -0.95]]) {
    const bx = Math.round(hx + ox * r);
    const by = Math.round(hy + oy * r);
    const neckTop = by - Math.round(r * 0.5);
    line(g, hx, hy, bx, neckTop, pal.stem.base);
    fillEllipse(g, bx, by, r * 0.34, r * 0.5, petalAt(pal.petal, bx, by, r * 0.5));
    fillEllipse(g, bx, by + r * 0.42, r * 0.62, r * 0.3, petalAt(pal.petal, bx, by + r * 0.4, r * 0.5));
    for (const dx of [-1, 0, 1]) g.set(bx + dx * Math.round(r * 0.5), by + Math.round(r * 0.7), pal.center.base);
  }
}

function headLily(g, pal, hx, hy, r) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU - TAU / 4;
    const cx = hx + Math.cos(a) * r * 0.55;
    const cy = hy + Math.sin(a) * r * 0.55;
    fillEllipse(g, cx, cy, r * 0.62, Math.max(1.2, r * 0.3), petalAt(pal.petal, cx, cy, r * 0.6), a);
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.4;
    line(g, hx, hy, hx + Math.cos(a) * r * 0.5, hy + Math.sin(a) * r * 0.5, pal.center.hi);
    g.set(hx + Math.cos(a) * r * 0.55, hy + Math.sin(a) * r * 0.55, pal.center.base);
  }
  g.set(hx, hy, pal.center.sh);
}

function headCosmos(g, pal, hx, hy, r) {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    const cx = hx + Math.cos(a) * r * 0.58;
    const cy = hy + Math.sin(a) * r * 0.58;
    fillEllipse(g, cx, cy, r * 0.52, r * 0.4, petalAt(pal.petal, cx, cy, r * 0.5), a);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + TAU / 16;
    g.set(hx + Math.cos(a) * r * 1.0, hy + Math.sin(a) * r * 1.0, null);
  }
  fillEllipse(g, hx, hy, r * 0.32, r * 0.32, petalAt(pal.center, hx, hy, r * 0.3));
}

const HEADS = {
  daisy: headDaisy,
  tulip: headTulip,
  poppy: headPoppy,
  sunflower: headSunflower,
  lavender: headLavender,
  bellflower: headBell,
  lily: headLily,
  cosmos: headCosmos,
};

function buildBud(g, pal, family, x, stemH) {
  if (family === 'lavender') {
    for (let k = 0; k < 3; k++) fillEllipse(g, x, -(stemH + k * 2), 1.1, 1.5, petalAt(pal.petal, x, -(stemH + k * 2), 1.5));
    return;
  }
  const cy = -(stemH + 2.5);
  fillEllipse(g, x, cy, 2.3, 3.3, petalAt(pal.petal, x, cy, 3));
  g.set(x - 1, -stemH, pal.leaf.base);
  g.set(x + 1, -stemH, pal.leaf.sh);
  g.set(x, -(stemH - 1), pal.leaf.base);
}

function buildFlower(g, pal, family, stage, variant) {
  const lean = [0, 1, -1, 2, -2, 1][variant];
  const jitter = variant % 3 === 2 ? 0.6 : variant % 3 === 1 ? -0.4 : 0;

  if (stage === 'sprout') {
    drawMound(g, pal, 3);
    const l = Math.round(lean * 0.5);
    const top = drawStem(g, pal, 4, l, 1);
    drawLeaf(g, pal, top, -4, -1, 4);
    drawLeaf(g, pal, top, -5, 1, 4);
    g.set(top, -5, pal.stem.hi);
  } else if (stage === 'bud') {
    drawMound(g, pal, 3);
    const l = Math.round(lean * 0.7);
    const top = drawStem(g, pal, 8, l, 1);
    drawLeaf(g, pal, stemX(l, 3, 8), -3, -1, 5);
    drawLeaf(g, pal, stemX(l, 5, 8), -5, 1, 5);
    buildBud(g, pal, family, top, 8);
  } else {
    const mature = stage === 'mature';
    const stemH = mature ? 13 : 9;
    const r = (mature ? 6 : 4) + jitter;
    const l = mature ? lean : Math.round(lean * 0.7);
    const top = drawStem(g, pal, stemH, l, 2);
    drawLeaf(g, pal, stemX(l, 3, stemH), -3, -1, mature ? 7 : 6);
    drawLeaf(g, pal, stemX(l, 6, stemH), -6, 1, mature ? 7 : 6);
    if (mature) drawLeaf(g, pal, stemX(l, 9, stemH), -9, -1, 5);
    const hy = family === 'lavender' ? -stemH : -(stemH + Math.round(r * 0.8));
    HEADS[family](g, pal, top, hy, r);
  }
}

// ------------------------------------------------------------------ shrubs

const SHRUB_BLOBS = [[-7, -5, 7, 5.5], [7, -5, 7, 5.5], [0, -9, 8, 7], [-3, -3, 6, 4.5], [4, -3, 6, 4.5]];

function buildShrub(g, pal, family, stage, variant) {
  if (stage === 'sprout') {
    drawMound(g, pal, 3.4);
    const l = [0, 1, -1, 1, -1, 0][variant];
    line(g, 0, -1, l, -5, pal.trunk.base);
    line(g, 0, -2, -2, -4, pal.trunk.base);
    drawLeaf(g, pal, l, -5, 1, 4);
    drawLeaf(g, pal, l, -4, -1, 4);
    drawLeaf(g, pal, 0, -3, 1, 3);
    return;
  }
  const f = { bud: 0.55, bloom: 0.8, mature: 1 }[stage];
  const j = [0, 0.6, -0.5, 0.3, -0.3, 0.5][variant];
  drawMound(g, pal, 3 + 5 * f);
  for (const dx of [-3, 0, 3]) line(g, Math.round(dx * f), 0, Math.round(dx * f * 0.6), Math.round(-4 * f - 1), pal.trunk.base);
  for (const [cx, cy, rx, ry] of SHRUB_BLOBS) {
    const X = cx * f;
    const Y = cy * f - 1;
    const RX = Math.max(2.2, rx * f + j);
    const RY = Math.max(2, ry * f + j * 0.7);
    fillEllipse(g, X, Y, RX, RY, (x, y) => lit(pal.leaf, x, y, X, Y, Math.max(RX, RY)));
  }

  const count = { bud: 3, bloom: 7, mature: 12 }[stage];
  for (let i = 0; i < count; i++) {
    const [x, y] = pointIn(family, variant, i, 0, -8 * f - 1, 12 * f, 8 * f);
    if (family === 'hydrangea') {
      if (stage === 'bud') { g.set(x, y, pal.petal.base); continue; }
      const R = 1.8 + f;
      const tone = i % 4 === 0 ? pal.center : pal.petal; // a few pink mopheads among the blue
      fillEllipse(g, x, y, R, R * 0.85, petalAt(tone, x, y, R));
    } else if (family === 'rosebush') {
      if (stage === 'bud') { g.set(x, y, pal.petal.sh); g.set(x, y - 1, pal.petal.base); continue; }
      fillEllipse(g, x, y, 1.7, 1.7, petalAt(pal.petal, x, y, 1.7));
      g.set(x, y, pal.center.base);
      g.set(x - 1, y - 1, pal.petal.hi);
    } else { // berry bush
      if (stage === 'bud') { g.set(x, y, pal.leaf.hi); continue; }
      fillEllipse(g, x, y, 1.1, 1.1, petalAt(pal.petal, x, y, 1.1));
      g.set(x - 1, y - 1, pal.center.hi);
    }
  }
}

// ------------------------------------------------------------------ trees

// Canopy circles [x, y, radius] relative to the top of the trunk, for a full-grown tree.
const TREE_CANOPY = [[0, -9, 11], [-9, -4, 8], [9, -4, 8], [0, -17, 8], [-5, -13, 8], [5, -13, 8]];

function drawTrunk(g, pal, height, halfWidth) {
  for (let y = 0; y <= height; y++) {
    const w = y < 2 ? halfWidth + 1 : halfWidth; // a little flare at the roots
    for (let x = -w; x <= w; x++) g.set(x, -y, x < 0 ? pal.trunk.hi : x > 0 ? pal.trunk.sh : pal.trunk.base);
  }
}

function drawPineTiers(g, pal, tiers, scale, trunkH) {
  const baseY = -trunkH + 2;
  const tierH = 9 * scale;
  for (let i = 0; i < tiers; i++) {
    const halfW = 12 * scale * 0.78 ** i;
    const topY = baseY - i * tierH * 0.62 - tierH;
    for (let dy = 0; dy <= tierH; dy++) {
      const hw = Math.round(halfW * (dy / tierH));
      const y = Math.round(topY + dy);
      for (let x = -hw; x <= hw; x++) {
        g.set(x, y, x < -hw * 0.3 ? pal.leaf.hi : x > hw * 0.35 ? pal.leaf.sh : pal.leaf.base);
      }
      if (dy % 3 === 0 && hw > 1) { g.set(-hw - 1, y, pal.leaf.sh); g.set(hw + 1, y, pal.leaf.sh); }
    }
  }
}

function buildTree(g, pal, family, stage, variant) {
  if (stage === 'sprout') {
    drawMound(g, pal, 3);
    for (let y = 1; y <= 5; y++) g.set(0, -y, pal.trunk.base);
    drawLeaf(g, pal, 0, -5, -1, 4);
    drawLeaf(g, pal, 0, -4, 1, 4);
    g.set(0, -6, pal.leaf.hi);
    return;
  }
  const s = { bud: 0.45, bloom: 0.72, mature: 1 }[stage];
  const j = [0, 0.7, -0.6, 0.4, -0.4, 0.6][variant] * s;
  drawMound(g, pal, 3 + 3 * s);

  if (family === 'pine') {
    const trunkH = Math.round(7 * s) + 1;
    drawTrunk(g, pal, trunkH, stage === 'mature' ? 1 : 0);
    drawPineTiers(g, pal, { bud: 2, bloom: 3, mature: 4 }[stage], s, trunkH);
    if (stage === 'mature') {
      for (let i = 0; i < 5; i++) {
        const [x, y] = pointIn(family, variant, i, 0, -trunkH - 12, 8, 8);
        g.set(x, y, pal.petal.base);
        g.set(x, y + 1, pal.petal.sh);
      }
    }
    return;
  }

  const trunkH = Math.round(14 * s);
  drawTrunk(g, pal, trunkH, stage === 'mature' ? 2 : stage === 'bloom' ? 1 : 0);
  for (const [cx, cy, r] of TREE_CANOPY) {
    const X = cx * s;
    const Y = -trunkH + cy * s;
    const R = Math.max(2.5, r * s + j);
    fillEllipse(g, X, Y, R, R, (x, y) => lit(pal.leaf, x, y, X, Y, R));
  }

  const centerY = -trunkH - 13 * s;
  if (family === 'cherry') {
    const count = { bud: 3, bloom: 12, mature: 24 }[stage];
    for (let i = 0; i < count; i++) {
      const [x, y] = pointIn(family, variant, i, 0, centerY, 14 * s, 14 * s);
      g.set(x, y, i % 3 ? pal.petal.base : pal.petal.hi);
      if (i % 2 === 0) g.set(x + 1, y, pal.center.base);
    }
  } else if (family === 'apple') {
    const count = { bud: 0, bloom: 4, mature: 8 }[stage];
    for (let i = 0; i < count; i++) {
      const [x, y] = pointIn(family, variant, i, 0, centerY + 2, 12 * s, 11 * s);
      fillEllipse(g, x, y, 1.4, 1.4, petalAt(pal.petal, x, y, 1.4));
      g.set(x - 1, y - 1, pal.center.hi);
    }
  }
}

// ------------------------------------------------------------------ building a sprite

function build(family, stage, variant, state, golden, mood = null, rare = null) {
  const kind = CONFIG.SPECIES[family];
  const spec = SPECS[kind][stage];
  const pal = palFor(family, state, golden, variant, mood, rare);
  let g = new Grid(spec.w, spec.h, spec.ox);

  if (stage === 'seed') {
    drawMound(g, pal, 3.4);
    g.set(0, -2, pal.seed.hi);
    g.set(0, -1, pal.seed.base);
    g.set(1, -1, pal.seed.sh);
  } else if (kind === 'flower') {
    buildFlower(g, pal, family, stage, variant);
  } else if (kind === 'shrub') {
    buildShrub(g, pal, family, stage, variant);
  } else {
    buildTree(g, pal, family, stage, variant);
  }

  if (state === 'wilt' && stage !== 'seed') {
    // Flowers bow right over; sturdier plants only sag a little (their foliage greys instead).
    const bend = kind === 'flower' ? 0.34 : 0.1;
    g = shearRows(g, (lift) => -Math.round(spec.height * bend * lift * lift));
  }
  addOutline(g, pal.ink);
  return { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
}

const cache = new Map();

export function getSprite(family, stage, variant = 0, state = 'normal', golden = false, mood = null, rare = null) {
  const key = `${family}|${stage}|${variant}|${state}|${golden ? 1 : 0}|${mood ?? '-'}|${rare ?? '-'}`;
  let sprite = cache.get(key);
  if (!sprite) {
    sprite = build(family, stage, variant, state, golden, mood, rare);
    cache.set(key, sprite);
  }
  return sprite;
}

// ------------------------------------------------------------------ drawing

const SHADOW = { flower: [9, 7], shrub: [15, 11], tree: [21, 15] };

/**
 * A low shadow at the base, stretched away from the sun: long when the sun is low (morning
 * shadows point right, evening ones left), short at noon, and only a faint smudge at night.
 */
export function castShadow(ctx, x, y, [w1, w2], sun) {
  const up = sun?.up ?? true;
  const len = up ? (sun?.len ?? 1) : 0;
  const dir = sun?.dir ?? 1;
  ctx.fillStyle = up ? 'rgba(30, 18, 10, 0.24)' : 'rgba(8, 10, 30, 0.2)';
  const half = Math.round(len * 0.6);
  ctx.fillRect(x - Math.floor(w1 / 2) + (dir < 0 ? -len : 0), y, w1 + len, 1);
  ctx.fillRect(x - Math.floor(w2 / 2) + (dir < 0 ? -half : 0), y + 1, w2 + half, 1);
}

/**
 * Draw one plant with its base at (x, y).
 * o.t: time in seconds. o.amp: sway in pixels (0 for none). o.alpha: opacity.
 * Higher rows sway more than the base, which reads as a gentle breeze.
 */
export function drawPlant(ctx, x, y, plant, family, o = {}) {
  const state = plant.drooping ? 'wilt' : plant.dusty ? 'dust' : 'normal';
  const variant = hash32(plant.id) % 6;
  const sprite = getSprite(family, plant.stage, variant, state, Boolean(plant.milestone), plant.mood ?? null, plant.rare ?? null);
  const kind = CONFIG.SPECIES[family];
  const amp = (o.amp ?? 0) * (kind === 'tree' ? 0.45 : kind === 'shrub' ? 0.7 : 1);
  const t = o.t ?? 0;
  const phase = (hash32(plant.id, 'phase') % 628) / 100;
  const left = x - sprite.ox;
  const top = y - (sprite.h - 1);

  const img = graded(sprite.canvas, o.look);
  ctx.globalAlpha = o.alpha ?? 1;
  if (plant.stage !== 'seed') castShadow(ctx, x, y, SHADOW[kind], o.sun);

  if (amp < 0.5 || plant.stage === 'seed') {
    ctx.drawImage(img, left, top);
  } else {
    // Draw in horizontal strips; rows that shift by the same amount go together.
    const wave = Math.sin(t * 1.5 + phase) * amp;
    let start = 0;
    let prev = null;
    for (let r = 0; r <= sprite.h; r++) {
      const dx = r < sprite.h ? Math.round(wave * ((sprite.h - 1 - r) / (sprite.h - 1))) : null;
      if (r === sprite.h || dx !== prev) {
        if (prev !== null && r > start) {
          ctx.drawImage(img, 0, start, sprite.w, r - start, left + prev, top + start, sprite.w, r - start);
        }
        start = r;
        prev = dx;
      }
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * A ready-made <canvas> element showing one plant, for the page itself (seed packets,
 * cards, dialogs). The picture is sharp: CSS scales it by a whole number.
 */
export function spriteThumb(family, stage = 'mature', scale = 2, golden = false, rare = null) {
  const s = getSprite(family, stage, 0, 'normal', golden, null, rare);
  const canvas = document.createElement('canvas');
  canvas.width = s.w;
  canvas.height = s.h;
  canvas.getContext('2d').drawImage(s.canvas, 0, 0);
  canvas.className = 'thumb';
  canvas.style.width = `${s.w * scale}px`;
  canvas.style.height = `${s.h * scale}px`;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

/** A seed sprite for ghosts. */
export function drawSeed(ctx, x, y, alpha = 1, look = null) {
  const s = getSprite('tulip', 'seed', 0, 'normal', false);
  ctx.globalAlpha = alpha;
  ctx.drawImage(graded(s.canvas, look), x - s.ox, y - (s.h - 1));
  ctx.globalAlpha = 1;
}

let weedSprite = null;
let scarSprite = null;

function buildWeed() {
  const g = new Grid(15, 12, 7);
  fillEllipse(g, 0, -0.4, 3.5, 1.3, (x, y) => (y < -0.4 ? SOIL.hi : SOIL.base));
  const WEED = { hi: '#93b24c', base: '#628a35', sh: '#445f26' };
  for (const [ang, len] of [[-0.95, 6], [-0.35, 8], [0.25, 8], [0.9, 6]]) {
    const cx = (Math.sin(ang) * len) / 2;
    const cy = -1 - (Math.cos(ang) * len) / 2;
    fillEllipse(g, cx, cy, len / 2, 1.0, (x, y) => lit(WEED, x, y, cx, cy, len / 2), Math.atan2(-Math.cos(ang), Math.sin(ang)));
  }
  addOutline(g, '#2b3d1c');
  return { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
}

function buildScar() {
  const g = new Grid(13, 8, 6);
  fillEllipse(g, 0, -1, 5, 1.8, () => SOIL.sh);
  fillEllipse(g, -1, -1.2, 2.4, 0.9, () => '#33200f');
  line(g, 1, -1, 2, -4, '#8a6a40');
  line(g, 2, -3, 4, -4, '#8a6a40');
  line(g, 2, -3, 1, -5, '#8a6a40');
  addOutline(g, '#2a1a0d');
  return { canvas: toCanvas(g), w: g.w, h: g.h, ox: g.ox };
}

export function drawWeed(ctx, x, y, look = null) {
  weedSprite ??= buildWeed();
  ctx.drawImage(graded(weedSprite.canvas, look), x - weedSprite.ox, y - (weedSprite.h - 1));
}

export function drawScar(ctx, x, y, look = null) {
  scarSprite ??= buildScar();
  ctx.globalAlpha = 0.85;
  ctx.drawImage(graded(scarSprite.canvas, look), x - scarSprite.ox, y - (scarSprite.h - 1));
  ctx.globalAlpha = 1;
}
