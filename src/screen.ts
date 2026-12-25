/** The chat screen without its history: wallpaper, input field, title bar. Sizes for a 402 x 874 screen. */
import attachUrl from '../assets/attach.png';
import micUrl from '../assets/mic.png';
import stickerUrl from '../assets/sticker.png';
import wallUrl from '../assets/wallpaper.webp';
import { CHAT } from './chat';
import { Feed, W } from './feed';
import { Glass } from './glass';
import { ICONS } from './icons';
import { avatar } from './images';

export const el = (cls: string, parent: Element, html = '') => {
  const node = document.createElement('div');
  node.className = cls; node.innerHTML = html;
  parent.append(node);
  return node;
};
export const move = (node: HTMLElement, x: number, y: number) => { node.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`; };
/** The glass of the buttons and fields in the chat. */
export const PANEL = { blur: 3.5, bezel: 14, thickness: 17, detail: 2, tint: 'rgb(72 72 72 / .5)', saturate: 1.15, shadow: 0.08 };
const panel = (parent: Element, x: number, y: number, w: number, h: number) => new Glass(parent, { ...PANEL }).setShape({ x, y, w, h, r: h / 2 });
const icon = (parent: Element, html: string, x: number, y: number, size: number) => { const n = el('label', parent, html); n.style.width = n.style.height = `${size}px`; move(n, x, y); return n; };
const picture = (url: string, size: number) => `<img src="${url}" width="${size}" height="${size}" alt="">`;

/** The history goes under the title bar and the input field. */
export function chatScreen(parent: Element) {
  const root = el('screen', parent);
  el('wall', root).style.backgroundImage = `url(${wallUrl})`;
  const feed = new Feed(el('list', root), CHAT.messages);
  el('edge top', root); el('edge bottom', root);
  panel(root, 26, 806, 40, 40); icon(root, picture(attachUrl, 30), 26, 806, 40);
  panel(root, 72, 806, 258, 40);
  move(el('hint', root, 'Message'), 85, 806);
  icon(root, picture(stickerUrl, 24), 294, 808, 36).style.opacity = '.62';
  panel(root, 336, 806, 40, 40); icon(root, picture(micUrl, 30), 336, 806, 40);
  panel(root, W - 60, 64, 44, 44);
  const face = el('face', root); move(face, W - 57, 67);
  face.append(avatar(CHAT.avatar, 38));
  panel(root, 16, 64, 44, 44); icon(root, ICONS.back, 16, 64, 44);
  title(root);
  return feed;
}
function title(parent: Element) {
  const node = el('label title', parent, '<div></div><small></small>');
  node.firstElementChild!.textContent = CHAT.name; node.lastElementChild!.textContent = CHAT.status;
  const wide = Math.max(118, node.offsetWidth + 48);
  panel(parent, (W - wide) / 2, 64, wide, 44);
  parent.append(node);
  node.style.width = `${wide}px`;
  move(node, (W - wide) / 2, 64);
}
