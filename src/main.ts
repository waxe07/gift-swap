/**
 * Telegram for iOS where two people swap gifts inside a chat: a message with a gift link opens into a table for two,
 * each puts one gift on it, and both move them to each other at the same time. Nobody has to go first.
 */
import { CHAT } from './chat';
import { FLOOR, H, W, type Feed } from './feed';
import { loadMarks } from './gifts';
import { settled } from './glass';
import { ICONS } from './icons';
import { clamp, Tracker } from './motion';
import { chatScreen, el } from './screen';
import { Table } from './table';

if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) document.body.classList.add('apple');
const phone = document.getElementById('phone')!;
const HOLD = 0.16;               // a finger that stays on a small gift this long takes it
const SPAN = 185;                // the distance between the two halves of the table

let clock = 0, feed: Feed, table: Table;

async function start() {
  await Promise.all([document.fonts?.ready, loadMarks()]);
  feed = chatScreen(phone);
  table = new Table(feed, feed.items[feed.items.length - 1]);
  await table.loaded;
  feed.scroll.place(feed.scroll.max);
  el('island', phone); el('clock', phone, '9:41'); el('system', phone, ICONS.system);
  listen(); fit(); wake();
  Object.assign(window, { __settled: settled, __scene: { feed, table, chat: CHAT, get running() { return running; } }, __ready: true });
}

function frame(dt: number) {
  clock += dt;
  if (grab?.kind === 'choose' && clock - grab.since > HOLD) take(grab);
  feed.scroll.step(dt);
  if (table.step(dt)) navigator.vibrate?.([14, 40, 22]);
  table.draw(); feed.draw();
}

// ---------- gestures ----------
type Grab = { kind: 'scroll' | 'button' | 'choose' | 'strip' | 'carry' | 'swap'; x: number; y: number; at: [number, number]; since: number; base: number; across: Tracker; down: Tracker };
let grab: Grab | undefined;
const local = (e: PointerEvent): [number, number] => { const b = phone.getBoundingClientRect(), k = b.width / W; return [(e.clientX - b.left) / k, (e.clientY - b.top) / k]; };
/** From the screen to the message with the table. */
const inside = ([x, y]: [number, number]): [number, number] => [x, y - feed.screenY(feed.items[feed.items.length - 1].y)];
function take(g: Grab) { g.kind = 'carry'; table.pick(table.tile(g.x), ...inside(g.at)); navigator.vibrate?.(8); }

function listen() {
  phone.addEventListener('pointerdown', (e) => {
    if (grab) return;
    const [x, y] = local(e);
    if (y < 112 || y > FLOOR + 4) return;
    phone.setPointerCapture(e.pointerId);
    const what = table.at(...inside([x, y]));
    grab = { kind: 'scroll', x, y, at: [x, y], since: clock, base: 0, across: new Tracker(), down: new Tracker() };
    grab.across.reset(x, performance.now()); grab.down.reset(y, performance.now());
    if (what === 'swap' || what === 'cancel') { grab.kind = 'button'; table.light(true); }
    else if (what === 'strip') { grab.kind = 'choose'; grab.base = table.strip.x.value; table.strip.x.set(grab.base); }
    else if (what === 'gift') { grab.kind = 'swap'; table.hold(); navigator.vibrate?.(8); }
    else feed.scroll.grab();
    wake();
  });
  phone.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const g = grab, [x, y] = local(e), dx = x - g.x, dy = y - g.y;
    g.across.push(x, performance.now()); g.down.push(y, performance.now());
    if (g.kind === 'button' && Math.hypot(dx, dy) > 12) { table.light(false); g.kind = 'scroll'; feed.scroll.grab(); }
    if (g.kind === 'choose' && Math.hypot(dx, dy) > 7) { if (Math.abs(dx) > Math.abs(dy) * 1.2) g.kind = 'strip'; else take(g); }
    if (g.kind === 'scroll') feed.scroll.drag(g.at[1] - y);
    else if (g.kind === 'strip') table.strip.x.set(clamp(g.base - dx, 0, table.strip.max));
    else if (g.kind === 'carry') table.lead(...inside([x, y]));
    else if (g.kind === 'swap') table.drag(-dx / SPAN);
    g.at = [x, y];
    wake();
  });
  const finish = () => {
    if (!grab) return;
    const g = grab, now = performance.now(), vx = g.across.velocity(now), vy = g.down.velocity(now);
    grab = undefined;
    table.light(false);
    if (g.kind === 'button') { if (table.phase === 'link') { table.begin(); feed.scroll.down(); } else table.cancel(); }
    else if (g.kind === 'choose') { take(g); table.drop(true); }                                       // a tap is enough
    else if (g.kind === 'carry') table.drop(inside(g.at)[1] < 330);
    else if (g.kind === 'strip') { const s = table.strip; s.x.velocity = -vx; s.x.to(clamp(s.x.value - vx * 0.22, 0, s.max)); }
    else if (g.kind === 'swap') table.release(-vx / SPAN);
    else feed.scroll.release(-vy);
    wake();
  };
  phone.addEventListener('pointerup', finish);
  phone.addEventListener('pointercancel', finish);
}

// ---------- the loop runs only while something moves ----------
let running = false, last = 0;
function wake() {
  if (running || !table) return;
  running = true; last = 0;
  requestAnimationFrame(loop);
}
function loop(now: number) {
  frame(last ? Math.min((now - last) / 1000, 1 / 24) : 1 / 60);
  last = now;
  if (grab || !table.resting || !feed.scroll.resting) requestAnimationFrame(loop); else running = false;
}

/** On a computer - a phone in a frame, on a phone - the whole screen. */
function fit() {
  const w = innerWidth, h = innerHeight, bare = new URLSearchParams(location.search).has('bare');
  const wide = !bare && w > 520, k = bare ? 1 : wide ? Math.min(1.15, (h - 60) / (H + 24)) : Math.min(w / W, h / H);
  document.body.classList.toggle('framed', wide);
  document.body.classList.toggle('film', bare);          // recording without a graphics card: the blur needs a page to the right of the screen
  phone.style.transform = k === 1 ? '' : `scale(${k})`;
  if (bare) phone.style.cssText = 'left:0;top:0;margin:0';
}
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('resize', () => { fit(); wake(); });
start();
