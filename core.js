import { Chess } from './chess.js';

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('cg.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const SAMPLE = `[Event "Sample: the Opera Game"]
[Site "Paris"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

/* ---------- engine ---------- */
const wasm = new URL('engine/stockfish.wasm', import.meta.url).href;
const script = new URL('engine/stockfish.js', import.meta.url).href + '#' + encodeURIComponent(wasm);
export const onEngineFail = { call: () => {} };
const engineFail = m => onEngineFail.call('Stockfish could not start: ' + m);

export class Engine {
  constructor(onFail) {
    this.w = new Worker(script);
    this.w.onmessage = e => this.line(String(e.data));
    this.w.onerror = e => onFail?.(e.message || 'the engine file did not load');
    this.w.postMessage('uci');
  }
  // One search at a time. A newer request stops the running one.
  search(pos, go, multi = 1, onInfo) {
    return new Promise(done => {
      this.next?.done(null);
      this.next = { pos, go, multi, onInfo, done, lines: [] };
      if (this.cur) this.w.postMessage('stop'); else this.run();
    });
  }
  run() {
    const j = this.cur = this.next; this.next = null;
    if (!j) return;
    for (const c of ['setoption name MultiPV value ' + j.multi, 'position ' + j.pos, 'go ' + j.go]) this.w.postMessage(c);
  }
  stop() { this.next?.done(null); this.next = null; if (this.cur) this.w.postMessage('stop'); }
  line(s) {
    const j = this.cur; if (!j) return;
    if (s.startsWith('info') && s.includes(' pv ') && !/bound/.test(s)) {
      const n = k => +(s.match(new RegExp(` ${k} (-?\\d+)`)) || [])[1];
      const mate = / score mate /.test(s);
      j.lines[(n('multipv') || 1) - 1] = { d: n('depth'), [mate ? 'm' : 'c']: n(mate ? 'mate' : 'cp'), p: s.split(' pv ')[1].trim().split(' ') };
      if (!this.next) j.onInfo?.(j.lines);
    } else if (s.startsWith('bestmove')) {
      const superseded = !!this.next;
      j.done(superseded ? null : j.lines); this.run();
    }
  }
}

// Review jobs share a few engines. Jobs for the game on screen go ahead of a report's jobs.
const Q = [], W = [];
// Stops any search whose result nobody is waiting for
export function trim() { for (const w of W) if (w.busy && !w.j.alive()) w.e.stop(); }
export function job(pos, go, alive, urgent) {
  return new Promise(done => {
    const j = { pos, go, alive, urgent, done }, at = Q.findIndex(x => !x.urgent);
    if (urgent && at >= 0) Q.splice(at, 0, j); else Q.push(j);
    pump();
  });
}
function pump() {
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  while (W.length < n) W.push({ e: new Engine(engineFail), busy: false });
  for (const w of W) {
    if (w.busy) continue;
    let j; while ((j = Q.shift()) && !j.alive()) j.done(null);
    if (!j) return;
    w.busy = true; w.j = j;
    w.e.search(j.pos, j.go, 2).then(r => { w.busy = false; j.done(r || []); pump(); });
  }
}

/* ---------- openings ---------- */
const book = {};
export const openingsReady = (async () => {
  try {
    const at = new URL('openings.txt', import.meta.url), t = at.protocol === 'file:' ? await (await import('node:fs/promises')).readFile(at, 'utf8') : await (await fetch(at)).text(); // the connector runs this file in Node
    for (const l of t.split('\n')) { const [name, sans] = l.split('\t'); let n = book; for (const m of sans.split(' ')) n = n[m] ||= {}; n.$ = name; }
  } catch { /* the review still works without book moves */ }
})();
// The opening's name from a list of moves such as ['e4', 'c6']
export function nameOpening(sans) { let n = book, name = ''; for (const m of sans) { n = n[m]; if (!n) break; if (n.$) name = n.$; } return name; }
function findBook(g) {
  let n = book, i = 0; g.opening = '';
  while (i < g.moves.length && g.fens[0] === START && (n = n[g.moves[i].san])) { i++; if (n.$) g.opening = n.$; }
  g.book = i;
}

/* ---------- maths (Lichess's published formulas) ---------- */
// An evaluation is from White's side: {c} centipawns, {m} mate in, or {t} finished (1, 0, -1).
export const win = e => e.t != null ? (e.t + 1) * 50 : e.m != null ? (e.m > 0 ? 100 : 0)
  : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, e.c)))) - 1);
export const show = e => !e ? '' : e.t != null ? (e.t ? '#' : '0.0') : e.m != null ? (e.m > 0 ? '#' : '-#') + Math.abs(e.m)
  : (e.c > 0 ? '+' : '') + (e.c / 100).toFixed(1);
export const moveAcc = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669 + 1));
export const white = (l, turn) => turn === 'w' ? l : { ...l, c: l.c == null ? undefined : -l.c, m: l.m == null ? undefined : -l.m };
// kind: [name, plural, badge, colour, PGN mark]
export const KIND = { // name, plural, sign, colour, sign in a PGN, sign colour. Everyday moves share quiet colours so the rest stand out.
  br: ['Brilliant', 'Brilliant', '!!', '#12a897', '!!', '#fff'], gr: ['Great move', 'Great', '!', '#3f86d1', '!', '#fff'],
  best: ['Best move', 'Best', '★', '#4f9a5d', '', '#fff'], ex: ['Excellent', 'Excellent', '✓', '#4f9a5d', '', '#fff'],
  good: ['Good move', 'Good', '·', '#4f9a5d', '', '#fff'], book: ['Book move', 'Book', 'B', '#857b6f', '', '#fff'],
  i: ['Inaccuracy', 'Inaccuracies', '?!', '#f3c13a', '?!', '#2b2000'], m: ['Mistake', 'Mistakes', '?', '#f28c33', '?', '#2e1500'],
  x: ['Miss', 'Misses', '×', '#ee6b86', '?', '#33000c'], b: ['Blunder', 'Blunders', '??', '#dd2f28', '??', '#fff'],
};
export const ERR = ['i', 'm', 'x', 'b'];
export const chip = (k, quiet) => quiet && 'best ex good book'.includes(k) && k !== 'b' ? `<em class="chip q" style="color:var(--k-${k})">${KIND[k][2]}</em>` : `<em class="chip" style="background:${KIND[k][3]};color:${KIND[k][5]}">${KIND[k][2]}</em>`;
export const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
// What `by` wins by capturing on a square, if both sides keep recapturing with their cheapest piece.
export function gain(c, sq, by) {
  if (!c.get(sq)) return 0;
  const vals = col => c.attackers(sq, col).map(s => V[c.get(s).type]).sort((a, b) => a - b);
  const f = (v, a, d) => a.length ? Math.max(0, v - f(a[0], d, a.slice(1))) : 0;
  return f(V[c.get(sq).type], vals(by), vals(by === 'w' ? 'b' : 'w'));
}
// Facts about a move that need no engine: does it offer material, and is it an obvious capture?
function facts(g, i) {
  g.f ||= [];
  if (g.f[i]) return g.f[i];
  const m = g.moves[i - 1], me = m.color, opp = me === 'w' ? 'b' : 'w', a = new Chess(m.before), b = new Chess(m.after);
  const took = m.captured ? V[m.captured] : 0, only = a.moves().length === 1, legal = b.inCheck() ? b.moves({ verbose: true }).map(x => x.to) : null;
  let sac = 0;
  for (const row of b.board()) for (const p of row) {
    if (!p || p.color !== me || p.type === 'p' || p.type === 'k' || (legal && !legal.includes(p.square))) continue;
    const now = gain(b, p.square, opp); if (now < 1) continue;
    const was = gain(a, p.square === m.to ? m.from : p.square, opp);
    if (was < now) sac = Math.max(sac, now - took);
  }
  const prev = g.moves[i - 2];
  const easy = !!m.captured && ((prev?.captured && prev.to === m.to) || gain(a, m.to, me) >= 2);
  return g.f[i] = { sac: m.promotion ? 0 : sac, only, easy };
}
export function judge(g, i) { // move i (1-based) led from position i-1 to position i
  if (g.js?.[i]) return g.js[i];
  const a = g.ev[i - 1], b = g.ev[i]; if (!a || !b) return null;
  const mv = g.moves[i - 1], s = mv.color === 'w' ? 1 : -1, w = e => s > 0 ? win(e) : 100 - win(e);
  const best = a.p?.[0] === mv.lan || b.t === s;
  const loss = best ? 0 : Math.max(0, w(a) - w(b));
  let kind = best ? 'best' : loss < 2 ? 'ex' : loss < 5 ? 'good' : loss < 10 ? 'i' : loss < 15 ? 'm' : 'b';
  if (i <= g.book && loss < 10) kind = 'book';
  else if (loss < 2 && b.t == null) {
    const f = facts(g, i), other = a.s ? w(a.s) : 100; // other: the best alternative to the engine's choice
    if (!f.only && f.sac >= 1 && w(b) >= 50 && other < 97) kind = 'br';
    else if (best && !f.only && !f.easy && w(a) - other >= 10) kind = 'gr';
  } else if (loss >= 10 && i > 1 && g.ev[i - 2] && w(b) >= 40 && w(a) - w(g.ev[i - 2]) >= 10) kind = 'x'; // let the opponent's error go
  const j = { loss, kind };
  if (g.done) (g.js ||= [])[i] = j;
  return j;
}
export function accuracy(g, color) {
  const w = g.ev.map(win), n = g.moves.length; if (!n) return null;
  const size = Math.max(2, Math.min(8, Math.floor(n / 10)));
  let sw = 0, swa = 0, inv = 0, k = 0;
  for (let i = 1; i <= n; i++) {
    if (g.moves[i - 1].color !== color) continue;
    const from = Math.max(0, i - size + 1), win_ = w.slice(from, from + size);
    const mean = win_.reduce((x, y) => x + y, 0) / win_.length;
    const wt = Math.max(.5, Math.min(12, Math.sqrt(win_.reduce((x, y) => x + (y - mean) * (y - mean), 0) / win_.length)));
    const a = moveAcc(judge(g, i).loss);
    sw += wt; swa += wt * a; inv += 1 / Math.max(1, a); k++;
  }
  return k ? (swa / sw + k / inv) / 2 : null;
}

/* ---------- games ---------- */
export function split(text) {
  return text.replace(/\r/g, '').replace(/^\uFEFF/, '').split(/\n(?=\[Event\s)/).map(s => s.trim()).filter(Boolean);
}
export const headersOf = p => Object.fromEntries([...p.matchAll(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/gm)].map(m => [m[1], m[2]]));
export function parse(pgn) {
  const c = new Chess();
  const h = headersOf(pgn);
  if (/960|crazyhouse|bughouse|atomic|antichess|horde|racing|three-check|king of the hill/i.test(h.Variant || '')) throw new Error('Variants such as Chess960 are not supported.');
  c.loadPgn(pgn);
  const moves = c.history({ verbose: true });
  if (!moves.length) throw new Error('No moves found in that game.');
  const fens = [moves[0].before, ...moves.map(m => m.after)];
  const g = { pgn, h, moves, fens, ev: Array(fens.length).fill(null), id: fens.length + ':' + hash(moves.map(m => m.lan).join() + h.White + h.Black + h.Date + (h.UTCTime || h.StartTime || '')) };
  findBook(g);
  readClocks(g, c);
  return g;
}
// Seconds left after each move, and seconds spent on it, where the site recorded clocks
function readClocks(g, c) {
  const by = new Map(c.getComments().map(x => [x.fen, x.comment])), [base, inc] = (g.h.TimeControl || '').split('+').map(Number);
  g.clk = []; g.spent = []; g.base = base || 0;
  if (!base || (g.h.TimeControl || '').includes('/')) return;
  g.moves.forEach((m, k) => {
    const t = (by.get(m.after) || '').match(/%clk (\d+):(\d+):([\d.]+)/); if (!t) return;
    g.clk[k + 1] = +t[1] * 3600 + +t[2] * 60 + +t[3];
    const before = k > 1 ? g.clk[k - 1] : base;
    if (before != null) g.spent[k + 1] = Math.max(0, before - g.clk[k + 1] + (inc || 0));
  });
}
function hash(s) { let x = 5381; for (const c of s) x = (x * 33 ^ c.charCodeAt(0)) >>> 0; return x.toString(36); }
export function terminal(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { t: c.turn() === 'w' ? -1 : 1 };
  return c.isStalemate() || c.isInsufficientMaterial() ? { t: 0 } : null;
}

export const done = g => g.done ||= g.ev.every(Boolean);
export const posCmd = (g, i, extra = []) => {
  const mv = [...g.moves.slice(0, i), ...extra].map(m => m.lan).join(' ');
  return (g.fens[0] === START ? 'startpos' : 'fen ' + g.fens[0]) + (mv ? ' moves ' + mv : '');
};
export function restore(g, depth) {
  const saved = store.get('games', []).find(x => x.id === g.id);
  if (saved?.v === 2 && saved.ev.length === g.fens.length && saved.depth >= depth) {
    g.ev = saved.ev; g.depth = saved.depth;
    if (g.pgn.includes('%clk') && !saved.pgn.includes('%clk')) save(g); // an older copy was kept without clock times
  }
  return done(g);
}
export function save(g) {
  if (g.h.Event?.startsWith('Sample:')) return;
  const list = [{ v: 2, id: g.id, pgn: g.pgn, depth: g.depth, ev: g.ev, w: accuracy(g, 'w'), b: accuracy(g, 'b') }, ...store.get('games', []).filter(x => x.id !== g.id)].slice(0, 200);
  while (list.length && !store.set('games', list)) list.splice(-Math.ceil(list.length / 10)); // storage full: drop the oldest
}
// Fills g.ev. Resolves true when every position has been checked, false if it was cancelled.
export async function analyse(g, depth, alive, urgent, step) {
  g.depth = depth; g.js = null; g.done = false; g.ev = g.fens.map(terminal);
  const todo = g.fens.map((_, i) => i).filter(i => !g.ev[i]); let got = 0;
  step(0, todo.length);
  await Promise.all(todo.map(async i => {
    const r = await job(posCmd(g, i), `depth ${depth} movetime ${depth > 14 ? 12000 : 4000}`, alive, urgent);
    if (!r || !alive()) return;
    const turn = g.fens[i].split(' ')[1], short = l => { const x = white(l, turn); return x.m != null ? { m: x.m } : { c: x.c }; };
    g.ev[i] = r[0] ? { ...short(r[0]), p: r[0].p.slice(0, 8), ...(r[1] ? { s: short(r[1]) } : {}) } : { c: 0, p: [] };
    step(++got, todo.length);
  }));
  return alive() && done(g);
}
export function sanLine(fen, ucis) {
  const c = new Chess(fen), out = [];
  for (const u of ucis || []) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); } catch { break; } }
  return out;
}
export const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

// Why was it a mistake? Read from the engine's own replies.
export const WHY = { hung: 'Left a piece hanging', free: 'Missed a free piece', mate: 'Allowed a forced mate', nomate: 'Missed a forced mate', tac: 'Allowed a tactic', mtac: 'Missed a tactic', king: 'Let the king be attacked', pawn: 'Dropped or missed a pawn', deep: 'Positional slip' };
export function why(g, i) {
  g.w ||= []; if (g.w[i]) return g.w[i];
  const a = g.ev[i - 1], b = g.ev[i], m = g.moves[i - 1], s = m.color === 'w' ? 1 : -1, opp = s > 0 ? 'b' : 'w';
  const set = (k, t) => g.w[i] = { k, t };
  if (a.m * s > 0 && !(b.m * s > 0)) return set('nomate', `There was a forced mate in ${Math.abs(a.m)}.`);
  if (b.t === -s || (b.m * s < 0 && !(a.m * s < 0))) return set('mate', `This allows mate in ${Math.abs(b.m)}.`);
  const reply = sanLine(m.after, b.p?.slice(0, 1))[0], best = sanLine(m.before, a.p?.slice(0, 1))[0];
  if (reply?.captured && reply.captured !== 'p' && gain(new Chess(m.after), reply.to, opp) >= 2) return set('hung', `It leaves the ${NAMES[reply.captured]} on ${reply.to} to be taken.`);
  if (best?.captured && best.captured !== 'p' && gain(new Chess(m.before), best.to, m.color) >= 2) return set('free', `The ${NAMES[best.captured]} on ${best.to} was there for the taking.`);
  // Follow the engine's line: does it win material for good?
  const swing = (ms, c) => { let v = 0; const t = ms.map(x => v += (x.captured ? V[x.captured] : 0) * (x.color === c ? 1 : -1) + (x.promotion ? 8 * (x.color === c ? 1 : -1) : 0)); return t.length > 2 ? Math.min(...t.slice(-2)) : 0; };
  const against = sanLine(m.after, b.p), mine = sanLine(m.before, a.p), took = m.captured ? V[m.captured] : 0;
  if (reply && swing(against, opp) - took >= 2) return set('tac', `It runs into ${reply.san}, which wins material.`);
  if (best && swing(mine, m.color) >= 2) return set('mtac', `${best.san} would have won material.`);
  if (against.filter(x => x.color === opp && /[+#]/.test(x.san)).length > 1) return set('king', `It opens your king to an attack, starting with ${reply.san}.`);
  if (reply && swing(against, opp) - took >= 1) return set('pawn', `It drops a pawn after ${reply.san}.`);
  if (best && swing(mine, m.color) - took >= 1) return set('pawn', `${best.san} would have won a pawn.`);
  return set('deep', best ? `No material was lost, but ${best.san} was the stronger plan.` : 'The position slipped.');
}
