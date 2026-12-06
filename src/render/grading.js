// Colour grading: how time of day, weather and season change the colours of the ground,
// plants and decorations. Instead of laying a see-through tint over the picture (which looks
// like a photo filter on pixel art), every pixel is recoloured and snapped to a coarse step,
// so the scene reads as if it were painted in a different palette.
//
// A "look" is { key, identity, rgb(r, g, b), hex('#rrggbb') }. graded(canvas, look) returns
// a recoloured copy of a canvas, cached, so sprites and backgrounds are graded only once.

const TOD = {
  day: { bright: 1, sat: 1, split: 0 },
  dawn: { bright: 0.9, sat: 0.86, split: 0.3, shadow: [72, 62, 112], light: [255, 196, 170] },
  dusk: { bright: 0.84, sat: 0.92, split: 0.34, shadow: [80, 44, 96], light: [255, 164, 100] },
  night: { bright: 0.5, sat: 0.42, split: 0.5, shadow: [14, 20, 52], light: [130, 156, 210] },
};
const WEATHER = {
  sunny: { sat: 1, bright: 1, amt: 0 },
  cloudy: { sat: 0.88, bright: 0.96, amt: 0.05, tint: [150, 158, 170] },
  overcast: { sat: 0.7, bright: 0.9, amt: 0.12, tint: [140, 150, 166] },
  rain: { sat: 0.62, bright: 0.82, amt: 0.18, tint: [112, 128, 156] },
};
const SEASON = {
  summer: {},
  spring: { sat: 1.06 },
  autumn: { autumn: 0.6 },
  winter: { greenSat: 0.65, cool: [222, 232, 246], coolAmt: 0.08 },
};

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const hh = h / 360;
  return [f(hh + 1 / 3) * 255, f(hh) * 255, f(hh - 1 / 3) * 255];
}

const snap = (v) => Math.min(255, Math.max(0, Math.round(v / 4) * 4));
const isGreen = (h, s) => h >= 65 && h <= 170 && s > 0.12;

const looks = new Map();

export function lookFor(sky) {
  const key = `${sky.tod}|${sky.weather}|${sky.season}`;
  const cached = looks.get(key);
  if (cached) return cached;

  const T = TOD[sky.tod] ?? TOD.day;
  const W = WEATHER[sky.weather] ?? WEATHER.sunny;
  const S = SEASON[sky.season] ?? SEASON.summer;
  const identity = sky.tod === 'day' && sky.weather === 'sunny' && sky.season === 'summer';

  const memo = new Map();
  function rgb(r0, g0, b0) {
    const k = (r0 << 16) | (g0 << 8) | b0;
    const hit = memo.get(k);
    if (hit) return hit;
    let [h, s, l] = rgbToHsl(r0, g0, b0);
    if (S.autumn && isGreen(h, s)) h += (38 - h) * S.autumn * Math.min(1, (s - 0.12) * 3); // greens turn olive and gold
    if (S.greenSat && isGreen(h, s)) s *= S.greenSat; // winter greens go dull
    s = Math.min(1, s * T.sat * W.sat * (S.sat ?? 1));
    let [r, g, b] = hslToRgb(h, s, l);
    const k2 = T.bright * W.bright;
    r *= k2; g *= k2; b *= k2;
    if (T.split) { // split toning: shadows toward one colour, highlights toward another
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const sm = (1 - lum) * T.split;
      const lm = lum * T.split * 0.5;
      r += (T.shadow[0] - r) * sm; g += (T.shadow[1] - g) * sm; b += (T.shadow[2] - b) * sm;
      r += (T.light[0] - r) * lm; g += (T.light[1] - g) * lm; b += (T.light[2] - b) * lm;
    }
    if (W.amt) { r += (W.tint[0] - r) * W.amt; g += (W.tint[1] - g) * W.amt; b += (W.tint[2] - b) * W.amt; }
    if (S.cool) { r += (S.cool[0] - r) * S.coolAmt; g += (S.cool[1] - g) * S.coolAmt; b += (S.cool[2] - b) * S.coolAmt; }
    const out = [snap(r), snap(g), snap(b)];
    memo.set(k, out);
    return out;
  }

  const hexMemo = new Map();
  function hex(c) {
    if (identity) return c;
    let out = hexMemo.get(c);
    if (!out) {
      const n = parseInt(c.slice(1), 16);
      const [r, g, b] = rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
      out = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      hexMemo.set(c, out);
    }
    return out;
  }

  const look = { key, identity, rgb, hex };
  looks.set(key, look);
  return look;
}

const gradedCache = new WeakMap();

/** A recoloured copy of a canvas for this look (or the canvas itself for the plain daytime look). */
export function graded(src, look) {
  if (!look || look.identity) return src;
  let perLook = gradedCache.get(src);
  if (!perLook) { perLook = new Map(); gradedCache.set(src, perLook); }
  let out = perLook.get(look.key);
  if (out) return out;

  out = document.createElement('canvas');
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const [r, g, b] = look.rgb(d[i], d[i + 1], d[i + 2]);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  ctx.putImageData(img, 0, 0);
  perLook.set(look.key, out);
  return out;
}
