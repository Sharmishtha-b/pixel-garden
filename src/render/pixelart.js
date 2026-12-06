// A tiny pixel-art toolkit: draw shapes into a grid of colours, add a dark outline,
// then bake the grid into a small canvas that can be drawn quickly many times.
//
// Grid coordinates are relative to the sprite's base: x runs left and right of the
// centre line, y is 0 at the ground and negative going up.

export class Grid {
  constructor(w, h, ox) {
    this.w = w;
    this.h = h;
    this.ox = ox;
    this.cells = new Array(w * h).fill(null);
  }

  index(x, y) {
    const gx = x + this.ox;
    const gy = y + this.h - 1;
    if (gx < 0 || gy < 0 || gx >= this.w || gy >= this.h) return -1;
    return gy * this.w + gx;
  }

  set(x, y, color) {
    const i = this.index(Math.round(x), Math.round(y));
    if (i >= 0) this.cells[i] = color;
  }

  get(x, y) {
    const i = this.index(x, y);
    return i >= 0 ? this.cells[i] : null;
  }
}

/**
 * Fill a rotated ellipse. colorAt(x, y) picks each pixel's colour (return null to skip).
 * `angle` rotates the rx axis; the shape is symmetric, so angle and angle + PI match.
 */
export function fillEllipse(g, cx, cy, rx, ry, colorAt, angle = 0) {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const reach = Math.ceil(Math.max(rx, ry)) + 1;
  for (let y = Math.floor(cy) - reach; y <= Math.ceil(cy) + reach; y++) {
    for (let x = Math.floor(cx) - reach; x <= Math.ceil(cx) + reach; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * ca + dy * sa) / rx;
      const v = (-dx * sa + dy * ca) / ry;
      if (u * u + v * v <= 1) {
        const c = colorAt(x, y);
        if (c) g.set(x, y, c);
      }
    }
  }
}

/** Bresenham line between two grid points. */
export function line(g, x0, y0, x1, y1, color) {
  let x = Math.round(x0);
  let y = Math.round(y0);
  const xe = Math.round(x1);
  const ye = Math.round(y1);
  const dx = Math.abs(xe - x);
  const dy = -Math.abs(ye - y);
  const sx = x < xe ? 1 : -1;
  const sy = y < ye ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    g.set(x, y, color);
    if (x === xe && y === ye) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/** Light from the top left: a pixel's colour from where it sits within a shape. */
export function lit(pal, x, y, cx, cy, radius) {
  const t = ((x - cx) * -0.6 + (y - cy) * -0.8) / radius;
  if (t > 0.32) return pal.hi;
  if (t < -0.32) return pal.sh;
  return pal.base;
}

/** Surround every filled pixel with a one-pixel dark outline (4-neighbour). */
export function addOutline(g, color) {
  const marks = [];
  for (let gy = 0; gy < g.h; gy++) {
    for (let gx = 0; gx < g.w; gx++) {
      if (g.cells[gy * g.w + gx]) continue;
      const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
        const nx = gx + dx;
        const ny = gy + dy;
        return nx >= 0 && ny >= 0 && nx < g.w && ny < g.h && g.cells[ny * g.w + nx];
      });
      if (near) marks.push(gy * g.w + gx);
    }
  }
  for (const i of marks) g.cells[i] = color;
}

/** A copy of the grid with each row shifted sideways: shiftFor(lift 0..1) returns pixels. */
export function shearRows(g, shiftFor, pad = 12) {
  const out = new Grid(g.w + pad * 2, g.h, g.ox + pad);
  for (let gy = 0; gy < g.h; gy++) {
    const lift = (g.h - 1 - gy) / (g.h - 1);
    const shift = shiftFor(lift);
    for (let gx = 0; gx < g.w; gx++) {
      const c = g.cells[gy * g.w + gx];
      const nx = gx + pad + shift;
      if (c && nx >= 0 && nx < out.w) out.cells[gy * out.w + nx] = c;
    }
  }
  return out;
}

/** Bake a grid into a canvas (one canvas pixel per grid cell). */
export function toCanvas(g) {
  const canvas = document.createElement('canvas');
  canvas.width = g.w;
  canvas.height = g.h;
  const ctx = canvas.getContext('2d');
  for (let gy = 0; gy < g.h; gy++) {
    for (let gx = 0; gx < g.w; gx++) {
      const c = g.cells[gy * g.w + gx];
      if (c) {
        ctx.fillStyle = c;
        ctx.fillRect(gx, gy, 1, 1);
      }
    }
  }
  return canvas;
}
