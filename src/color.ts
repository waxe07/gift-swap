/** Gift backdrops from the open library (backdrops.json). They are mixed in OKLab, so there is no muddy grey where two of them meet. */
export type Backdrop = { center: string; edge: string; pattern: string };

export const BACKDROPS = {
  'Electric Indigo': { center: '#a980f3', edge: '#5b62d8', pattern: '#3722ab' },
  Persimmon: { center: '#e7a75a', edge: '#c5675f', pattern: '#ad0e00' },
  Lavender: { center: '#b789e4', edge: '#8a5abc', pattern: '#5b10ab' },
  'Navy Blue': { center: '#6c9edd', edge: '#5c6ec9', pattern: '#1239a2' },
  Strawberry: { center: '#dd8e6f', edge: '#b75a60', pattern: '#a90c0c' },
  'Mint Green': { center: '#7ecb82', edge: '#459e5a', pattern: '#026b22' },
  Burgundy: { center: '#a35e66', edge: '#6d414a', pattern: '#340307' },
  'Neon Blue': { center: '#7596f9', edge: '#6862e4', pattern: '#2828bc' },
} satisfies Record<string, Backdrop>;

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));

export function oklab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
