// Draws the overview map: a small farm scene with up to five fenced garden beds.
//
// The canvas can be any size at least MAP_W x MAP_H. The beds, path and signposts sit in a
// MAP_W x MAP_H "design area"; sky, hills, meadow and trees stretch to fill the rest.
//
// It is drawn in layers, back to front: the sky for the time of day, then stars, the sun or
// moon and clouds, then the land in front of them (so the sun rises from behind the hills),
// then the beds and their plants, and last the night light and the weather. The land is
// recoloured for the time of day, weather and season (see grading.js), never tinted over.

import { COLORS, FAMILY_COLORS, GOLD, RARE, LEAF, mix } from './palette.js';
import {
  makeCanvas, paintGrass, paintSoil, paintFence, paintWildflowers, paintSnow, paintLeaves, WILDFLOWERS,
} from './groundArt.js';
import { seasonalScenery, scatterScenery } from './scenery.js';
import {
  paintSky, drawSun, drawMoon, drawStars, drawClouds, drawWeather, drawLightPool, drawGlow, drawFireflies, drawButterfly,
} from './atmosphere.js';
import { graded } from './grading.js';
import { DECOR_COLORS } from './decor.js';
import { hash32 } from '../core/rng.js';
import { seasonStart } from '../core/world.js';
import { drawCat, drawSnowman, drawPumpkin, drawRainbow, drawConstellations } from './visitors.js';

export const MAP_W = 340;
export const MAP_H = 214;
export const SLOT_W = 94;
export const SLOT_H = 72;

const FENCE = 3;
const GRASS_TOP = 40;
const PATH_Y = 114;
const SKY_DEPTH = 46; // the sky is painted down to here; the hills cover its lower part

/** Where the design area sits inside a canvas of size W x H. */
export function mapLayout(W, H) {
  return {
    ox: Math.floor(Math.max(0, W - MAP_W) / 2),
    oy: Math.floor(Math.max(0, H - MAP_H) * 0.3),
  };
}

/** Rectangle of plot slot i (0 to 4) in canvas pixels: three on the top row, two centred below. */
export function slotRect(i, ox = 0, oy = 0) {
  if (i < 3) return { x: 12 + i * 111 + ox, y: 36 + oy, w: SLOT_W, h: SLOT_H };
  return { x: 67 + (i - 3) * 111 + ox, y: 128 + oy, w: SLOT_W, h: SLOT_H };
}

// ------------------------------------------------------------------ cached layers

const cache = new Map();
function cached(key, build) {
  let v = cache.get(key);
  if (!v) {
    v = build();
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    cache.set(key, v);
  }
  return v;
}

function buildSky(W, H, sky) {
  const { oy } = mapLayout(W, H);
  const c = makeCanvas(W, oy + SKY_DEPTH);
  paintSky(c.getContext('2d'), W, oy + SKY_DEPTH, sky);
  return c;
}

/** Everything that is not sky: hills, meadow, path, flowers, trees. Transparent above the hills. */
function buildLand(W, H, season) {
  const { ox, oy } = mapLayout(W, H);
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const winter = season === 'winter';

  for (let x = 0; x < W; x++) {
    const far = oy + 30 - Math.round(5 + 3 * Math.sin(x / 31) + 2 * Math.sin(x / 11 + 1));
    g.fillStyle = winter ? mix(COLORS.hillFar, '#e8eef4', 0.55) : COLORS.hillFar;
    g.fillRect(x, far, 1, 16);
    const near = oy + 35 - Math.round(3 + 2.5 * Math.sin(x / 23 + 2) + 1.5 * Math.sin(x / 9));
    g.fillStyle = winter ? mix(COLORS.hillNear, '#e2eaf2', 0.45) : COLORS.hillNear;
    g.fillRect(x, near, 1, 14);
    g.fillStyle = winter ? mix(COLORS.hillNearSh, '#c8d4e0', 0.4) : COLORS.hillNearSh;
    g.fillRect(x, near + 6, 1, 1);
  }

  paintGrass(g, 0, oy + GRASS_TOP, W, H - (oy + GRASS_TOP), 'map');
  if (winter) paintSnow(g, 0, oy + GRASS_TOP, W, H - (oy + GRASS_TOP), 'mapsnow', 0.86);

  // A winding dirt path between the two rows of beds (trodden clear of snow).
  for (let x = 0; x < W; x++) {
    const cy = oy + PATH_Y + Math.round(3 * Math.sin(x / 26));
    for (let y = -6; y <= 6; y++) {
      const n = hash32('path', x, y) % 100;
      let col = COLORS.path;
      if (y <= -5) col = winter && n % 3 ? '#e6edf3' : COLORS.pathHi;
      else if (y >= 5) col = COLORS.pathSh;
      else if (n < 7) col = COLORS.pathSh;
      else if (n > 93) col = COLORS.pathHi;
      g.fillStyle = col;
      g.fillRect(x, cy + y, 1, 1);
    }
  }

  const slots = [0, 1, 2, 3, 4].map((i) => slotRect(i, ox, oy));
  const avoid = slots.map((r) => ({ x: r.x - 12, y: r.y - 14, w: r.w + 24, h: r.h + 28 }));
  avoid.push({ x: 0, y: oy + PATH_Y - 12, w: W, h: 26 });
  avoid.push({ x: 0, y: 0, w: W, h: oy + GRASS_TOP + 3 }); // flowers grow on the grass, not in the sky
  const flowers = Math.round(70 * ((W * H) / (MAP_W * MAP_H)) * WILDFLOWERS[season]);
  if (flowers) paintWildflowers(g, W, H, 'mapflowers', flowers, avoid);
  if (season === 'autumn') paintLeaves(g, 0, oy + GRASS_TOP, W, H - (oy + GRASS_TOP), 'mapleaves', 1);

  const { tree, bush } = seasonalScenery(season, 0);
  for (const [sprite, x, y] of [
    [tree, 316, 204], [tree, 28, 208], [bush, 300, 160], [bush, 18, 150], [bush, 322, 128], [bush, 42, 188],
  ]) {
    g.drawImage(sprite.canvas, ox + x - sprite.ox, oy + y - (sprite.h - 1));
  }
  const keepOut = [
    { x: ox - 4, y: 0, w: MAP_W + 8, h: oy + MAP_H + 2 },
    { x: 0, y: oy + PATH_Y - 16, w: W, h: 32 },
  ];
  scatterScenery(g, W, H, keepOut, 'map', oy + GRASS_TOP + 10, season);
  return c;
}

function buildBed(season) {
  const c = makeCanvas(SLOT_W + 14, SLOT_H + 16);
  const g = c.getContext('2d');
  g.save();
  g.translate(7, 9);
  paintSoil(g, SLOT_W, SLOT_H, 'bed');
  if (season === 'winter') paintSnow(g, 0, 0, SLOT_W, SLOT_H, 'bedfrost', 0.18);
  if (season === 'autumn') paintLeaves(g, 0, 0, SLOT_W, SLOT_H, 'bedleaves', 0.35);
  g.restore();
  paintFence(g, 7, 9, SLOT_W, SLOT_H, FENCE);
  return c;
}

// ------------------------------------------------------------------ mini plants

function miniWoody(px, p, kind, family, petal, leaf) {
  const [w, h] = {
    shrub: { bud: [3, 2], bloom: [5, 3], mature: [7, 4] },
    tree: { bud: [3, 3], bloom: [5, 5], mature: [7, 7] },
  }[kind][p.stage];
  const trunkH = kind === 'tree' ? { bud: 2, bloom: 3, mature: 4 }[p.stage] : 0;
  for (let i = 0; i < trunkH; i++) px(0, -i, '#8a6444');
  for (let r = 0; r < h; r++) {
    const rowW = family === 'pine'
      ? Math.max(1, Math.round(w * (1 - r / h)))
      : Math.round(w * (0.6 + 0.4 * Math.sin(((r + 0.5) / h) * Math.PI)));
    const tone = r < h * 0.35 ? leaf.sh : r > h * 0.7 ? leaf.hi : leaf.base;
    for (let dx = -(rowW >> 1); dx <= (rowW >> 1); dx++) px(dx, -(trunkH + r), tone);
  }
  if (family !== 'pine') {
    const dots = p.stage === 'mature' ? 3 : p.stage === 'bloom' ? 2 : 1;
    for (let i = 0; i < dots; i++) {
      const n = hash32(p.id, 'dot', i);
      px((n % w) - (w >> 1), -(trunkH + 1 + ((n >>> 8) % Math.max(1, h - 1))), i % 2 ? petal.base : petal.hi);
    }
  }
}

function miniPlant(ctx, x, y, p, family, look) {
  const f = FAMILY_COLORS[family];
  const kind = p.kind ?? 'flower';
  const special = p.milestone ? GOLD : p.rare ? RARE[p.rare] : null;
  let petal = special ? special.petalPal : f.petalPal;
  let centre = special ? special.centerPal : f.centerPal;
  let stem = LEAF;
  let leaf = p.milestone && kind !== 'flower' ? GOLD.leafPal : (f.leafPal ?? LEAF);
  if (p.drooping || p.dusty) {
    const to = p.drooping ? COLORS.wilt : COLORS.dust;
    const t = p.drooping ? 0.5 : 0.35;
    const m = (pal) => ({ hi: mix(pal.hi, to, t), base: mix(pal.base, to, t), sh: mix(pal.sh, to, t) });
    petal = m(petal); centre = m(centre); stem = m(stem); leaf = m(leaf);
  }
  const px = (dx, dy, c) => { ctx.fillStyle = look ? look.hex(c) : c; ctx.fillRect(x + dx, y + dy, 1, 1); };
  if (p.rare && p.stage !== 'seed') { px(2, -8, RARE[p.rare].spark); px(-2, -6, RARE[p.rare].spark); }
  if (kind !== 'flower' && (p.stage === 'bud' || p.stage === 'bloom' || p.stage === 'mature')) {
    miniWoody(px, p, kind, family, petal, leaf);
    return;
  }
  switch (p.stage) {
    case 'seed':
      px(0, 0, '#d9b77a'); px(1, 0, '#a8864a');
      break;
    case 'sprout':
      px(0, 0, stem.base); px(0, -1, stem.base); px(-1, -2, stem.hi); px(1, -2, stem.hi);
      break;
    case 'bud':
      px(0, 0, stem.sh); px(0, -1, stem.base); px(0, -2, stem.base);
      px(0, -4, petal.hi); px(-1, -3, petal.base); px(0, -3, petal.base); px(1, -3, petal.sh);
      break;
    case 'bloom':
      px(0, 0, stem.sh); px(0, -1, stem.base); px(0, -2, stem.base); px(-1, -2, stem.hi);
      px(0, -5, petal.hi); px(-1, -4, petal.hi); px(1, -4, petal.base); px(0, -3, petal.sh);
      px(-1, -3, petal.base); px(1, -3, petal.sh); px(0, -4, centre.base);
      break;
    default:
      px(0, 0, stem.sh); px(0, -1, stem.base); px(0, -2, stem.base); px(0, -3, stem.base);
      px(-1, -2, stem.hi); px(1, -3, stem.hi);
      for (const [dx, dy, c] of [
        [0, -7, petal.hi], [-1, -6, petal.hi], [1, -6, petal.base], [-2, -5, petal.base], [2, -5, petal.sh],
        [-1, -4, petal.base], [1, -4, petal.sh], [0, -3, petal.sh],
      ]) px(dx, dy, c);
      px(0, -5, centre.base); px(0, -6, centre.hi);
      break;
  }
}

function butterfly(ctx, x, y, t, i, colour) {
  drawButterfly(ctx, x, y, t, i, colour);
}

// ------------------------------------------------------------------ the drawing

/**
 * habits: active habits in slot order. world: derive() output.
 * ui: { w, h, time (s), reduce, canAdd, sky, look, sun, moon }
 */
export function drawMap(ctx, habits, world, ui) {
  const { w: W, h: H } = ui;
  const { ox, oy } = mapLayout(W, H);
  const sky = ui.sky ?? { tod: 'day', weather: 'sunny', season: 'summer' };
  const look = ui.look;
  const horizon = oy + 34;

  // 1. Sky, then what lives in it: stars, the sun or the moon, clouds.
  ctx.drawImage(cached(`sky|${W}x${H}|${sky.tod}|${sky.weather}`, () => buildSky(W, H, sky)), 0, 0);
  const starAmount = { night: 1, dawn: 0.2, dusk: 0.25 }[sky.tod] ?? 0;
  if (starAmount && sky.weather !== 'overcast' && sky.weather !== 'rain') drawStars(ctx, W, 0, horizon - 6, ui.time, starAmount);
  const clearSky = sky.weather === 'sunny' || sky.weather === 'cloudy'; // heavy cloud hides the sun and moon
  if (clearSky && ui.sun?.up) drawSun(ctx, Math.round(14 + ui.sun.x * (W - 28)), Math.round(horizon - ui.sun.height * (horizon - 10)), sky);
  if (clearSky && ui.moon?.up) drawMoon(ctx, Math.round(14 + ui.moon.x * (W - 28)), Math.round(horizon - ui.moon.height * (horizon - 10)));
  if (sky.tod === 'night' && clearSky) {
    drawConstellations(ctx, W, 2, horizon - 6, habits.map((hb) => ({ seed: hb.seed, best: world.habits[hb.id].bestStreak })), ui.time);
  }
  if (sky.rainbow && sky.tod !== 'night') drawRainbow(ctx, Math.round(W * 0.62), horizon + 30, 62);
  drawClouds(ctx, W, oy + 2, sky, ui.time, ui.reduce);

  // 2. The land in front of them, recoloured for the light.
  ctx.drawImage(graded(cached(`land|${W}x${H}|${sky.season}`, () => buildLand(W, H, sky.season)), look), 0, 0);

  // 3. Beds, plants, decorations.
  const bed = graded(cached(`bed|${sky.season}`, () => buildBed(sky.season)), look);
  const lights = [];
  habits.forEach((habit, i) => {
    const r = slotRect(i, ox, oy);
    const view = world.habits[habit.id];
    ctx.drawImage(bed, r.x - 7, r.y - 9);
    const s = r.w / view.size.w;
    const px0 = r.x;
    const py0 = r.y + (r.h - view.size.h * s) / 2;
    const L = (c) => (look ? look.hex(c) : c);

    for (const wd of view.weeds) {
      const wx = Math.round(px0 + wd.x * s);
      const wy = Math.round(py0 + wd.y * s);
      ctx.fillStyle = L('#2b3d1c'); ctx.fillRect(wx - 1, wy - 2, 4, 3);
      ctx.fillStyle = L('#628a35'); ctx.fillRect(wx, wy - 2, 2, 2);
      ctx.fillStyle = L('#93b24c'); ctx.fillRect(wx, wy - 3, 1, 1);
    }
    for (const p of [...view.plants].sort((a, b) => a.y - b.y)) {
      miniPlant(ctx, Math.round(px0 + p.x * s), Math.round(py0 + p.y * s), p, p.family ?? habit.family, look);
    }
    for (const d of view.decor ?? []) {
      const dx = Math.round(px0 + d.x * s);
      const dy = Math.round(py0 + d.y * s);
      ctx.fillStyle = L('#2b1d16');
      ctx.fillRect(dx - 1, dy - 3, 3, 4);
      ctx.fillStyle = L(DECOR_COLORS[d.item]);
      ctx.fillRect(dx, dy - 2, 1, 2);
      if (d.item === 'lantern') lights.push({ x: dx, y: dy });
    }
    if (view.status === 'drooping') {
      ctx.fillStyle = 'rgba(90, 80, 70, 0.22)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    // Visitors and seasonal surprises beside the bed.
    if (ui.catHabitId === habit.id && sky.tod !== 'night' && sky.weather !== 'rain') drawCat(ctx, r.x + r.w - 14, r.y + 1, ui.time, look, ui.reduce);
    const tended = Object.entries(view.days ?? {}).filter(([day, info]) => day >= (sky.seasonFrom ?? seasonStart(world.today)) && info.state === 'tended').length;
    if (sky.season === 'winter' && tended >= 3) drawSnowman(ctx, r.x - 6, r.y + r.h - 1, look);
    if (sky.season === 'autumn' && tended >= 5) drawPumpkin(ctx, r.x - 5, r.y + r.h - 1, look);
  });

  if (ui.canAdd) {
    const r = slotRect(habits.length, ox, oy);
    ctx.globalAlpha = 0.42;
    ctx.drawImage(bed, r.x - 7, r.y - 9);
    ctx.globalAlpha = 1;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.fillStyle = 'rgba(30, 16, 8, 0.55)';
    ctx.fillRect(cx - 6, cy - 1, 13, 5);
    ctx.fillRect(cx - 2, cy - 6, 5, 15);
    ctx.fillStyle = '#fff6d6';
    ctx.fillRect(cx - 5, cy, 11, 3);
    ctx.fillRect(cx - 1, cy - 5, 3, 13);
  }

  // 4. Butterflies by day, lantern light and fireflies at night, then the weather.
  if (!ui.reduce && sky.tod !== 'night' && sky.weather !== 'rain') {
    const palette = habits.length
      ? habits.map((hb) => FAMILY_COLORS[hb.family].petalPal.base)
      : ['#ee98b0', '#efd283', '#a08ce8'];
    palette.slice(0, 3).forEach((colour, i) => {
      const x = ((i * 120 + ui.time * (9 + i * 3)) % (W + 30)) - 15;
      const y = oy + 150 + i * 14 + Math.sin(ui.time * 1.7 + i * 2) * 7 - (i === 1 ? 70 : 0);
      butterfly(ctx, Math.round(x), Math.round(Math.min(H - 8, y)), ui.time, i, look ? look.hex(colour) : colour);
    });
    if (world.perfectDays?.includes(world.today)) { // a perfect day: a golden butterfly visits
      const x = ((200 + ui.time * 7) % (W + 30)) - 15;
      const y = oy + 100 + Math.sin(ui.time * 1.3) * 10;
      butterfly(ctx, Math.round(x), Math.round(y), ui.time, 7, look ? look.hex('#ffd34d') : '#ffd34d');
    }
  }
  if (sky.tod === 'night' || sky.tod === 'dusk') {
    for (const l of lights) {
      drawLightPool(ctx, l.x, l.y, sky.tod === 'night' ? 9 : 6, '255, 206, 120', 0.55);
      drawGlow(ctx, l.x, l.y - 2, 3, '255, 226, 150', 0.6);
    }
  }
  if (!ui.reduce && sky.tod === 'night') drawFireflies(ctx, W, H, ui.time, 12, 'map');
  if (!ui.reduce) drawWeather(ctx, W, H, sky, ui.time);
}
