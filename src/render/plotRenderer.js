// Draws one garden plot at logical (pixel-art) resolution. The canvas is scaled up by a
// whole number with CSS, so every logical pixel stays crisp.
//
// The canvas can be larger than the plot: the plot sits centred, and trees, bushes and meadow
// fill the space around it. The ground is painted once per size and season, then recoloured
// for the time of day and weather (grading.js); each frame only draws what changes: plants
// (with shadows cast away from the sun), decorations, ghosts, effects, night light, weather.

import { COLORS, RARE, FAMILY_COLORS, mix } from './palette.js';
import { drawPlant, drawSeed, drawWeed, drawScar, plantHeight } from './sprites.js';
import {
  makeCanvas, paintGrass, paintSoil, paintFence, paintWildflowers, paintSnow, paintLeaves, WILDFLOWERS,
} from './groundArt.js';
import { scatterScenery } from './scenery.js';
import { drawDecor, decorHeight } from './decor.js';
import { drawWeather, drawLightPool, drawGlow, drawFireflies, drawBees, drawButterfly } from './atmosphere.js';
import { graded } from './grading.js';
import { kindRadius } from '../core/plot.js';
import { kindOf } from '../core/growth.js';
import { hash32 } from '../core/rng.js';
import { seasonStart } from '../core/world.js';
import { drawCat, drawHedgehog, drawBirdAtBath, drawSnowman, drawPumpkin } from './visitors.js';

export const PLOT_MARGIN = 12; // grass around the soil; the fence sits in its inner 4 pixels
const FENCE = 4;
const TAU = Math.PI * 2;

/** The smallest canvas that shows the whole plot with its fence and a little grass. */
export function plotCanvasSize(size) {
  return { w: size.w + PLOT_MARGIN * 2, h: size.h + PLOT_MARGIN * 2 };
}

/** Top-left of the soil inside a canvas of size W x H (the plot is centred). */
export function plotOrigin(W, H, size) {
  return { x: Math.floor((W - size.w) / 2), y: Math.floor((H - size.h) / 2) };
}

/** The plant under a plot-space point, if any (the nearest one wins). */
export function hitPlant(view, x, y) {
  let best = null;
  let bestScore = Infinity;
  for (const p of view.plants) {
    const top = plantHeight(p.stage, p.kind) + 2;
    const dx = Math.abs(x - p.x);
    const dy = y - p.y;
    if (dx > kindRadius(p.kind) - 1 || dy < -top || dy > 4) continue;
    const score = dx + Math.abs(dy + top / 2);
    if (score < bestScore) { best = p; bestScore = score; }
  }
  return best;
}

const backgrounds = new Map();

function plotBackground(habitId, W, H, pw, ph, season) {
  const key = `${habitId}|${W}x${H}|${pw}x${ph}|${season}`;
  const hit = backgrounds.get(key);
  if (hit) return hit;

  const canvas = makeCanvas(W, H);
  const g = canvas.getContext('2d');
  const o = plotOrigin(W, H, { w: pw, h: ph });
  const winter = season === 'winter';

  paintGrass(g, 0, 0, W, H, habitId);
  // Keep trees and flowers off the fence (posts stand a little above it).
  const keepOut = {
    x: o.x - FENCE - 6, y: o.y - FENCE - 12, w: pw + (FENCE + 6) * 2, h: ph + FENCE * 2 + 22,
  };
  if (winter) paintSnow(g, 0, 0, W, H, `${habitId}snow`, 0.86);
  const flowers = Math.round(18 * ((W * H) / ((pw + 24) * (ph + 24))) * WILDFLOWERS[season]);
  if (flowers) paintWildflowers(g, W, H, habitId, flowers, [keepOut]);
  if (season === 'autumn') paintLeaves(g, 0, 0, W, H, `${habitId}leaves`, 1);
  scatterScenery(g, W, H, [keepOut], habitId, 0, season);
  g.save();
  g.translate(o.x, o.y);
  paintSoil(g, pw, ph, habitId);
  if (winter) paintSnow(g, 0, 0, pw, ph, `${habitId}frost`, 0.14);
  if (season === 'autumn') paintLeaves(g, 0, 0, pw, ph, `${habitId}soilleaves`, 0.3);
  g.restore();
  paintFence(g, o.x, o.y, pw, ph, FENCE);

  if (backgrounds.size >= 6) backgrounds.delete(backgrounds.keys().next().value);
  backgrounds.set(key, canvas);
  return canvas;
}

function bracket(ctx, x0, y0, x1, y1, color) {
  ctx.fillStyle = color;
  const n = 3;
  for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
    ctx.fillRect(x, y, sx * n, sy);
    ctx.fillRect(x, y, sx, sy * n);
  }
}

/**
 * ui: { w, h (canvas size), time (s), amp (px), reduce, sky, look, sun, hoverId, highlightId,
 *       pick, shovel, moving, ghost: {x,y,valid,decor?,plant?}|null, drag: {what,id,x,y,valid}|null,
 *       effects: [{x,y,t0,color}], now (ms) }
 */
export function drawPlot(ctx, habit, view, today, ui) {
  const { w: W, h: H } = ui;
  const sky = ui.sky ?? { tod: 'day', weather: 'sunny', season: 'summer' };
  const look = ui.look;
  const sun = ui.sun;
  const o = plotOrigin(W, H, view.size);
  ctx.drawImage(graded(plotBackground(habit.id, W, H, view.size.w, view.size.h, sky.season), look), 0, 0);

  ctx.save();
  ctx.translate(o.x, o.y);

  // Today's seed, once watered, sits in a dark patch of wet soil.
  for (const p of view.plants) {
    if (!p.watered || p.day !== today) continue;
    ctx.fillStyle = 'rgba(40, 24, 14, 0.38)';
    ctx.fillRect(p.x - 5, p.y, 11, 2);
    ctx.fillRect(p.x - 3, p.y - 1, 7, 4);
  }
  for (const s of view.scars) drawScar(ctx, s.x, s.y, look);
  for (const wd of view.weeds) drawWeed(ctx, wd.x, wd.y, look);

  const ok = 'rgba(255, 255, 255, 0.95)';
  const bad = 'rgba(217, 83, 79, 0.98)';
  const gold = 'rgba(255, 214, 102, 1)';
  const dragging = ui.drag;
  const dragWhat = dragging ? (dragging.what ?? 'plant') : null;

  // Plants and decorations share one depth order: whatever stands further down is in front.
  const things = [
    ...view.plants.map((p) => ({ y: p.y, p })),
    ...(view.decor ?? []).map((d) => ({ y: d.y, d })),
  ].sort((a, b) => a.y - b.y);

  for (const { p, d } of things) {
    if (d) {
      if (dragWhat === 'decor' && dragging.id === d.id) continue;
      drawDecor(ctx, d.x, d.y, d.item, 1, look, sun);
      if (ui.hoverId === d.id) bracket(ctx, d.x - 9, d.y - decorHeight(d.item) - 3, d.x + 9, d.y + 3, 'rgba(255, 255, 255, 0.85)');
      continue;
    }
    if (dragWhat === 'plant' && dragging.id === p.id) continue;
    if (ui.moving === p.id) continue; // being replanted with the shovel
    if (p.day === today) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.fillRect(p.x - 4, p.y + 2, 9, 1);
    }
    const hovered = ui.hoverId === p.id;
    const grown = p.stage === 'bloom' || p.stage === 'mature';
    drawPlant(ctx, p.x, p.y, p, p.family ?? habit.family, {
      t: ui.time,
      amp: hovered ? ui.amp * 2.6 : ui.amp,
      alpha: ui.shovel && !grown ? 0.45 : 1, // with the shovel out, only grown plants stand out
      look,
      sun,
    });
    const r = kindRadius(p.kind) + 1;
    const top = p.y - plantHeight(p.stage, p.kind) - 3;
    if (p.rare && p.stage !== 'seed') {
      const spin = ui.reduce ? 0 : ui.time * 1.6 + (hash32(p.id) % 628) / 100;
      const headY = top + 7;
      ctx.fillStyle = RARE[p.rare].spark;
      for (let k = 0; k < 4; k++) {
        const a = spin + (k * TAU) / 4;
        const sx = Math.round(p.x + Math.cos(a) * (r + 2));
        const sy = Math.round(headY + Math.sin(a) * 4);
        ctx.fillRect(sx, sy, 1, 1);
        if (ui.reduce || Math.sin(ui.time * 4 + k * 2.1) > 0.2) { // a twinkling four-point star
          ctx.fillRect(sx - 2, sy, 5, 1);
          ctx.fillRect(sx, sy - 2, 1, 5);
        }
      }
    }
    if (ui.highlightId === p.id) {
      // Picked from the calendar: a gold frame and a little bobbing arrow.
      bracket(ctx, p.x - r, top, p.x + r, p.y + 3, gold);
      const bob = Math.round(Math.sin(ui.time * 4) * 1.5);
      ctx.fillStyle = gold;
      ctx.fillRect(p.x - 2, top - 6 + bob, 5, 1);
      ctx.fillRect(p.x - 1, top - 5 + bob, 3, 1);
      ctx.fillRect(p.x, top - 4 + bob, 1, 1);
    } else if (hovered) {
      bracket(ctx, p.x - r, top, p.x + r, p.y + 3, ui.shovel ? gold : 'rgba(255, 255, 255, 0.85)');
    }
  }

  if (dragging) {
    if (dragWhat === 'decor') {
      const d = (view.decor ?? []).find((q) => q.id === dragging.id);
      if (d) {
        drawDecor(ctx, dragging.x, dragging.y, d.item, 0.85, look, sun);
        bracket(ctx, dragging.x - 9, dragging.y - decorHeight(d.item) - 3, dragging.x + 9, dragging.y + 3, dragging.valid ? ok : bad);
      }
    } else {
      const p = view.plants.find((q) => q.id === dragging.id);
      if (p) {
        drawPlant(ctx, dragging.x, dragging.y, p, p.family ?? habit.family, { alpha: 0.85, look, sun });
        const r = kindRadius(p.kind) + 1;
        bracket(ctx, dragging.x - r, dragging.y - plantHeight(p.stage, p.kind) - 3, dragging.x + r, dragging.y + 3, dragging.valid ? ok : bad);
      }
    }
  }

  if (ui.ghost) {
    const g = ui.ghost;
    const c = g.valid ? ok : bad;
    if (g.decor) {
      drawDecor(ctx, g.x, g.y, g.decor, 0.8, look, sun);
      bracket(ctx, g.x - 9, g.y - decorHeight(g.decor) - 3, g.x + 9, g.y + 3, c);
    } else if (g.plant) {
      drawPlant(ctx, g.x, g.y, g.plant, g.plant.family, { alpha: 0.8, look, sun });
      const r = kindRadius(g.plant.kind) + 1;
      bracket(ctx, g.x - r, g.y - plantHeight(g.plant.stage, g.plant.kind) - 3, g.x + r, g.y + 3, c);
    } else {
      // A faint preview of the plant this seed will grow into, then the seed itself.
      if (ui.pick && g.valid) drawPlant(ctx, g.x, g.y, { id: 'preview', stage: 'bloom', rare: ui.packet ?? null }, ui.pick, { alpha: 0.5, look, sun });
      drawSeed(ctx, g.x, g.y, 0.95, look);
      const r = kindRadius(kindOf(ui.pick ?? 'tulip')) + 1;
      bracket(ctx, g.x - r, g.y - r, g.x + r, g.y + 4, c);
    }
  }

  // A burst of petals and a sparkle when a seed is planted.
  for (const e of ui.effects) {
    if (e.kind === 'water') { // drops falling from the watering can onto the seed
      const age = (ui.now - e.t0) / 900;
      if (age < 0 || age > 1) continue;
      ctx.fillStyle = 'rgba(160, 210, 240, 0.95)';
      for (let i = 0; i < 6; i++) {
        const fall = Math.min(1, age * 1.6 - i * 0.08);
        if (fall <= 0) continue;
        ctx.fillRect(e.x - 6 + i * 2, Math.round(e.y - 22 + fall * 20), 1, 2);
      }
      continue;
    }
    const age = (ui.now - e.t0) / 700;
    if (age < 0 || age > 1) continue;
    const light = mix(e.color, '#ffffff', 0.5);
    ctx.globalAlpha = 1 - age * age;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      const speed = 10 + (i % 3) * 5;
      const px = e.x + Math.cos(a) * speed * age;
      const py = e.y - 6 + Math.sin(a) * speed * age * 0.7 + 14 * age * age;
      ctx.fillStyle = i % 2 ? e.color : light;
      ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
    }
    if (age < 0.55) {
      const sy = Math.round(e.y - 9 - age * 8);
      ctx.fillStyle = COLORS.white;
      ctx.fillRect(e.x, sy - 2, 1, 5);
      ctx.fillRect(e.x - 2, sy, 5, 1);
    }
    ctx.globalAlpha = 1;
  }

  // Bees visit a garden on a good streak, by day and in fair weather.
  const grownPlants = view.plants.filter((p) => p.stage === 'bloom' || p.stage === 'mature');
  const fair = sky.tod !== 'night' && sky.weather !== 'rain' && sky.weather !== 'overcast' && sky.season !== 'winter';
  if (!ui.reduce && fair && view.streak >= 7) {
    drawBees(ctx, grownPlants.map((p) => ({ x: p.x, y: p.y - Math.round(plantHeight(p.stage, p.kind) * 0.8) })), ui.time);
  }
  // Butterflies visit a healthy garden with a few flowers out, on fair days.
  if (!ui.reduce && fair && grownPlants.length >= 4 && view.status !== 'drooping') {
    for (let i = 0; i < 2; i++) {
      const p = grownPlants[(i * 5) % grownPlants.length];
      const span = view.size.w + 40;
      const x = ((hash32(habit.id, 'bf', i) % span) + ui.time * (6 + i * 2)) % span - 20;
      const y = 18 + (hash32(habit.id, 'bfy', i) % Math.max(1, view.size.h - 40)) + Math.sin(ui.time * 1.4 + i * 2) * 8;
      const wing = FAMILY_COLORS[p.family]?.petalPal.base ?? '#ee98b0';
      drawButterfly(ctx, x, y, ui.time, i, look ? look.hex(wing) : wing);
    }
  }

  // Visitors and seasonal surprises around the bed, drawn at 2x when the grass around it has room.
  const pw = view.size.w;
  const ph = view.size.h;
  const left = o.x; // grass to the left of the soil
  const below = H - o.y - ph; // grass below the soil
  const k = left >= 30 && below >= 22 && o.y >= 16 ? 2 : 1;
  const daytime = sky.tod !== 'night';
  const lawn = ph + FENCE + 6 * k + 1; // the baseline of the grass strip under the fence
  // The cat naps on the top rail of the fence.
  if (ui.catHere && daytime && sky.weather !== 'rain') drawCat(ctx, pw - 10 * k, -FENCE + 1, ui.time, look, ui.reduce, k);
  if (sky.tod === 'night' && view.streak >= 14) { // the hedgehog trundles along the bottom
    const span = pw + 40;
    drawHedgehog(ctx, ui.reduce ? pw / 2 : ((ui.time * 6) % span) - 20, lawn, ui.time, look, k);
  }
  if (daytime && sky.weather !== 'rain') {
    for (const d of view.decor ?? []) if (d.item === 'birdbath') drawBirdAtBath(ctx, d.x + 4, d.y - 11, ui.time, look);
  }
  const tendedThisSeason = Object.entries(view.days ?? {})
    .filter(([day, info]) => day >= (sky.seasonFrom ?? seasonStart(today)) && info.state === 'tended').length;
  if (sky.season === 'winter' && tendedThisSeason >= 3) drawSnowman(ctx, k === 2 ? -Math.round(left / 2) : -8, ph, look, k);
  if (sky.season === 'autumn') { // one pumpkin for every 5 tended days this season, up to 3
    const n = Math.min(3, Math.floor(tendedThisSeason / 5));
    for (let i = 0; i < n; i++) drawPumpkin(ctx, Math.round(pw * (0.2 + i * 0.3)), lawn, look, k);
  }

  // Lantern light pools on the ground from dusk; moon flowers glow at night.
  if (sky.tod === 'night' || sky.tod === 'dusk') {
    const night = sky.tod === 'night';
    for (const d of view.decor ?? []) {
      if (d.item !== 'lantern') continue;
      drawLightPool(ctx, d.x, d.y, night ? 26 : 16, '255, 206, 120', night ? 0.6 : 0.35);
      drawGlow(ctx, d.x, d.y - 17, night ? 6 : 4, '255, 226, 150', 0.7);
    }
    if (night) {
      for (const p of view.plants) {
        if (p.moon && p.stage !== 'seed') {
          drawGlow(ctx, p.x, p.y - Math.round(plantHeight(p.stage, p.kind) * 0.75), 6, '185, 205, 255', 0.55);
        }
      }
    }
  }
  ctx.restore();

  if (!ui.reduce && sky.tod === 'night') drawFireflies(ctx, W, H, ui.time, 7, habit.id);
  if (!ui.reduce) drawWeather(ctx, W, H, sky, ui.time);
}
