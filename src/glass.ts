/**
 * Glass on a page. Layers from bottom to top: shadow, the page seen through the glass (refracted and slightly blurred), tint, rim.
 *
 * Refraction works in Chrome, Edge, Android and desktop shells built on Chromium: backdrop-filter with a custom SVG filter, the same trick as
 * WaveContainer in Telegram Web. Safari and Firefox do not accept such a filter: they keep the blur, the shape and the rim.
 */
import { bezelProfile, buildField, displacementMap, roundLoop, toPath, type Box, type Optics, type Shape } from './liquid';

const NS = 'http://www.w3.org/2000/svg';
/** Width of the screen, px. */
const SCREEN = 402;
const CAN_REFRACT = /Chrom(e|ium)\/|Edg\//.test(navigator.userAgent) && !/iPhone|iPad/.test(navigator.userAgent);

type GlassOptions = Optics & {
  blur?: number;
  saturate?: number;
  brightness?: number;
  /** Tint of the glass, any CSS colour. */
  tint?: string;
  /** How many times the refraction map is finer than the page. Clear glass needs 2: with a coarse map the edges turn into steps. */
  detail?: number;
  shadow?: number;
  rim?: number;
  /** How visible the sides are, 0-1. System glass has almost none, a drop on black needs them. */
  side?: number;
};

/** Map density for clear glass. Raised to the screen density when a video is recorded. */
const DETAIL = (window as any).__detail || 2;
/** Light falls strictly from above: on an iPhone the top and the bottom of the glass shine and the sides stay clean. Measured on an iPhone 15 Pro Max. */
const RIM_LEVELS = 16, RIM_POWER = 3.4;

const mapCache = new Map<string, string>();
const CACHE_LIMIT = 160;
let ids = 0;
let defs: SVGSVGElement | undefined;
let waiting: Promise<unknown>[] = [];

/** For frame-by-frame recording: wait until all new maps are in place. */
export async function settled() { const w = waiting; waiting = []; await Promise.all(w); }

const svg = (tag: string, attrs: Record<string, string | number> = {}, parent?: Element) => {
  const node = document.createElementNS(NS, tag);
  for (const name in attrs) node.setAttribute(name, String(attrs[name]));
  parent?.append(node);
  return node;
};

export class Glass {
  root = document.createElement('div');
  private back = document.createElement('div');
  private art: SVGElement;
  private under: SVGElement;
  private shadowPath: SVGElement;
  private clip: SVGElement;
  private feImage?: SVGElement;
  private lut: Float32Array;
  private scale: number;
  private key = '';
  private size = '';
  private lit: SVGElement[] = [];
  private maxPull: number;

  constructor(parent: Element, private options: GlassOptions) {
    const { blur = 0, saturate = 1.25, brightness = 1, tint = 'transparent', shadow = 0.22, rim = 1 } = options;
    const id = `lg${++ids}`;
    this.lut = bezelProfile(options);
    this.maxPull = Math.max(...this.lut);
    this.scale = Math.ceil((this.maxPull + (options.magnify && options.magnify > 1 ? 40 * (1 - 1 / options.magnify) : 0)) * 2 + 2);
    this.root.className = 'glass';
    this.back.className = 'glass-back';

    this.under = svg('svg', { class: 'glass-art' });
    // Only a soft shadow. No dark outline: on a light cover it reads as dirty black pixels.
    this.shadowPath = svg('path', { fill: '#000', opacity: shadow, style: 'filter:blur(14px)', transform: 'translate(0 5)' }, this.under);
    this.art = svg('svg', { class: 'glass-art' });
    const own = svg('defs', {}, this.art);
    this.clip = svg('path', {}, svg('clipPath', { id: `${id}c` }, own));
    const inside = svg('g', { 'clip-path': `url(#${id}c)` }, this.art);
    // Rim by thirds of a point from the edge: 0.31 / 0.22 / 0.15 of white, then a soft 6 pt falloff. Half of the stroke is cut off by the clip.
    const lit = svg('g', { id: `${id}r`, fill: 'none', stroke: '#fff' }, own);
    for (let n = 1; n <= RIM_LEVELS; n++) this.lit.push(svg('path', { 'stroke-opacity': n / RIM_LEVELS }, lit));
    for (const [width, alpha, blur] of [[8, 0.055, 2.2], [2, 0.12, 0], [1.33, 0.075, 0], [0.67, 0.105, 0]]) {
      svg('use', { href: `#${id}r`, 'stroke-width': width, opacity: alpha * rim, ...(blur ? { style: `filter:blur(${blur}px)` } : {}) }, inside);
    }

    this.back.style.background = tint;
    if (CAN_REFRACT) {
      defs ||= document.body.appendChild(svg('svg', { width: 0, height: 0, style: 'position:absolute' })) as SVGSVGElement;
      const f = svg('filter', { id, x: 0, y: 0, width: 1, height: 1, 'color-interpolation-filters': 'sRGB', primitiveUnits: 'userSpaceOnUse' }, defs);
      if (blur) svg('feGaussianBlur', { stdDeviation: blur, edgeMode: 'duplicate' }, f);
      if (saturate !== 1) svg('feColorMatrix', { type: 'saturate', values: saturate }, f);
      const transfer = svg('feComponentTransfer', { result: 'scene' }, f);
      for (const c of 'RGB') svg(`feFunc${c}`, { type: 'linear', slope: brightness }, transfer);
      this.feImage = svg('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'map' }, f);
      svg('feDisplacementMap', { in: 'scene', in2: 'map', scale: this.scale, xChannelSelector: 'R', yChannelSelector: 'G' }, f);
      // Where the glass squeezes the picture, pixels get skipped and shimmer. A barely visible blur after the displacement removes that.
      if (!options.blur || options.blur < 1) svg('feGaussianBlur', { stdDeviation: 0.3, edgeMode: 'duplicate' }, f);
      this.back.style.backdropFilter = `url(#${id})`;
    } else {
      const css = `blur(${blur + 1.5}px) saturate(${saturate}) brightness(${brightness})`;
      this.back.style.backdropFilter = css;
      this.back.style.setProperty('-webkit-backdrop-filter', css);
    }
    this.root.append(this.under, this.back, this.art);
    parent.append(this.root);
  }

  /**
   * A single shape. The field and the map live in its own coordinates, so plain movement needs no recalculation.
   * The box never leaves the screen: there is no page behind the glass out there, and Chrome would shift the refraction by the missing part.
   */
  setShape(s: Shape) {
    const pad = 12, w = Math.round(s.w * 2) / 2, h = Math.round(s.h * 2) / 2, x = s.x + (s.w - w) / 2, y = s.y + (s.h - h) / 2;
    const from = Math.max(0, x - pad), to = Math.min(SCREEN, x + Math.ceil(w) + pad), inside = Math.round((x - from) * 2) / 2;
    this.root.style.transform = `translate(${(x - inside).toFixed(3)}px,${(y - pad).toFixed(3)}px)`;
    this.draw({ x: inside, y: pad, w, h, r: s.r }, { w: Math.floor(to - x + inside + 0.01), h: Math.ceil(h) + pad * 2 });
  }

  private draw(shape: Shape, box: Box) {
    const key = [shape.x, shape.y, shape.w, shape.h, shape.r].map((n) => n.toFixed(1)).join() + `|${box.w}x${box.h}`;
    if (key === this.key) return;
    this.key = key;
    const loop = roundLoop(shape), path = toPath(loop);
    const size = `${box.w}x${box.h}`;
    if (size !== this.size) {
      this.size = size;
      this.root.style.width = `${box.w}px`;
      this.root.style.height = `${box.h}px`;
    }
    const css = `path("${path}")`;
    this.back.style.clipPath = css;
    // Shadow outside only: under clear glass it would darken the background.
    this.under.style.clipPath = `path(evenodd,"M-40 -40H${box.w + 40}V${box.h + 50}H-40Z${path}")`;
    for (const node of [this.shadowPath, this.clip]) node.setAttribute('d', path);
    this.light(loop);

    if (this.feImage) {
      const { bezel, thickness, magnify = 1 } = this.options, detail = (this.options.detail || 1) > 1 ? DETAIL : 1, fe = this.feImage, cacheKey = `${bezel}|${thickness}|${magnify}|${key}`;
      fe.setAttribute('width', String(box.w + 1 / detail)); fe.setAttribute('height', String(box.h + 1 / detail));
      let url = mapCache.get(cacheKey);
      if (!url) {
        url = displacementMap(buildField(shape, box, 1 / detail), this.options, this.lut, this.scale);
        mapCache.set(cacheKey, url);
        if (mapCache.size > CACHE_LIMIT) mapCache.delete(mapCache.keys().next().value!);
      }
      // Let the browser decode the image first, then swap it in: otherwise the filter has no map for a frame and the glass blinks.
      const image = new Image();
      image.src = url;
      waiting.push(image.decode().then(() => { if (this.key === key) fe.setAttribute('href', url!); }, () => undefined));
      if (waiting.length > 60) waiting = waiting.slice(-20);
    }
  }

  /** The rim: every piece of the outline shines according to its own angle to the light. Pieces are grouped into a few brightness levels. */
  private light(p: number[]) {
    const d = new Array<string>(RIM_LEVELS + 1).fill(''), count = p.length;
    for (let n = 0, last = -1; n < count; n += 2) {
      const x = p[n], y = p[n + 1], x2 = p[(n + 2) % count], y2 = p[(n + 3) % count];
      // The slope is taken from four points, otherwise it jitters on straight parts.
      const tx = p[(n + 4) % count] - p[(n - 2 + count) % count], ty = p[(n + 5) % count] - p[(n - 1 + count) % count], len = Math.hypot(tx, ty) || 1;
      const level = Math.max(Math.round((this.options.side ?? 0.12) * RIM_LEVELS), Math.round(Math.pow(Math.abs(tx) / len, RIM_POWER) * RIM_LEVELS));   // the sides never fade to zero, or the edge gets lost on black
      d[level] += (level === last ? '' : `M${x.toFixed(2)} ${y.toFixed(2)}`) + `L${x2.toFixed(2)} ${y2.toFixed(2)}`;
      last = level;
    }
    this.lit.forEach((node, n) => node.setAttribute('d', d[n + 1]));
  }
}
