/** Gifts from the open library cdn.changes.tg. These models, backdrops and symbols do exist, the numbers are within the issued quantity. Who owns them is made up. */
import bear from '../assets/gifts/bear.webp';
import bearSymbol from '../assets/gifts/bear-symbol.webp';
import bearMoves from '../assets/gifts/bear.tgs';
import candle from '../assets/gifts/candle.webp';
import candleSymbol from '../assets/gifts/candle-symbol.webp';
import candleMoves from '../assets/gifts/candle.tgs';
import cat from '../assets/gifts/cat.webp';
import catSymbol from '../assets/gifts/cat-symbol.webp';
import catMoves from '../assets/gifts/cat.tgs';
import helmet from '../assets/gifts/helmet.webp';
import helmetSymbol from '../assets/gifts/helmet-symbol.webp';
import helmetMoves from '../assets/gifts/helmet.tgs';
import lamp from '../assets/gifts/lamp.webp';
import lampSymbol from '../assets/gifts/lamp-symbol.webp';
import lampMoves from '../assets/gifts/lamp.tgs';
import peach from '../assets/gifts/peach.webp';
import peachSymbol from '../assets/gifts/peach-symbol.webp';
import peachMoves from '../assets/gifts/peach.tgs';
import phoenix from '../assets/gifts/phoenix.webp';
import phoenixSymbol from '../assets/gifts/phoenix-symbol.webp';
import phoenixMoves from '../assets/gifts/phoenix.tgs';
import shard from '../assets/gifts/shard.webp';
import shardSymbol from '../assets/gifts/shard-symbol.webp';
import shardMoves from '../assets/gifts/shard.tgs';
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light';
import { BACKDROPS, type Backdrop } from './color';

export type Gift = { name: string; model: string; number: number; backdrop: Backdrop; image: string; symbol: string; moves: string; marks?: HTMLCanvasElement };
const gift = (name: string, model: string, number: number, backdrop: keyof typeof BACKDROPS, image: string, symbol: string, moves: string): Gift => ({ name, model, number, backdrop: BACKDROPS[backdrop], image, symbol, moves });

export const THEIRS = gift('Neko Helmet', 'Tokyo Sunset', 4812, 'Persimmon', helmet, helmetSymbol, helmetMoves);
export const MINE = [
  gift('Astral Shard', 'Tourmaline', 1206, 'Lavender', shard, shardSymbol, shardMoves),
  gift('Scared Cat', 'Celestia', 3051, 'Navy Blue', cat, catSymbol, catMoves),
  gift('Toy Bear', 'Diamond', 21408, 'Electric Indigo', bear, bearSymbol, bearMoves),
  gift('Precious Peach', 'Iridescent', 884, 'Strawberry', peach, peachSymbol, peachMoves),
  gift('Genie Lamp', 'Goldfish', 940, 'Mint Green', lamp, lampSymbol, lampMoves),
  gift('Heroic Helmet', 'Phoenix', 512, 'Burgundy', phoenix, phoenixSymbol, phoenixMoves),
  gift('Eternal Candle', 'Iceberg', 1870, 'Neon Blue', candle, candleSymbol, candleMoves),
];

/** The symbol pattern of a card as a mask, 512 x 512: two rings around the gift, the outer one is fainter. */
export async function loadMarks() {
  await Promise.all([THEIRS, ...MINE].map(async (g) => {
    const symbol = new Image(), size = 512, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
    symbol.src = g.symbol;
    await symbol.decode();
    canvas.width = canvas.height = size;
    for (let n = 0; n < 14; n++) {
      const inner = n < 6, a = (inner ? n / 6 : (n - 6) / 8) * Math.PI * 2 + (inner ? 0.52 : 0.2), far = (inner ? 0.33 : 0.5) * size, s = (inner ? 0.127 : 0.106) * size;
      ctx.globalAlpha = inner ? 0.34 : 0.22;
      ctx.drawImage(symbol, size / 2 + Math.cos(a) * far - s / 2, size / 2 + Math.sin(a) * far - s / 2, s, s);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    g.marks = canvas;
  }));
}

/** A small card for the strip. */
export function card(g: Gift, size: number) {
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!, px = size * 3;
  canvas.width = canvas.height = px;
  const fill = ctx.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px * 0.68);
  fill.addColorStop(0, g.backdrop.center); fill.addColorStop(1, g.backdrop.edge);
  ctx.fillStyle = fill; ctx.fillRect(0, 0, px, px);
  const ink = document.createElement('canvas'), c = ink.getContext('2d')!;
  ink.width = ink.height = px;
  c.drawImage(g.marks!, 0, 0, px, px); c.globalCompositeOperation = 'source-in'; c.fillStyle = g.backdrop.pattern; c.fillRect(0, 0, px, px);
  ctx.drawImage(ink, 0, 0);
  return canvas;
}

/** A living gift. It stands on its first frame, which looks the same as the still picture, and plays its own animation once when asked. */
export class Alive {
  readonly node = document.createElement('div');
  private ready = new Map<Gift, { node: HTMLElement; player: AnimationItem }>();
  private player?: AnimationItem; private gift?: Gift; private time = -1;
  constructor(parent: Element) { this.node.className = 'gift'; parent.append(this.node); }

  async show(gift: Gift) {
    if (gift === this.gift) return;
    this.gift = gift; this.time = -1; this.player = undefined;
    this.node.replaceChildren(Object.assign(new Image(), { src: gift.image }));
    let mine = this.ready.get(gift);
    if (!mine) {
      const packed = await (await fetch(gift.moves)).blob(), node = document.createElement('div');
      const animationData = await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).json();
      mine = { node, player: lottie.loadAnimation({ container: node, renderer: 'svg', loop: false, autoplay: false, animationData }) };
      this.ready.set(gift, mine);
    }
    mine.player.goToAndStop(0, true);
    if (this.gift !== gift) return;
    this.player = mine.player;
    this.node.replaceChildren(mine.node);
  }
  play() { if (this.time < 0) this.time = 0; }
  get resting() { return this.time < 0; }
  step(dt: number) {
    if (this.time < 0 || !this.player) return;
    this.time += dt;
    const frame = this.time * this.player.frameRate;
    if (frame >= this.player.totalFrames) { this.time = -1; this.player.goToAndStop(0, true); } else this.player.goToAndStop(frame, true);
  }
}
