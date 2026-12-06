// Tiny pixel icons as inline SVG, drawn from character grids so they stay crisp at any size.

const NS = 'http://www.w3.org/2000/svg';

function pixelIcon(rows, colors, scale, label) {
  const w = rows[0].length;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${rows.length}`);
  svg.setAttribute('width', String(w * scale));
  svg.setAttribute('height', String(rows.length * scale));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('class', 'icon');
  if (label) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label); } else svg.setAttribute('aria-hidden', 'true');
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', '1');
      rect.setAttribute('height', '1');
      rect.setAttribute('fill', colors[ch]);
      svg.append(rect);
    });
  });
  return svg;
}

const FLAME = [
  '...OO...',
  '..OOO...',
  '..OYO...',
  '.OOYOO..',
  '.OYYYO..',
  'OOYYYOO.',
  'OYYWYYO.',
  'OYYWYYO.',
  '.OYYYO..',
  '..OOO...',
];

const SPROUT = [
  '.GG...GG.',
  'GGGG.GGGG',
  'GHGG.GGHG',
  '.GGG.GGG.',
  '..GGSGG..',
  '....S....',
  '....S....',
  'BBBBBBBBB',
];

const LOCK = [
  '..XXX..',
  '.X...X.',
  '.X...X.',
  'XXXXXXX',
  'XXXXXXX',
  'XXX.XXX',
  'XXX.XXX',
  'XXXXXXX',
];

export const lockIcon = (scale = 2) => pixelIcon(LOCK, { X: '#6d5443' }, scale, 'Locked');
export const flameIcon = (scale = 2) => pixelIcon(FLAME, { O: '#e8703a', Y: '#ffd34d', W: '#fff6c2' }, scale);
export const sproutIcon = (scale = 2) => pixelIcon(SPROUT, { G: '#58a844', H: '#8fd45e', S: '#3f8a3a', B: '#6b4528' }, scale);
