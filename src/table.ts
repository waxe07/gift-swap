/**
 * The table for two. It grows out of the message with a gift link: the preview of his gift becomes the left half,
 * the right half waits for mine. Then both gifts have to be moved at the same time.
 *
 * The rule of the swap is in one place, see `step`: his gift never gets further than mine and mine cannot arrive without his.
 */
import { CHAT } from './chat';
import { Drops, type Drop } from './drops';
import { EDGE, W, type Feed, type Item } from './feed';
import { Alive, card, MINE, THEIRS, type Gift } from './gifts';
import { ICONS } from './icons';
import { avatar } from './images';
import { clamp, lerp, part, rubber, smooth, Spring } from './motion';
import { el, move } from './screen';

// ---------- layout, px. x counts from the edge of the screen, y from the top of the message ----------
const WIDE = 384;                                        // the message as a table
const BLOCK = 20, INSET = 9, TOP = 55;                   // link preview: left edge, space after the bar, top
const HEAD = 50, CELL = 162, ROUND = 26;                 // two lines of the header, a half of the table
const LEFT = BLOCK + INSET, RIGHT = EDGE + WIDE - 11 - 6;
const MID = (LEFT + RIGHT) / 2, REACH = (RIGHT - LEFT - CELL) / 2;
const LOW = TOP + HEAD + CELL, CY = TOP + HEAD + CELL / 2;
const STRIP = LOW + 62, TILE = 54, GAP = 8;
const FOOT = STRIP + TILE + 11, BUTTON = 36, STAMP = 22;
const RISE = 40, BALL = 108;                             // how far a gift goes up or down on its way, size of the drop
const ABOVE = 40, HEIGHT = 520;                          // the canvas is larger than the message: a drop may leave it
const FACE = 30;

const SEAT = { stiffness: 300, damping: 24 }, LIFT = { stiffness: 460, damping: 34 }, GROW = { stiffness: 250, damping: 29 };
const CHASE = { stiffness: 1500, damping: 74 }, FOLLOW = { stiffness: 210, damping: 26 }, PASS = { stiffness: 150, damping: 22 };

/** A line of text that changes softly. */
class Line {
  private old: HTMLElement; private now: HTMLElement; private t = 1; private text = '';
  constructor(readonly node: HTMLElement, private shift = 5) { this.old = el('', node); this.now = el('', node); }
  set(text: string, atOnce = false) {
    if (text === this.text) return;
    [this.old, this.now] = [this.now, this.old];
    this.now.innerHTML = this.text = text; this.t = this.old.innerHTML && !atOnce ? 0 : 1;
    this.step(0);
  }
  get resting() { return this.t >= 1; }
  step(dt: number) {
    this.t = Math.min(1, this.t + dt / 0.26);
    const on = smooth(part(this.t, 0.4, 1)), off = smooth(part(this.t, 0, 0.42));
    this.now.style.opacity = on.toFixed(3); this.old.style.opacity = (1 - off).toFixed(3);
    this.now.style.transform = `translateY(${((1 - on) * this.shift).toFixed(2)}px)`; this.old.style.transform = `translateY(${(-off * this.shift).toFixed(2)}px)`;
  }
}
/** The photo of the owner on the edge of a gift. When the gift changes hands, it turns over. */
class Face {
  readonly node: HTMLElement; private sides: HTMLElement[];
  constructor(parent: Element, front: string, back: string) {
    this.node = el('owner', parent);
    this.sides = [front, back].map((id) => this.node.appendChild(avatar(id, FACE)));
  }
  draw(x: number, y: number, scale: number, turn: number) {
    const a = Math.cos(turn * Math.PI);
    this.node.style.transform = `translate(${(x - FACE / 2).toFixed(2)}px,${(y - FACE / 2).toFixed(2)}px) scale(${(scale * Math.max(0.04, Math.abs(a))).toFixed(3)},${scale.toFixed(3)})`;
    this.node.style.visibility = scale > 0.2 ? '' : 'hidden';
    this.sides[0].style.opacity = a >= 0 ? '1' : '0'; this.sides[1].style.opacity = a < 0 ? '1' : '0';
  }
}

type Hand = { x: Spring; y: Spring; size: Spring; round: Spring; wet: Spring; tilt: Spring; last: [number, number]; pull: [number, number] };
const hand = (size: number): Hand => {
  const s = (v: number, unit: number) => { const n = new Spring(v, SEAT); n.unit = unit; return n; };
  return { x: s(0, 100), y: s(0, 100), size: s(size, 100), round: s(ROUND, 20), wet: s(0, 1), tilt: s(0, 10), last: [0, 0], pull: [0, 0] };
};

export class Table {
  /** link - an ordinary message; pick - choosing a gift; ready - both lie on the table; done - they changed owners. */
  phase: 'link' | 'pick' | 'ready' | 'done' = 'link';
  readonly open = new Spring(0, GROW);
  /** Way of my gift and of his gift: 0 - at home, 1 - on the other side. */
  readonly mine = new Spring(0, FOLLOW);
  readonly theirs = new Spring(0, PASS);
  private flip = new Spring(0, { stiffness: 260, damping: 26 });
  private a = hand(CELL); private b = hand(TILE);        // his gift and mine
  private carry: 'strip' | 'finger' | 'table' = 'strip';
  private chosen = 2;
  private holding = false; private answer = 0; private sent = false; private lifted = false;
  private clock = 0; private until = 0;
  readonly strip = { x: new Spring(0, { stiffness: 230, damping: 30 }), max: Math.max(0, MINE.length * (TILE + GAP) - GAP - (RIGHT - LEFT)) };

  readonly loaded: Promise<unknown>;
  private narrow: number; private photo: number;
  private drops = new Drops(W, HEIGHT);
  private block: HTMLElement; private places: HTMLElement[]; private row: HTMLElement; private tiles: HTMLElement[]; private rows: HTMLElement[];
  private pictures: [Alive, Alive]; private faces: Face[]; private title: Line; private status: Line; private names: Line[]; private button: Line; private press: HTMLElement;

  constructor(private feed: Feed, private item: Item) {
    this.narrow = item.w; this.photo = item.w - 22 - INSET - 6;
    const root = el('table', item.node);
    root.style.left = `${-EDGE}px`;
    this.block = el('block', root);
    this.title = new Line(el('line name', root)); this.status = new Line(el('line', root));
    move(this.title.node, LEFT, TOP + 4); move(this.status.node, LEFT, TOP + 22);
    this.places = ['', ICONS.gift].map((icon) => el('place', this.block, icon));
    this.row = el('strip', root);
    this.tiles = MINE.map((g) => { const t = el('tile', this.row, `<div></div><img src="${g.image}" alt="">`); t.firstElementChild!.append(card(g, TILE)); return t; });
    this.names = [new Line(el('owned', root)), new Line(el('owned', root))];
    this.press = el('press', root);
    this.rows = [el('foot link', root, `<b>VIEW COLLECTIBLE</b><i></i><b>${ICONS.swap}SWAP</b>`), el('foot', root)];
    this.button = new Line(this.rows[1]);
    root.append(this.drops.canvas);
    move(this.drops.canvas, 0, -ABOVE);
    this.pictures = [new Alive(root), new Alive(root)];
    this.faces = [new Face(root, CHAT.avatar, 'waxe'), new Face(root, 'waxe', CHAT.avatar)];
    this.title.set('Telegram'); this.status.set(`${THEIRS.name} #${THEIRS.number}`);
    this.loaded = Promise.all([this.pictures[0].show(THEIRS), this.choose(this.chosen)]);
    this.draw();
  }

  get gift(): Gift { return MINE[this.chosen]; }
  private choose(n: number) { this.chosen = n; return this.pictures[1].show(this.gift); }
  private home(n: number): [number, number] { return [LEFT + TILE / 2 + n * (TILE + GAP) - this.strip.x.value, STRIP + TILE / 2]; }

  // ---------- what a finger can do. Coordinates are the same as in the layout ----------
  /** What lies under the finger. */
  at(x: number, y: number): 'swap' | 'cancel' | 'gift' | 'strip' | undefined {
    if (this.phase === 'link') return y > TOP + HEAD + this.photo && y < this.item.h - 14 && x > BLOCK + (this.narrow - 22) * 0.6 && x < EDGE + this.narrow ? 'swap' : undefined;
    if (y > FOOT - 4 && y < FOOT + BUTTON) return 'cancel';
    if (this.phase === 'ready' && Math.abs(x - this.b.x.value) < CELL / 2 && Math.abs(y - this.b.y.value) < CELL / 2 + 8) return 'gift';
    if (y > STRIP - 12 && y < STRIP + TILE + 10 && x > BLOCK && x < RIGHT + 6) return 'strip';
  }
  tile(x: number) { return clamp(Math.floor((x - LEFT + this.strip.x.value + GAP / 2) / (TILE + GAP)), 0, MINE.length - 1); }
  light(on: boolean) { this.press.style.opacity = on ? '1' : '0'; }

  begin() {
    if (this.phase !== 'link') return;
    this.phase = 'pick';
    this.open.to(1, GROW);
    this.say(`Swap with ${CHAT.first}`, 'Choose a gift to give');
    this.button.set('CANCEL');
  }
  /** Takes a gift off the strip. */
  pick(n: number, x: number, y: number) {
    if (this.carry === 'table') { this.leave(); this.drop(false); }
    this.choose(n);
    const b = this.b, [hx, hy] = this.home(n);
    b.x.set(hx); b.y.set(hy); b.size.set(TILE); b.round.set(14); b.wet.set(0); b.last = [hx, hy];
    this.carry = 'finger'; this.phase = 'pick';
    b.size.to(82, LIFT); b.wet.to(1, LIFT);
    this.lead(x, y);
  }
  /** The gift that lay on the table gives its place to another one. */
  private leave() {
    const node = el('place', this.block, `<img src="${this.gift.image}" alt="">`), at = `translate(${RIGHT - CELL - BLOCK}px,${HEAD}px)`;
    node.prepend(card(this.gift, CELL));
    node.animate([{ transform: at, opacity: 1 }, { transform: `${at} scale(.82)`, opacity: 0 }], { duration: 220, easing: 'ease-out' }).finished.then(() => node.remove());
  }
  lead(x: number, y: number) { this.b.x.to(clamp(x, 48, W - 48), CHASE); this.b.y.to(clamp(y - 14, 10, HEIGHT - ABOVE - 60), CHASE); }
  /** Lets the gift go: onto the table or back to the strip. */
  drop(onto: boolean) {
    const b = this.b;
    this.lifted = false;
    b.wet.to(0, LIFT);
    if (onto) {
      this.carry = 'table'; this.phase = 'ready';
      b.size.to(CELL, SEAT);
      this.mine.set(0); this.theirs.set(0); this.flip.set(0);
      this.say(undefined, `Now move your gift to ${CHAT.first}`);
    } else {
      this.carry = 'strip';
      b.size.to(TILE, LIFT);
      this.say(undefined, 'Choose a gift to give');
    }
  }
  /** My finger is on my gift: he sees it and takes his. */
  hold() { this.holding = this.lifted = true; this.answer = this.clock + 0.1; this.b.wet.to(1, LIFT); this.b.size.to(BALL, LIFT); }
  /** way - how far the finger has gone towards him, 0-1. */
  drag(way: number) { this.mine.set(way < 0 ? rubber(way * 200, 40) / 200 : Math.min(way, 1)); }
  release(speed: number) {
    this.holding = false; this.answer = 0;
    const both = Math.min(this.mine.value, this.theirs.value);
    if (both > 0.5 || (speed > 1.6 && both > 0.2)) return this.finish(speed);
    this.mine.to(0, FOLLOW); this.mine.velocity = clamp(speed, -4, 4);
    this.theirs.to(0, FOLLOW);
    for (const h of [this.a, this.b]) { h.wet.to(0, LIFT); h.size.to(CELL, SEAT); }
  }
  private finish(speed: number) {
    this.phase = 'done'; this.sent = true;
    this.mine.to(1, FOLLOW); this.mine.velocity = clamp(speed, 0, 4.5);
    this.theirs.to(1, FOLLOW);
  }
  /** Folds the table back into the message. */
  cancel() {
    if (this.phase === 'link') return;
    if (this.phase === 'done' && this.sent) return;
    this.phase = 'link'; this.until = 0;
    this.open.to(0, GROW);
    if (this.carry !== 'strip' && this.flip.target < 0.5) this.drop(false);
    this.say('Telegram', `${THEIRS.name} #${THEIRS.number}`);
  }
  private say(title: string | undefined, status: string) { if (title) this.title.set(title); this.status.set(status); }

  // ---------- motion ----------
  get resting() {
    return !this.holding && !this.until && !this.sent && this.carry !== 'finger' && [this.open, this.mine, this.theirs, this.flip, this.strip.x].every((s) => s.resting)
      && [this.a, this.b].every((h) => [h.x, h.y, h.size, h.round, h.wet, h.tilt].every((s) => s.resting)) && [this.title, this.status, this.button, ...this.names, ...this.pictures].every((l) => l.resting);
  }

  /** Returns true at the moment when the gifts change owners. */
  step(dt: number) {
    this.clock += dt;
    const { a, b, mine, theirs } = this;
    let swapped = false;

    // The rule. His gift follows mine and never gets ahead; the swap happens only when both have arrived.
    if (this.answer && this.clock > this.answer) { this.answer = 0; a.wet.to(1, LIFT); a.size.to(BALL, LIFT); }
    if (this.holding) {
      theirs.to(this.answer ? 0 : Math.max(0, mine.value), PASS);
      if (mine.value > 0.96 && theirs.value > 0.9) { this.holding = false; this.finish(1); }
    }
    if (this.sent && Math.min(mine.value, theirs.value) > 0.84) {
      this.sent = false; swapped = true;
      for (const h of [a, b]) { h.wet.to(0, LIFT); h.size.to(CELL, SEAT); }
      for (const p of this.pictures) p.play();                                                        // each gift greets its new owner
      this.flip.to(1); this.until = this.clock + 1.8;
      this.say('Swapped', `${THEIRS.name} #${THEIRS.number} is yours`);
      this.button.set('DONE');
    }
    if (this.until && this.clock > this.until) this.cancel();
    if (this.phase === 'link' && this.open.value < 0.004 && this.open.target === 0) { mine.set(0); theirs.set(0); this.flip.set(0); this.carry = 'strip'; }

    for (const s of [this.open, mine, theirs, this.flip, this.strip.x]) if (!(this.holding && s === mine)) s.step(dt);

    // His gift: from the preview to the left half and over the top to my side.
    const o = this.open.value, w = theirs.value, home = LEFT + this.photo / 2;
    a.size.step(dt); a.wet.step(dt);
    a.x.set(lerp(home, MID - REACH * (1 - 2 * w), o)); a.y.set(lerp(TOP + HEAD + this.photo / 2, CY - arc(w), o));
    a.round.set(lerp(4, lerp(ROUND, a.size.value / 2, a.wet.value), clamp(o)));
    // Mine: in the finger, or from the right half and along the bottom to his side.
    b.size.step(dt); b.wet.step(dt);
    if (this.carry === 'table') {
      const x = MID + REACH * (1 - 2 * mine.value), y = CY + arc(mine.value);
      const led = this.holding || this.phase === 'done';
      if (led && Math.hypot(b.x.value - x, b.y.value - y) < 1.5) { b.x.set(x); b.y.set(y); }         // exactly under the finger
      else { b.x.to(x, led ? CHASE : SEAT); b.y.to(y, led ? CHASE : SEAT); b.x.step(dt); b.y.step(dt); }
    } else {
      if (this.carry === 'strip') { const [x, y] = this.home(this.chosen); b.x.to(x, LIFT); b.y.to(y, LIFT); }
      b.x.step(dt); b.y.step(dt);
    }
    b.round.set(lerp(this.carry === 'table' ? ROUND : lerp(14, ROUND, part(b.size.value, TILE, CELL)), b.size.value / 2, b.wet.value));

    for (const h of [a, b]) {
      const vx = dt ? (h.x.value - h.last[0]) / dt : 0, vy = dt ? (h.y.value - h.last[1]) / dt : 0, v = Math.hypot(vx, vy), k = clamp(v / 5200, 0, 0.15) * h.wet.value;
      h.last = [h.x.value, h.y.value];
      const to: [number, number] = v > 1 ? [vx / v * k, vy / v * k] : [0, 0];
      const soft = 1 - Math.exp(-26 * dt);
      h.pull = [lerp(h.pull[0], to[0], soft), lerp(h.pull[1], to[1], soft)];
      h.tilt.to(clamp(vx / 42, -13, 13) * h.wet.value, { stiffness: 190, damping: 17 }); h.tilt.step(dt);
    }
    for (const l of [this.title, this.status, this.button, ...this.names, ...this.pictures]) l.step(dt);
    return swapped;
  }

  draw() {
    const { a, b } = this, o = clamp(this.open.value, 0, 1.05), on = clamp(o), swapped = this.flip.target > 0.5;
    const wide = lerp(this.narrow, WIDE, o), foot = lerp(TOP + HEAD + this.photo + 8, FOOT, o), size = lerp(this.photo, a.size.value, o);
    this.feed.resize(this.item, wide, foot + BUTTON + STAMP);
    this.block.style.width = `${(wide - 22).toFixed(2)}px`; this.block.style.height = `${(foot + BUTTON - TOP).toFixed(2)}px`;

    // The other half and the strip come out from under the preview. While the gifts are on their way, both places stay visible.
    const come = smooth(part(on, 0.35, 0.95)), seated = this.carry === 'table' && b.size.value > 90, free = this.carry === 'table' ? 1 - smooth(part(b.size.value, 100, 156)) : 1;
    const busy = smooth(Math.max(a.wet.value, this.lifted ? b.wet.value : 0));
    this.places.forEach((node, n) => {
      node.style.opacity = (come * Math.max(busy, n ? free : 0)).toFixed(3);
      node.style.transform = `translate(${(n ? RIGHT - CELL - BLOCK - (1 - come) * 60 : INSET).toFixed(2)}px,${HEAD}px)`;
    });
    this.places[1].classList.toggle('near', this.carry === 'finger'); this.places[1].classList.toggle('seated', seated);
    this.row.style.opacity = (smooth(part(on, 0.5, 1)) * (1 - 0.72 * (swapped ? 1 : busy))).toFixed(3);
    this.row.style.transform = `translate(${BLOCK}px,${(foot - FOOT + STRIP - 10).toFixed(2)}px)`;
    this.row.style.width = `${Math.max(0, wide - 22).toFixed(1)}px`;
    this.tiles.forEach((t, n) => {
      const out = n === this.chosen && (this.carry !== 'strip' || b.size.value > TILE + 0.5);
      t.style.transform = `translate(${(INSET + n * (TILE + GAP) - this.strip.x.value + (1 - on) * n * 7).toFixed(2)}px,10px)`;
      t.classList.toggle('out', out);
    });

    const out = this.carry !== 'strip' || b.size.value > TILE + 0.5, left = this.phase === 'link' && swapped ? smooth(part(on, 0.2, 0.75)) : 1;
    const shapes: [Drop, Drop] = [
      { gift: THEIRS, x: a.x.value, y: a.y.value + ABOVE, size, round: a.round.value, wet: a.wet.value * on, alpha: 1, pull: a.pull },
      { gift: this.gift, x: b.x.value, y: b.y.value + ABOVE, size: b.size.value, round: b.round.value, wet: b.wet.value, alpha: out ? left * (swapped ? 1 : Math.min(1, on * 3)) : 0, pull: b.pull }];
    this.drops.draw(shapes, this.carry === 'table' ? 54 * smooth(Math.min(a.wet.value, b.wet.value)) : 0, this.carry === 'finger' || (this.carry === 'strip' && out) ? 1 : 0);
    [a, b].forEach((h, n) => {
      const s = shapes[n], k = s.size * lerp(0.62, 0.68, s.wet), img = this.pictures[n].node;
      img.style.transform = `translate(${(s.x - 200).toFixed(2)}px,${(s.y - ABOVE - 200).toFixed(2)}px) rotate(${h.tilt.value.toFixed(2)}deg) scale(${(k / 400).toFixed(4)})`;
      img.style.opacity = s.alpha.toFixed(3);
    });
    // While the table folds, his card slides over mine. The picture lies above the canvas, so the covered part of it is cut off by hand.
    const scale = shapes[1].size * 0.62 / 400, seen = 200 - (b.x.value - a.x.value + size / 2) / scale;
    this.pictures[1].node.style.clipPath = swapped && this.phase === 'link' ? `inset(-80px ${clamp(400 - seen, -80, 400).toFixed(1)}px -80px -80px)` : '';

    // Captions belong to the sides of the table, not to the gifts: they fade while the gifts are on their way.
    const label = (g: Gift) => `<b>${g.name}</b>${g.model} #${g.number}`;
    const calm = 1 - busy, unseen = calm < 0.1, passed = this.carry === 'table' && Math.min(this.mine.value, this.theirs.value) > 0.5;
    this.names[0].set(label(passed ? this.gift : THEIRS), unseen);
    this.names[1].set(this.carry === 'table' ? label(passed ? THEIRS : this.gift) : '<b>Your gift</b>', unseen);
    [LEFT, RIGHT - CELL].forEach((x, n) => {
      const node = this.names[n].node;
      node.style.opacity = (smooth(part(on, 0.5, 1)) * calm).toFixed(3);
      move(node, x, LOW + 19);
    });

    // The photos are hands: on the way each of them moves behind its gift, as if pushing it.
    const shown = smooth(part(on, 0.7, 1)), flip = this.flip.value;
    [a, b].forEach((h, n) => {
      const side = n ? -1 : 1, turn = Math.PI / 2 * (1 + side * Math.sin(Math.PI * clamp((n ? this.mine : this.theirs).value))), far = (n ? b.size.value : size) / 2 + 1;
      const grown = n ? shown * (this.carry === 'table' ? smooth(part(b.size.value, 90, 106)) : 0) * left : shown;
      this.faces[n].draw(h.x.value + Math.cos(turn) * far, h.y.value + Math.sin(turn) * far, grown * lerp(1, 1.12, h.wet.value), flip);
    });

    // Buttons under the preview.
    this.rows.forEach((r, n) => { move(r, BLOCK, foot); r.style.width = `${(wide - 22).toFixed(2)}px`; r.style.opacity = smooth(n ? part(on, 0.45, 1) : 1 - part(on, 0, 0.45)).toFixed(3); });
    const wholeRow = this.phase !== 'link';
    this.press.style.width = `${(wholeRow ? wide - 22 : 82).toFixed(1)}px`;
    move(this.press, wholeRow ? BLOCK : BLOCK + wide - 22 - 82, foot);
  }
}
/** The way over or under the other gift. */
const arc = (way: number) => RISE * Math.pow(Math.sin(Math.PI * clamp(way)), 1.2);
