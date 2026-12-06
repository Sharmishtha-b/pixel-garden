// The refined cozy palette: warm, a little muted, easy on the eyes. Everything the canvas
// draws takes its colours from here. Colour triples are { hi, base, sh }: light, middle and
// shade, lit from the top left.

export const COLORS = Object.freeze({
  ink: '#2b1d16',
  outline: '#3b2a1e',

  skyTop: '#9cc5de',
  skyMid: '#b9d8e8',
  skyLow: '#d6e8ee',
  sun: '#f3d98a',
  sunHi: '#fbeab6',
  cloud: '#f7f5ef',
  cloudSh: '#d4dde0',
  hillFar: '#b4cfa6',
  hillNear: '#98bc8a',
  hillNearSh: '#88ab7b',

  grass: '#8db36b',
  grassHi: '#a0c47c',
  grassSh: '#789e5a',
  blade: '#628a4a',

  soil: '#6a4a35',
  soilHi: '#7b5942',
  soilSh: '#563a29',
  pebble: '#a79a8a',
  pebbleSh: '#837666',

  wood: '#a67c52',
  woodHi: '#c29b6d',
  woodSh: '#80583a',
  woodDark: '#33241a',

  path: '#d3b98e',
  pathHi: '#e2cca5',
  pathSh: '#b99f76',

  dust: '#d8c9a8',
  wilt: '#9a9488',
  white: '#ffffff',
  warn: '#d9534f',
});

export const STEM = Object.freeze({ hi: '#a6cf80', base: '#6ba054', sh: '#4a7a40' });
export const LEAF = Object.freeze({ hi: '#9cc47c', base: '#6a9a55', sh: '#4b7a41' });
export const SOIL = Object.freeze({ hi: '#7f5c43', base: '#6a4a35', sh: '#4a3123' });
export const WEED = Object.freeze({ hi: '#93b24c', base: '#628a35', sh: '#445f26' });
export const SEED = Object.freeze({ hi: '#f1d9a0', base: '#d9b77a', sh: '#a8864a' });

// A species' colours. petalPal is its main colour (petals, blossom, berries, fruit, cones);
// centerPal is a secondary colour (flower centres, highlights). `leafPal` overrides the foliage.
const fam = (label, petalPal, centerPal, leafPal) => Object.freeze({
  label,
  petalPal: Object.freeze(petalPal),
  centerPal: Object.freeze(centerPal),
  leafPal: leafPal ? Object.freeze(leafPal) : null,
  // Flat colours used by the UI swatches.
  petal: petalPal.base,
  shade: petalPal.sh,
  center: centerPal.base,
});

export const FAMILY_COLORS = Object.freeze({
  tulip: fam('Tulip',
    { hi: '#fbcdd8', base: '#ee98b0', sh: '#c66a85' },
    { hi: '#f7e5ab', base: '#efd283', sh: '#cba74a' }),
  daisy: fam('Daisy',
    { hi: '#ffffff', base: '#fbf1dc', sh: '#d2c7ad' },
    { hi: '#f7e48f', base: '#eeb93e', sh: '#c28b24' }),
  poppy: fam('Poppy',
    { hi: '#f4a08a', base: '#df5a44', sh: '#a8372a' },
    { hi: '#6a5454', base: '#3b2f2f', sh: '#241b1b' }),
  lavender: fam('Lavender',
    { hi: '#d6cbf6', base: '#a08ce8', sh: '#7560c0' },
    { hi: '#e9e2ff', base: '#c7b8fa', sh: '#9d86f0' }),
  sunflower: fam('Sunflower',
    { hi: '#f7e277', base: '#eebb2b', sh: '#c58a10' },
    { hi: '#9a6a3f', base: '#6b4528', sh: '#46290f' }),
  bellflower: fam('Bellflower',
    { hi: '#c6dbf6', base: '#86aee9', sh: '#5779c0' },
    { hi: '#ffffff', base: '#e4efff', sh: '#a8c4f0' }),
  lily: fam('Lily',
    { hi: '#f9d7b8', base: '#f2a36e', sh: '#c9703a' },
    { hi: '#c2603a', base: '#8a3b1e', sh: '#5a230f' }),
  cosmos: fam('Cosmos',
    { hi: '#f7c4e0', base: '#e878b4', sh: '#b64a88' },
    { hi: '#f7e48f', base: '#f1d062', sh: '#caa22e' }),

  // Shrubs
  hydrangea: fam('Hydrangea',
    { hi: '#d3deff', base: '#92acea', sh: '#6179c2' },
    { hi: '#f6cfe4', base: '#e29fc6', sh: '#b66f9a' }),
  rosebush: fam('Rose bush',
    { hi: '#f29a8e', base: '#d94d42', sh: '#a02e27' },
    { hi: '#d86a5f', base: '#a82f2a', sh: '#6e1c1a' }),
  berrybush: fam('Berry bush',
    { hi: '#f19ab0', base: '#cc4465', sh: '#92294a' },
    { hi: '#ffffff', base: '#f6d0da', sh: '#e0a0b4' }),

  // Trees
  cherry: fam('Cherry tree',
    { hi: '#fbe3ea', base: '#f0b8ca', sh: '#cc8aa0' },
    { hi: '#fff2f6', base: '#fbdbe5', sh: '#e5aebf' }),
  apple: fam('Apple tree',
    { hi: '#f4a392', base: '#da4a3d', sh: '#9d2c25' },
    { hi: '#ffffff', base: '#f7c9bf', sh: '#e09a8e' }),
  pine: fam('Pine tree',
    { hi: '#b88f5c', base: '#8a6840', sh: '#5e4527' },
    { hi: '#d8b888', base: '#b8935f', sh: '#8a6840' },
    { hi: '#7aa575', base: '#4f8059', sh: '#35603f' }),
});

/** The five moods a check-in can carry: label, colour, and how strongly it tints the blossom. */
export const MOODS = Object.freeze([
  Object.freeze({ label: 'Rough', color: '#8fa3c0', strength: 0.28 }),
  Object.freeze({ label: 'Meh', color: '#b9a8d9', strength: 0.2 }),
  Object.freeze({ label: 'Okay', color: '#d6cbb5', strength: 0 }),
  Object.freeze({ label: 'Good', color: '#ffd59a', strength: 0.18 }),
  Object.freeze({ label: 'Great', color: '#ffe27a', strength: 0.28 }),
]);

/** Rare colours. */
export const RARE = Object.freeze({
  crystal: Object.freeze({
    label: 'Crystal',
    spark: '#d8fbff',
    petalPal: Object.freeze({ hi: '#f0ffff', base: '#8fe3f5', sh: '#3fa7c8' }),
    centerPal: Object.freeze({ hi: '#ffffff', base: '#e4fbff', sh: '#9fd8ea' }),
  }),
  ember: Object.freeze({
    label: 'Ember',
    spark: '#ffc46a',
    petalPal: Object.freeze({ hi: '#ffc07a', base: '#ff5a1f', sh: '#b3260a' }),
    centerPal: Object.freeze({ hi: '#fff0a0', base: '#ffc23a', sh: '#d07a10' }),
  }),
  midnight: Object.freeze({
    label: 'Midnight',
    spark: '#fff2a0',
    petalPal: Object.freeze({ hi: '#a698ff', base: '#4b38c9', sh: '#241a78' }),
    centerPal: Object.freeze({ hi: '#fff6b8', base: '#f6d55a', sh: '#c9a43a' }),
  }),
});

/** Trunks and woody stems. */
export const TRUNK = Object.freeze({ hi: '#b48a5e', base: '#8a6444', sh: '#5e4129' });

/** Milestone plants are golden, whatever the species. */
export const GOLD = Object.freeze({
  petalPal: Object.freeze({ hi: '#f9eaa0', base: '#efc649', sh: '#c8921a' }),
  centerPal: Object.freeze({ hi: '#fbf3d0', base: '#f3dc86', sh: '#d6a72a' }),
  leafPal: Object.freeze({ hi: '#f4e8a6', base: '#e2c458', sh: '#b9923a' }),
});

const mixCache = new Map();

/** Blend two #rrggbb colours; t = 0 gives a, t = 1 gives b. */
export function mix(a, b, t) {
  const key = `${a}|${b}|${t}`;
  const hit = mixCache.get(key);
  if (hit) return hit;
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  const out = `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
  mixCache.set(key, out);
  return out;
}

/** Blend every colour in a { hi, base, sh } triple toward another colour. */
export function mixPal(pal, toward, t) {
  return { hi: mix(pal.hi, toward, t), base: mix(pal.base, toward, t), sh: mix(pal.sh, toward, t) };
}
