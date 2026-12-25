/**
 * Chat history: bubbles and dates. Sizes and the bubble outline come from the Telegram iOS sources, commit 4334a02
 * (ChatMessageBubbleImages, ChatMessageItemCommon, ChatMessageDateAndStatusNode).
 */
import type { Message } from './chat';
import { clamp, Scroller } from './motion';

export const W = 402, H = 874;
export const FLOOR = 795;                               // the history ends above the input field
export const EDGE = 9, RADIUS = 16, MERGED = 8;                 // screen edge to bubble body, corner radii
const MAX = W - 36 - EDGE;                               // the widest bubble
const PITCH = 22.4, PAD = 10.6;                          // line height of the 17 pt text, top and bottom padding together

export type Item = { m: Message; x: number; y: number; w: number; h: number; node: HTMLElement; fill: HTMLElement; outline: (w: number, h: number) => string };

/** Bubble outline. r - four corners: top left, top right, bottom right, bottom left. The tail sticks out by 4.8 pt. */
function bubblePath(x: number, y: number, w: number, h: number, r: number[], tail: boolean, mine: boolean) {
  const [a, b, c, d] = r.map((v) => Math.min(v, h / 2)), R = x + w, B = y + h, f = (n: number) => n.toFixed(2);
  const arc = (rad: number, px: number, py: number) => `A${rad} ${rad} 0 0 1 ${f(px)} ${f(py)}`;
  let s = `M${f(x + a)} ${f(y)}H${f(R - b)}${arc(b, R, y + b)}`;
  s += tail && mine ? `V${f(B - 8.5)}A11.5 10.5 0 0 0 ${f(R + 4.8)} ${f(B)}Q${f(R - 3.2)} ${f(B)} ${f(R - 6.5)} ${f(B - 2.76)}A16 16 0 0 1 ${f(R - 16)} ${f(B)}` : `V${f(B - c)}${arc(c, R - c, B)}`;
  s += tail && !mine ? `H${f(x + 16)}A16 16 0 0 1 ${f(x + 6.5)} ${f(B - 2.76)}Q${f(x + 3.2)} ${f(B)} ${f(x - 4.8)} ${f(B)}A11.5 10.5 0 0 0 ${f(x)} ${f(B - 8.5)}` : `H${f(x + d)}${arc(d, x, B - d)}`;
  return `${s}V${f(y + a)}${arc(a, x + a, y)}Z`;
}

const div = (cls: string, parent: Element, html = '') => {
  const n = document.createElement('div');
  n.className = cls; n.innerHTML = html;
  parent.append(n);
  return n;
};
const CHECKS = '<svg class="checks" width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"><path d="M1 5.3l2.900 3L9.600 1.400"/><path d="M6.900 7.600l.7.7L13.900 1.400"/></svg>';
const status = (m: Message) => `<span class="time">${m.time}${m.mine ? CHECKS : ''}</span>`;
const merges = (a?: Message, b?: Message) => !!a && !!b && a.mine === b.mine && a.day === b.day && b.minute - a.minute < 10;

export class Feed {
  items: Item[] = [];
  days: { y: number; node: HTMLElement }[] = [];
  height = 0;
  readonly scroll = new Scroller();

  constructor(private list: HTMLElement, messages: Message[]) {
    messages.forEach((m, i) => this.build(m, messages[i - 1], messages[i + 1]));
    this.scroll.place(this.scroll.max);
  }

  /** Feed coordinates to the screen. */
  screenY(y: number) { return FLOOR - this.height - 6 + y + this.scroll.max - this.scroll.value; }

  private build(m: Message, before?: Message, after?: Message) {
    let y = this.height;
    if (!before || before.day !== m.day) {
      y += 6;
      this.days.push({ y, node: div('day', this.list, `<span>${m.day}</span>`) });
      y += 34 + 4;
    } else y += merges(before, m) ? 2.3 : 6.7;
    const node = div(`msg ${m.mine ? 'mine' : ''}`, this.list), fill = div('fill', node), text = div('text', node, `<span></span><u class="gap${m.mine ? ' wide' : ''}"></u>`);
    text.firstElementChild!.textContent = m.text;
    if (m.link) text.lastElementChild!.outerHTML = `<br><a>${m.link}</a>`;
    text.style.maxWidth = `${MAX - 22}px`;
    div('stamp', node, status(m));
    const up = merges(before, m), down = merges(m, after), small = up ? MERGED : RADIUS, low = down ? MERGED : RADIUS;
    const corners = m.mine ? [RADIUS, small, low, RADIUS] : [small, RADIUS, RADIUS, low];
    const item: Item = { m, x: 0, y, w: 0, h: 0, node, fill, outline: (w, h) => `path("${bubblePath(6, 0, w, h, corners, !down, m.mine)}")` };
    this.items.push(item);
    this.resize(item, Math.max(40, Math.ceil(text.offsetWidth * 3) / 3 + 22), PAD + PITCH * Math.round(text.offsetHeight / PITCH));
  }

  /** Only the last message ever changes its size, so the ones above simply move with the bottom of the history. */
  resize(item: Item, w: number, h: number) {
    if (Math.abs(w - item.w) < 0.01 && Math.abs(h - item.h) < 0.01) return;
    item.w = w; item.h = h;
    item.x = item.m.mine ? W - EDGE - w : EDGE;
    item.node.style.width = `${w.toFixed(2)}px`; item.node.style.height = `${h.toFixed(2)}px`;
    item.fill.style.clipPath = item.outline(w, h);
    this.height = item.y + h;
    const max = Math.max(0, this.height + 6 - (FLOOR - 122));
    this.scroll.shift(max - this.scroll.max); this.scroll.max = max;
  }

  draw() {
    for (const it of this.items) {
      const y = this.screenY(it.y);
      it.node.style.transform = `translate(${it.x.toFixed(2)}px,${y.toFixed(2)}px)`;
      // The colour of an own message depends on its place on the screen: the bubble is a window into one gradient.
      if (it.m.mine) it.fill.style.backgroundPosition = `${(6 - it.x).toFixed(1)}px ${(-y).toFixed(1)}px`;
    }
    for (const d of this.days) {
      const y = this.screenY(d.y);
      d.node.style.transform = `translate(0,${y.toFixed(2)}px)`;
      d.node.style.opacity = String(clamp((y - 100) / 14));
    }
  }
}
