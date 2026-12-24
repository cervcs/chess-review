// A chessboard: sliding pieces, click or drag to move, arrows, a rating badge, and right-drag to draw.
import { Chess } from './chess.js';
import { KIND, NAMES } from './core.js?v=15';

const COLOURS = { best: '#2f6fed', mine: '#e08a00' };

export class Board {
  constructor(el, { onMove, label = 'Chessboard' } = {}) {
    this.el = el; this.onMove = onMove; this.flipped = false; this.pieces = new Map(); this.sel = null; this.notes = [];
    el.classList.add('bd'); el.setAttribute('role', 'group'); el.setAttribute('aria-label', label);
    el.innerHTML = Array.from({ length: 64 }, (_, i) => `<${onMove ? 'button type="button"' : 'div'} class="sq${(i + (i >> 3)) % 2 ? ' d' : ''}"></${onMove ? 'button' : 'div'}>`).join('') +
      '<div class="pcs"></div><svg class="arr" viewBox="0 0 8 8" aria-hidden="true"></svg><div class="bdg" hidden></div><div class="promo" hidden></div>';
    this.sq = [...el.querySelectorAll('.sq')]; [this.layer, this.svg, this.bdg, this.promo] = ['.pcs', '.arr', '.bdg', '.promo'].map(q => el.querySelector(q));
    if (onMove) this.listen();
  }
  name(i) { const r = i >> 3, f = i % 8; return 'abcdefgh'[this.flipped ? 7 - f : f] + (this.flipped ? r + 1 : 8 - r); }
  xy(s) { const f = s.charCodeAt(0) - 97, r = +s[1] - 1; return this.flipped ? [7 - f, r] : [f, 7 - r]; }

  // {fen, last: {from,to}, best: 'e2e4', kind: rating of the last move, locked}
  set(o) {
    const flip = o.flipped ?? this.flipped, turned = flip !== this.flipped;
    if (o.fen !== this.o?.fen || turned) { this.notes = []; this.sel = null; }
    this.flipped = flip; this.o = o; this.c = new Chess(o.fen);
    const next = new Map(); for (const row of this.c.board()) for (const p of row) if (p) next.set(p.square, p.color + p.type);
    const old = this.pieces, now = new Map(), spare = [];
    for (const [s, x] of old) next.get(s) === x.k ? now.set(s, x) : spare.push([s, x]);
    for (const [s, k] of next) {
      if (now.has(s)) continue;
      let at = spare.findIndex(([f, x]) => x.k === k && o.last && f === o.last.from && s === o.last.to);
      if (at < 0) at = spare.findIndex(([, x]) => x.k === k);
      let x;
      if (at >= 0) [[, x]] = spare.splice(at, 1);
      else { x = { k, el: document.createElement('div') }; x.el.className = 'pc'; x.el.style.backgroundImage = `url(pieces/${k}.svg)`; this.place(x.el, s); this.layer.append(x.el); }
      now.set(s, x);
    }
    for (const [, x] of spare) x.el.remove();
    this.pieces = now;
    if (turned) this.layer.classList.add('still');
    for (const [s, x] of now) this.place(x.el, s);
    if (turned) requestAnimationFrame(() => requestAnimationFrame(() => this.layer.classList.remove('still')));
    this.paint();
  }
  place(el, s) { const [x, y] = this.xy(s); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; }
  paint() {
    const { last, best, kind } = this.o, to = this.sel ? this.c.moves({ square: this.sel, verbose: true }).map(m => m.to) : [], chk = this.c.inCheck() ? this.c.turn() + 'k' : '';
    this.sq.forEach((el, i) => {
      const s = this.name(i), k = this.pieces.get(s)?.k; el.dataset.s = s;
      if (this.onMove) el.setAttribute('aria-label', s + (k ? `, ${k[0] === 'w' ? 'white' : 'black'} ${NAMES[k[1]]}` : ''));
      el.className = `sq${(i + (i >> 3)) % 2 ? ' d' : ''}${last && (last.from === s || last.to === s) ? ' last' : ''}${this.sel === s ? ' sel' : ''}${to.includes(s) ? (k ? ' cap' : ' dot') : ''}${k && k === chk ? ' chk' : ''}`;
      el.innerHTML = (i % 8 ? '' : `<i class="r">${s[1]}</i>`) + (i > 55 ? `<i class="f">${s[0]}</i>` : '');
    });
    this.svg.innerHTML = (best ? this.arrow(best, COLOURS.best) : '') + this.notes.map(n => n.length === 2 ? this.ring(n) : this.arrow(n, COLOURS.mine)).join('');
    this.bdg.hidden = !(kind && last);
    if (kind && last) { const [x, y] = this.xy(last.to); this.bdg.textContent = KIND[kind][2]; this.bdg.style.cssText = `background:${KIND[kind][3]};color:${KIND[kind][5]};left:${Math.min(97.6, (x + 1) * 12.5 - 1.2)}%;top:${Math.max(2.4, y * 12.5 + 1.2)}%`; }
  }
  ring(s) { const [x, y] = this.xy(s); return `<circle cx="${x + .5}" cy="${y + .5}" r=".44" fill="none" stroke="${COLOURS.mine}" stroke-width=".08"/>`; }
  arrow(u, col) {
    const [a, b] = this.xy(u.slice(0, 2)), [c, d] = this.xy(u.slice(2, 4)), L = Math.hypot(c - a, d - b), dx = (c - a) / L, dy = (d - b) / L;
    const x = c + .5 - dx * .08, y = d + .5 - dy * .08, X = x - dx * .4, Y = y - dy * .4;
    return `<g opacity=".85" fill="${col}"><line x1="${a + .5 + dx * .3}" y1="${b + .5 + dy * .3}" x2="${X}" y2="${Y}" stroke="${col}" stroke-width=".16"/><path d="M${x} ${y}L${X - dy * .24} ${Y + dx * .24}L${X + dy * .24} ${Y - dx * .24}Z"/></g>`;
  }
  own(s) { const p = this.c.get(s); return !this.o.locked && p && p.color === this.c.turn(); }
  at(e) { return document.elementsFromPoint(e.clientX, e.clientY).find(x => x.dataset?.s && this.el.contains(x))?.dataset.s; }
  listen() {
    const el = this.el; let from = null, drag = null, note = null, again = false;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      const s = this.at(e); if (!s || !this.promo.hidden) return;
      if (e.button === 2) { note = s; return; }
      if (this.notes.length) { this.notes = []; this.paint(); }
      if (this.own(s)) {
        again = this.sel === s; this.sel = s; from = s; this.paint();
        drag = { x: this.pieces.get(s)?.el, sx: e.clientX, sy: e.clientY, on: false };
      } else if (this.sel) this.attempt(this.sel, s);
    });
    const move = e => {
      if (!drag?.x) return;
      if (!drag.on && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
      drag.on = true; const r = el.getBoundingClientRect(), z = r.width / 8;
      drag.x.classList.add('drag'); drag.x.style.transform = `translate(${e.clientX - r.left - z / 2}px,${e.clientY - r.top - z / 2}px)`;
    };
    const up = e => {
      if (note) { const s = this.at(e); if (s) { const n = s === note ? s : note + s; this.notes = this.notes.includes(n) ? this.notes.filter(x => x !== n) : [...this.notes, n]; this.paint(); } note = null; return; }
      if (!drag) return;
      const d = drag, f = from; drag = null; from = null;
      d.x?.classList.remove('drag');
      if (d.on) { const s = this.at(e); if (d.x) this.place(d.x, f); if (s && s !== f) this.attempt(f, s); }
      else if (again) { this.sel = null; this.paint(); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
    addEventListener('pointercancel', () => { if (drag?.x) { drag.x.classList.remove('drag'); this.place(drag.x, from); } drag = null; note = null; });
    el.addEventListener('click', e => { // keyboard only: a mouse click has a detail count
      if (e.detail) return; const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return;
      if (this.sel === s) this.sel = null; else if (this.own(s)) this.sel = s; else if (this.sel) return this.attempt(this.sel, s);
      this.paint();
    });
  }
  attempt(a, b) {
    const ms = this.c.moves({ square: a, verbose: true }).filter(m => m.to === b);
    this.sel = null;
    if (!ms.length) return this.paint();
    if (ms.length === 1) return this.onMove(ms[0]);
    this.promo.hidden = false;
    this.promo.innerHTML = ms.map((m, i) => `<button type="button" data-i="${i}" aria-label="${NAMES[m.promotion]}" style="background-image:url(pieces/${m.color}${m.promotion}.svg)"></button>`).join('');
    this.promo.onclick = e => { this.promo.hidden = true; const i = e.target.dataset.i; if (i != null) this.onMove(ms[i]); else this.paint(); };
  }
}
