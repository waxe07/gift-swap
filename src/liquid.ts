/**
 * The shape of the glass: a rounded rectangle, its outline and its distance field.
 * The field says where to shift every point of the background, that is the refraction at the rounded edge.
 */

export type Shape = { x: number; y: number; w: number; h: number; r: number };
export type Box = { w: number; h: number };

/** Distance to a rounded rectangle, negative inside. */
function distance(px: number, py: number, s: Shape) {
  const hw = s.w / 2, hh = s.h / 2, r = Math.min(s.r, hw, hh);
  const qx = Math.abs(px - s.x - hw) - hw + r, qy = Math.abs(py - s.y - hh) - hh + r;
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}

export type Field = { values: Float32Array; nx: number; ny: number; step: number };

export function buildField(shape: Shape, box: Box, step = 1): Field {
  const nx = Math.ceil(box.w / step) + 1, ny = Math.ceil(box.h / step) + 1, values = new Float32Array(nx * ny);
  for (let j = 0, o = 0; j < ny; j++) for (let i = 0; i < nx; i++, o++) values[o] = distance(i * step, j * step, shape);
  return { values, nx, ny, step };
}
export const toPath = (loop: number[]) => {
  let d = '';
  for (let n = 0; n < loop.length; n += 2) d += (n ? 'L' : 'M') + loop[n].toFixed(2) + ' ' + loop[n + 1].toFixed(2);
  return d + 'Z';
};
/**
 * The Apple shape with continuous corners: the arc does not stop at the straight side but fades into it with a tail (up to 1.53 of the radius).
 * A circle has no tail, the tabs and the "Edit" button do - that is why their ends look softer on an iPhone than a plain capsule.
 */
export function roundLoop({ x, y, w, h, r }: Shape): number[] {
  r = Math.min(r, w / 2, h / 2);
  const A = 0.3774, jx = r * (1 - Math.sin(A)), jy = r * (1 - Math.cos(A)), ex = Math.min(1.528665 * r, w / 2), ey = Math.min(1.528665 * r, h / 2);
  const tail = (end: number, t: number) => {   // from the straight side (end, 0) to the arc (jx, jy)
    const u = 1 - t, c1 = jx + (end - jx) * 0.51, c2 = jx + jy / Math.tan(A);
    return [u * u * u * end + 3 * u * u * t * c1 + 3 * u * t * t * Math.min(c1, c2) + t * t * t * jx, t * t * t * jy];
  };
  const corner: number[][] = [];
  for (let i = 0; i <= 7; i++) corner.push(tail(ex, i / 7));
  for (let i = 1; i < 12; i++) { const a = A + (Math.PI / 2 - 2 * A) * i / 12; corner.push([r * (1 - Math.sin(a)), r * (1 - Math.cos(a))]); }
  for (let i = 7; i >= 0; i--) corner.push(tail(ey, i / 7).reverse());
  const back = [...corner].reverse(), out: number[] = [];
  for (const [a, b] of corner) out.push(x + w - a, y + b);
  for (const [a, b] of back) out.push(x + w - a, y + h - b);
  for (const [a, b] of corner) out.push(x + a, y + h - b);
  for (const [a, b] of back) out.push(x + a, y + b);
  return out;
}
export type Optics = {
  /** Width of the rounded edge, px. */
  bezel: number;
  /** Height of the glass above the background, px: the higher it is, the more it bends. */
  thickness: number;
  /** Magnification in the middle: 1 - flat glass, 1.2 - a lens. */
  magnify?: number;
};

const REFRACTION = 1.5;   // glass
const LUT_SIZE = 128;

/** How far the edge pulls the view inwards: the ray falls straight, the surface is convex, the rest is Snell's law. */
export function bezelProfile({ bezel, thickness }: Optics) {
  const lut = new Float32Array(LUT_SIZE + 1);
  for (let n = 0; n <= LUT_SIZE; n++) {
    const u = 1 - Math.max(n / LUT_SIZE, 0.012), u4 = u * u * u * u;
    const height = Math.pow(1 - u4, 0.25), slope = thickness / bezel * u * u * u * Math.pow(1 - u4, -0.75);
    const angle = Math.atan(slope), bent = Math.asin(Math.sin(angle) / REFRACTION);
    lut[n] = (0.35 + 0.65 * height) * thickness * Math.tan(angle - bent);
  }
  return lut;
}

let canvas: HTMLCanvasElement | undefined;

/** Displacement map: red - sideways, green - up and down, the middle of the scale means "leave as is". */
export function displacementMap(field: Field, optics: Optics, lut: Float32Array, scale: number): string {
  const { values, nx, ny, step } = field, { bezel, magnify = 1 } = optics;
  canvas ||= document.createElement('canvas');
  canvas.width = nx; canvas.height = ny;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.createImageData(nx, ny), out = image.data;
  const pull = 1 / magnify - 1, cx = (nx - 1) / 2, cy = (ny - 1) / 2, k = 255 / scale;
  for (let j = 0, o = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++, o++) {
      const d = values[o];
      let dx = 0, dy = 0;
      if (d < 1.5) {
        if (pull) { dx = (i - cx) * step * pull; dy = (j - cy) * step * pull; }
        const t = Math.max(-d, 0) / bezel;
        if (t < 1) {
          const gx = values[i < nx - 1 ? o + 1 : o] - values[i ? o - 1 : o];
          const gy = values[j < ny - 1 ? o + nx : o] - values[j ? o - nx : o];
          const len = Math.sqrt(gx * gx + gy * gy) || 1;
          const at = t * LUT_SIZE, n = at | 0, mag = lut[n] + (lut[n + 1] - lut[n]) * (at - n);
          dx = dx * t - gx / len * mag;
          dy = dy * t - gy / len * mag;
        }
      }
      const p = o * 4;
      out[p] = 127.5 + dx * k + 0.5; out[p + 1] = 127.5 + dy * k + 0.5; out[p + 2] = 128; out[p + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
