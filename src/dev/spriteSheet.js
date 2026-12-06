// Dev page: every species at every stage, for judging the art up close.

import { CONFIG } from '../core/config.js';
import { COLORS } from '../render/palette.js';
import { getSprite } from '../render/sprites.js';

const COLUMNS = [
  ['seed', 0, 'normal', false],
  ['sprout', 0, 'normal', false],
  ['bud', 0, 'normal', false],
  ['bloom', 0, 'normal', false],
  ['mature', 0, 'normal', false],
  ['mature', 1, 'normal', false],
  ['mature', 2, 'normal', false],
  ['mature', 0, 'wilt', false],
  ['mature', 0, 'dust', false],
  ['mature', 0, 'normal', true],
];
const CELL_W = 44;
const CELL_H = 52;

const species = Object.keys(CONFIG.SPECIES);
const only = new URLSearchParams(location.search).get('kind'); // ?kind=tree to show one kind
const rows = species.filter((id) => !only || CONFIG.SPECIES[id] === only);

const canvas = document.getElementById('sheet');
const w = CELL_W * COLUMNS.length;
const h = CELL_H * rows.length;
canvas.width = w;
canvas.height = h;
canvas.style.width = `${w * 2}px`;
canvas.style.height = `${h * 2}px`;
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

rows.forEach((family, row) => {
  COLUMNS.forEach(([stage, variant, state, golden], col) => {
    const x = col * CELL_W;
    const y = row * CELL_H;
    ctx.fillStyle = (row + col) % 2 ? COLORS.soil : COLORS.soilSh;
    ctx.fillRect(x, y, CELL_W, CELL_H);
    const s = getSprite(family, stage, variant, state, golden);
    ctx.drawImage(s.canvas, x + CELL_W / 2 - s.ox, y + CELL_H - 5 - (s.h - 1));
  });
});
