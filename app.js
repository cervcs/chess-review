import { Chess } from './chess.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('cg.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cg.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SAMPLE = `[Event "Sample: the Opera Game"]
[Site "Paris"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

/* ---------- engine ---------- */
// The single-file build puts everything in CG_ASSETS; otherwise the files sit beside the page.
const A = globalThis.CG_ASSETS;
const wasm = A?.wasm || new URL('engine/stockfish.wasm', import.meta.url).href;
const script = (A?.engine || new URL('engine/stockfish.js', import.meta.url).href) + '#' + encodeURIComponent(wasm);
const pic = p => `url("${A ? A.pieces[p] : 'pieces/' + p + '.svg'}")`;

class Engine {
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
function job(pos, go, alive, urgent) {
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
    w.busy = true;
    w.e.search(j.pos, j.go, 2).then(r => { w.busy = false; j.done(r || []); pump(); });
  }
}

/* ---------- openings ---------- */
const book = {};
const openingsReady = (async () => {
  try {
    const t = A?.openings || await (await fetch(new URL('openings.txt', import.meta.url))).text();
    for (const l of t.split('\n')) { const [name, sans] = l.split('\t'); let n = book; for (const m of sans.split(' ')) n = n[m] ||= {}; n.$ = name; }
  } catch { /* the review still works without book moves */ }
})();
function findBook(g) {
  let n = book, i = 0; g.opening = '';
  while (i < g.moves.length && g.fens[0] === START && (n = n[g.moves[i].san])) { i++; if (n.$) g.opening = n.$; }
  g.book = i;
}

/* ---------- maths (Lichess's published formulas) ---------- */
// An evaluation is from White's side: {c} centipawns, {m} mate in, or {t} finished (1, 0, -1).
const win = e => e.t != null ? (e.t + 1) * 50 : e.m != null ? (e.m > 0 ? 100 : 0)
  : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, e.c)))) - 1);
const show = e => !e ? '' : e.t != null ? (e.t ? '#' : '0.0') : e.m != null ? (e.m > 0 ? '#' : '-#') + Math.abs(e.m)
  : (e.c > 0 ? '+' : '') + (e.c / 100).toFixed(1);
const moveAcc = loss => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669 + 1));
const white = (l, turn) => turn === 'w' ? l : { ...l, c: l.c == null ? undefined : -l.c, m: l.m == null ? undefined : -l.m };
// kind: [name, plural, badge, colour, PGN mark]
const KIND = {
  br: ['Brilliant', 'Brilliant', '!!', '#0b8686', '!!'], gr: ['Great move', 'Great', '!', '#3f6fae', '!'],
  best: ['Best move', 'Best', '★', '#1b58c9', ''], ex: ['Excellent', 'Excellent', '✓', '#5a67a8', ''],
  good: ['Good move', 'Good', '·', '#7d7480', ''], book: ['Book move', 'Book', 'B', '#8a6548', ''],
  i: ['Inaccuracy', 'Inaccuracies', '?!', '#9c6f00', '?!'], m: ['Mistake', 'Mistakes', '?', '#c4560a', '?'],
  x: ['Miss', 'Misses', '×', '#b0357e', '?'], b: ['Blunder', 'Blunders', '??', '#c4122b', '??'],
};
const ERR = ['i', 'm', 'x', 'b'];
const chip = k => `<em class="chip" style="background:${KIND[k][3]}">${KIND[k][2]}</em>`;
const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
// What `by` wins by capturing on a square, if both sides keep recapturing with their cheapest piece.
function gain(c, sq, by) {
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
function judge(g, i) { // move i (1-based) led from position i-1 to position i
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
function accuracy(g, color) {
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
function split(text) {
  return text.replace(/\r/g, '').replace(/^\uFEFF/, '').split(/\n(?=\[Event\s)/).map(s => s.trim()).filter(Boolean);
}
const headersOf = p => Object.fromEntries([...p.matchAll(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]/gm)].map(m => [m[1], m[2]]));
function parse(pgn) {
  const c = new Chess();
  const h = headersOf(pgn);
  if (/960|crazyhouse|bughouse|atomic|antichess|horde|racing|three-check|king of the hill/i.test(h.Variant || '')) throw new Error('Variants such as Chess960 are not supported.');
  c.loadPgn(pgn);
  const moves = c.history({ verbose: true });
  if (!moves.length) throw new Error('No moves found in that game.');
  const fens = [moves[0].before, ...moves.map(m => m.after)];
  const g = { pgn, h, moves, fens, ev: Array(fens.length).fill(null), id: fens.length + ':' + hash(moves.map(m => m.lan).join() + h.White + h.Black + h.Date + (h.UTCTime || h.StartTime || '')) };
  findBook(g);
  return g;
}
function hash(s) { let x = 5381; for (const c of s) x = (x * 33 ^ c.charCodeAt(0)) >>> 0; return x.toString(36); }
function terminal(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { t: c.turn() === 'w' ? -1 : 1 };
  return c.isStalemate() || c.isInsufficientMaterial() ? { t: 0 } : null;
}

let G = null, ply = 0, line = [], flipped = false, sel = null, run = 0, prac = null, live = null, liveKey = '', liveLines = null, failed = '';
const engineFail = m => { failed = 'Stockfish could not start: ' + m; if (G) drawCoach(); if (typeof status === 'function') status(failed); };
const me = () => (store.get('user', '') || '').toLowerCase();
const fenNow = () => line.length ? line.at(-1).after : G.fens[ply];
const done = (g = G) => g.done ||= g.ev.every(Boolean);
const posCmd = (g, i, extra = []) => {
  const mv = [...g.moves.slice(0, i), ...extra].map(m => m.lan).join(' ');
  return (g.fens[0] === START ? 'startpos' : 'fen ' + g.fens[0]) + (mv ? ' moves ' + mv : '');
};

function restore(g, depth) {
  const saved = store.get('games', []).find(x => x.id === g.id);
  if (saved?.v === 2 && saved.ev.length === g.fens.length && saved.depth >= depth) { g.ev = saved.ev; g.depth = saved.depth; }
  return done(g);
}
function save(g) {
  if (g.h.Event?.startsWith('Sample:')) return;
  const list = [{ v: 2, id: g.id, pgn: g.pgn, depth: g.depth, ev: g.ev, w: accuracy(g, 'w'), b: accuracy(g, 'b') }, ...store.get('games', []).filter(x => x.id !== g.id)].slice(0, 200);
  while (list.length && !store.set('games', list)) list.splice(-Math.ceil(list.length / 10)); // storage full: drop the oldest
}
function openGame(pgn, at) { const g = parse(pgn); restore(g, +$('depth').value); showGame(g, at); }
function showGame(g, at = 0) {
  run++; live?.stop();
  G = g; line = []; sel = null; prac = null; liveKey = ''; liveLines = null;
  const u = me();
  flipped = !!u && (g.h.Black || '').toLowerCase() === u;
  ply = Math.min(at, g.moves.length);
  store.set('open', { pgn: g.pgn, ply });
  view('board'); render(true);
  if (done()) finish(false); else review(g, +$('depth').value);
}
// Fills g.ev. Resolves true when every position has been checked, false if it was cancelled.
async function analyse(g, depth, alive, urgent, step) {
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
let queued = false;
async function review(g, depth) {
  const my = run;
  const ok = await analyse(g, depth, () => my === run, true, (a, b) => {
    progress(a, b);
    if (!queued) { queued = true; setTimeout(() => { queued = false; if (my === run) render(); }, 120); }
  });
  if (ok) finish(true);
}
function progress(a, b) { $('prog').hidden = false; $('prog').firstElementChild.style.width = 100 * a / b + '%'; $('meta').textContent = `Stockfish 19 is checking position ${Math.min(a + 1, b)} of ${b}…`; }
function finish(keep) { $('prog').hidden = true; if (keep) save(G); render(true); }

/* ---------- board ---------- */
const board = $('board');
board.innerHTML = Array.from({ length: 64 }, (_, i) => `<button class="${(i + (i >> 3)) % 2 ? 'd' : ''}"></button>`).join('') +
  '<svg id="arrow" viewBox="0 0 8 8"></svg><div id="badge" hidden></div><div id="promo" hidden></div>';
const cells = [...board.querySelectorAll(':scope>button')];
const nameAt = i => { const r = i >> 3, f = i % 8; return 'abcdefgh'[flipped ? 7 - f : f] + (flipped ? r + 1 : 8 - r); };
const xy = s => { const f = s.charCodeAt(0) - 97, r = +s[1] - 1; return flipped ? [7 - f, r] : [f, 7 - r]; };
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

function drawBoard() {
  const c = new Chess(fenNow()), last = line.at(-1) || (ply ? G.moves[ply - 1] : null);
  const targets = sel ? c.moves({ square: sel, verbose: true }).map(m => m.to) : [];
  cells.forEach((el, i) => {
    const s = nameAt(i), p = c.get(s);
    el.dataset.s = s;
    el.style.backgroundImage = p ? pic(p.color + p.type) : '';
    el.setAttribute('aria-label', s + (p ? `, ${p.color === 'w' ? 'white' : 'black'} ${NAMES[p.type]}` : ''));
    el.classList.toggle('last', !!last && (last.from === s || last.to === s));
    el.classList.toggle('sel', sel === s);
    el.classList.toggle('dot', targets.includes(s));
    el.classList.toggle('cap', !!p);
    el.innerHTML = (i % 8 ? '' : `<i class="r">${s[1]}</i>`) + (i > 55 ? `<i class="f">${s[0]}</i>` : '');
  });
  // arrow: what should have been played instead of the shown move, or the engine's choice here
  let u = null;
  if (!prac || prac.solved) {
    if (prac) u = G.ev[ply].p[0]; // solved: show the answer
    else if (line.length) u = liveLines?.[0]?.p[0];
    else if (ply && judge(G, ply) && judge(G, ply).loss > 0) u = G.ev[ply - 1].p[0];
  }
  $('arrow').innerHTML = u ? arrow(u) : '';
  const j = !line.length && !prac && ply ? judge(G, ply) : null, k = j && KIND[j.kind], b = $('badge');
  b.hidden = !k;
  if (!b.hidden) { const [x, y] = xy(last.to); b.textContent = k[2]; b.style.cssText = `background:${k[3]};right:${Math.max(1.8, (7 - x) * 12.5 + 1)}%;top:${Math.max(2, y * 12.5 + 1)}%`; }
}
function arrow(u) {
  const [a, b] = xy(u.slice(0, 2)), [c, d] = xy(u.slice(2, 4)), L = Math.hypot(c - a, d - b), dx = (c - a) / L, dy = (d - b) / L;
  const x = c + .5 - dx * .1, y = d + .5 - dy * .1, X = x - dx * .42, Y = y - dy * .42;
  return `<g opacity=".82" fill="#1b58c9"><line x1="${a + .5 + dx * .25}" y1="${b + .5 + dy * .25}" x2="${X}" y2="${Y}" stroke="#1b58c9" stroke-width=".17"/><path d="M${x} ${y}L${X - dy * .25} ${Y + dx * .25}L${X + dy * .25} ${Y - dx * .25}Z"/></g>`;
}
let down = null;
board.addEventListener('pointerdown', e => { const s = e.target.closest('[data-s]')?.dataset.s; down = s; if (s && s !== sel && own(s)) { sel = s; down = null; dragFrom = s; drawBoard(); } });
let dragFrom = null;
board.addEventListener('pointerup', e => {
  const s = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-s]')?.dataset.s;
  if (dragFrom && s && s !== dragFrom) tryMove(dragFrom, s);
  else if (!dragFrom && down && s === down) tap(s);
  else if (down && s && down === sel) tryMove(down, s);
  dragFrom = down = null;
});
board.addEventListener('pointercancel', () => { dragFrom = down = null; });
board.addEventListener('click', e => { if (e.detail === 0) { const s = e.target.closest('[data-s]')?.dataset.s; if (s) tap(s); } }); // keyboard
const own = s => { const c = new Chess(fenNow()), p = c.get(s); return !!p && p.color === c.turn(); };
function tap(s) {
  if (sel === s) { sel = null; drawBoard(); }
  else if (own(s)) { sel = s; drawBoard(); }
  else if (sel) tryMove(sel, s);
}
function tryMove(from, to) {
  if (prac?.solved || prac?.busy) { sel = null; return drawBoard(); }
  const c = new Chess(fenNow()), ms = c.moves({ square: from, verbose: true }).filter(m => m.to === to);
  sel = null;
  if (!ms.length) return drawBoard();
  if (ms.length === 1) return play(ms[0]);
  const p = $('promo'); p.hidden = false;
  p.innerHTML = ms.map((m, i) => `<button data-i="${i}" aria-label="${NAMES[m.promotion]}" style='background-image:${pic(m.color + m.promotion)}'></button>`).join('');
  p.onclick = e => { p.hidden = true; const i = e.target.dataset.i; if (i != null) play(ms[i]); else drawBoard(); };
}
function play(m) {
  if (prac) return attempt(m);
  if (!line.length && G.moves[ply]?.lan === m.lan) return go(ply + 1);
  line.push(m); render();
}
function go(p) { if (!G) return; prac = null; line = []; sel = null; ply = Math.max(0, Math.min(G.moves.length, p)); store.set('open', { pgn: G.pgn, ply }); render(true); }
function back() { if (line.length) { line.pop(); sel = null; render(); } else go(ply - 1); }

/* ---------- panels ---------- */
function sanLine(fen, ucis) {
  const c = new Chess(fen), out = [];
  for (const u of ucis) { try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })); } catch { break; } }
  return out;
}
const pvs = {}; // rendered lines, so that a click can play one
function pvHtml(key, at, prefix, fen, ucis, head = '') {
  const ms = sanLine(fen, ucis); pvs[key] = { at, prefix, ms };
  return `<div class="pv">${head}${ms.map((m, i) => { const [, t, , , , n] = m.before.split(' '); return `<button data-pv="${key}" data-n="${i + 1}">${t === 'w' ? n + '. ' : i ? '' : n + '… '}${esc(m.san)}</button>`; }).join('')}</div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pv]'); if (!b) return;
  const v = pvs[b.dataset.pv]; prac = null; ply = v.at; line = [...v.prefix, ...v.ms.slice(0, +b.dataset.n)]; sel = null; render();
});
const label = i => { const m = G.moves[i - 1], n = m.before.split(' ')[5]; return `${n}${m.color === 'w' ? '.' : '…'} ${m.san}`; };

function drawCoach() {
  const el = $('coach');
  if (failed) { el.innerHTML = `<h2>Engine problem</h2><p>${esc(failed)}. Reload the page, or try an up-to-date Chrome, Edge, Firefox or Safari.</p>`; return; }
  if (prac) return drawPractice(el);
  if (line.length) {
    el.innerHTML = `<h2>Your own line</h2><p>${line.map(m => esc(m.san)).join(' ')}</p><div class="row"><button id="ret">Back to the game</button></div>`;
    $('ret').onclick = () => go(ply); return;
  }
  if (!ply) {
    const o = G.opening || G.h.Opening || (G.h.ECOUrl || '').split('/').pop().replace(/-/g, ' ');
    el.innerHTML = `<h2>${esc(o || 'Starting position')}</h2><p>Step through the moves, or jump to a dot on the graph to see where the game turned.</p>`; return;
  }
  const j = judge(G, ply), m = G.moves[ply - 1];
  if (!j) { el.innerHTML = `<h2>${esc(label(ply))}</h2><p>Waiting for Stockfish to reach this move…</p>`; return; }
  const a = G.ev[ply - 1], b = G.ev[ply], k = KIND[j.kind], s = m.color === 'w' ? 1 : -1, who = s > 0 ? 'White' : 'Black';
  const pc = e => Math.round(s > 0 ? win(e) : 100 - win(e)) + '%';
  let t = `<h2>${chip(j.kind)} ${esc(label(ply))}: ${k[0].toLowerCase()}</h2>`;
  const top = a.p?.[0] === m.lan;
  if (b.t) t += '<p>Checkmate.</p>';
  else if (j.kind === 'book') t += `<p>Known opening theory${G.opening ? ': ' + esc(G.opening) : ''}.</p>`;
  else if (j.kind === 'br') t += `<p>Offers material and it works. ${top ? "It's also Stockfish's first choice." : ''} Evaluation ${show(b)}.</p>`;
  else if (j.kind === 'gr') t += `<p>The only move that keeps ${who}'s position this good. The next best was ${show(a.s)}, this is ${show(b)}.</p>`;
  else if (j.kind === 'best') t += `<p>Exactly what Stockfish would play. Evaluation ${show(b)}.</p>`;
  else if (j.kind === 'x') t += `<p>The opponent had just slipped, and this let the chance go: ${pc(a)} winning chances became ${pc(b)} (${show(a)} to ${show(b)}).</p>`;
  else t += j.loss >= 5 ? `<p>${who}'s winning chances dropped from ${pc(a)} to ${pc(b)} (${show(a)} to ${show(b)}).</p>` : `<p>Evaluation ${show(a)} to ${show(b)}, so little was lost.</p>`;
  if (j.loss > 0 && !b.t && j.kind !== 'book') t += pvHtml('best', ply - 1, [], G.fens[ply - 1], a.p, '<b>Better</b>');
  if (j.loss >= 5 && b.p) t += pvHtml('pun', ply, [], G.fens[ply], b.p, '<b>Now</b>');
  el.innerHTML = t;
}
function drawAcc() {
  const el = $('acc');
  if (!done()) { el.innerHTML = ''; $('prac').disabled = true; return; }
  const cnt = { w: {}, b: {} };
  G.moves.forEach((m, i) => { const k = judge(G, i + 1).kind; (cnt[m.color][k] ||= []).push(i + 1); });
  const row = k => `<span class="l">${chip(k)} ${KIND[k][1]}</span>` + ['w', 'b'].map(c => { const l = cnt[c][k] || []; return l.length ? `<button data-j="${l}" aria-label="${l.length} ${KIND[k][1]}, show next">${l.length}</button>` : '<span class="z">0</span>'; }).join('');
  const f = c => { const a = accuracy(G, c); return a == null ? '–' : a.toFixed(1); };
  el.innerHTML = `<span class="l"></span><span class="n">${esc(G.h.White || 'White')}</span><span class="n">${esc(G.h.Black || 'Black')}</span>
   <span class="l">Accuracy, %</span><span class="big">${f('w')}</span><span class="big">${f('b')}</span>` + Object.keys(KIND).map(row).join('');
  const l = errors(); $('prac').disabled = !l.length;
  $('prac').textContent = l.length ? `Practise ${flipped ? "Black's" : "White's"} ${l.length} mistake${l.length > 1 ? 's' : ''}` : `No mistakes for ${flipped ? 'Black' : 'White'}`;
}
$('acc').onclick = e => { const l = e.target.dataset.j?.split(',').map(Number); if (l) go(l.find(i => i > ply) ?? l[0]); };

function drawMoves(scroll) {
  const el = $('moves'); let h = '';
  G.moves.forEach((m, i) => {
    const n = m.before.split(' ')[5];
    if (m.color === 'w') h += `<span>${n}.</span>`; else if (!i) h += `<span>${n}.</span><i></i>`;
    const j = judge(G, i + 1), k = j && KIND[j.kind];
    h += `<button data-p="${i + 1}" class="${i + 1 === ply ? 'on' : ''}">${esc(m.san)}${k ? ' ' + chip(j.kind) : ''}</button>`;
  });
  const y = el.scrollTop; el.innerHTML = h; el.scrollTop = y;
  const on = el.querySelector('.on');
  if (scroll) el.scrollTop = on ? on.offsetTop - el.offsetTop - el.clientHeight / 2 : 0;
}
$('moves').onclick = e => { const p = e.target.closest('[data-p]')?.dataset.p; if (p) go(+p); };
function drawGraph() {
  const el = $('graph'), W = el.clientWidth || 400, H = 110, n = G.moves.length, X = i => 4 + i / n * (W - 8), Y = e => H - win(e) / 100 * H;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pts = G.ev.map((e, i) => e && [X(i), Y(e)]).filter(Boolean);
  let h = pts.length > 1 ? `<path fill="#fff" d="M${pts[0][0]} ${H}${pts.map(p => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}L${pts.at(-1)[0]} ${H}Z"/>` : '';
  h += `<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#9a8286" stroke-dasharray="3 4"/><line x1="${X(ply)}" x2="${X(ply)}" y1="0" y2="${H}" stroke="#e0566a" stroke-width="2.5"/>`;
  G.moves.forEach((_, i) => { const j = judge(G, i + 1); if (j && (ERR.includes(j.kind) || j.kind === 'br' || j.kind === 'gr')) h += `<circle cx="${X(i + 1)}" cy="${Math.max(6, Math.min(H - 6, Y(G.ev[i + 1])))}" r="5" fill="${KIND[j.kind][3]}" stroke="#fff" stroke-width="1.5"/>`; });
  el.innerHTML = h;
}
$('graph').onclick = e => { const r = $('graph').getBoundingClientRect(); go(Math.round((e.clientX - r.left - 4) / (r.width - 8) * G.moves.length)); };

function drawBar() {
  let e = line.length ? terminal(fenNow()) || (liveLines?.[0] && white(liveLines[0], fenNow().split(' ')[1])) : G.ev[ply];
  if (!e) return;
  $('bar').classList.toggle('flip', flipped); $('fill').style.height = win(e) + '%';
  $('bar').setAttribute('aria-label', 'Evaluation ' + show(e)); $('bar').title = show(e);
}
function drawPlayers() {
  const s = c => { const n = c === 'w' ? G.h.White : G.h.Black, e = c === 'w' ? G.h.WhiteElo : G.h.BlackElo; return [n || (c === 'w' ? 'White' : 'Black'), e && e !== '?' ? e : '']; };
  const [t, b] = flipped ? ['w', 'b'] : ['b', 'w'];
  [$('pTop').textContent, $('iTop').textContent] = s(t); [$('pBot').textContent, $('iBot').textContent] = s(b);
}
function meta() {
  if (!done()) return;
  const d = (G.h.Date || G.h.UTCDate || '').replace(/\.\?\?/g, '').replace(/\?+/g, '').replace(/\./g, '-');
  $('meta').textContent = [G.h.Event, d, G.h.Result, `checked to depth ${G.depth}`].filter(Boolean).join(', ');
}
function drawLive() {
  const box = $('lines');
  if (!done() || prac) { box.innerHTML = prac ? '<p class="hint">Hidden while you practise.</p>' : '<p class="hint">Starts once the review is finished.</p>'; return; }
  if (!$('live').checked) { live?.stop(); liveKey = ''; liveLines = null; box.innerHTML = ''; return; }
  const fen = fenNow(), pos = posCmd(G, ply, line);
  if (terminal(fen)) { live?.stop(); liveKey = ''; liveLines = null; box.innerHTML = '<p class="hint">The game is over here.</p>'; return; }
  const paint = () => {
    const turn = fen.split(' ')[1], pre = [...line], at = ply;
    box.innerHTML = liveLines ? liveLines.filter(Boolean).map((l, i) => pvHtml('l' + i, at, pre, fen, l.p.slice(0, 8), `<b>${show(white(l, turn))}</b>`)).join('') + `<p class="hint">Depth ${liveLines[0]?.d ?? ''}</p>` : '<p class="hint">Thinking…</p>';
  };
  if (pos === liveKey) return paint();
  liveKey = pos; liveLines = null; paint();
  live ||= new Engine(m => { failed = 'Stockfish could not start: ' + m; drawCoach(); });
  let t = 0;
  const upd = (l, force) => { if (liveKey !== pos || prac || (!force && Date.now() - t < 250)) return; t = Date.now(); liveLines = l.map(x => ({ ...x })); paint(); if (line.length) { drawBoard(); drawBar(); } };
  live.search(pos, 'depth 22 movetime 10000', 3, l => upd(l)).then(l => l && upd(l, true));
}
function render(scroll) {
  if (!G) return;
  if (line.length && liveKey !== posCmd(G, ply, line)) liveLines = null;
  drawPlayers(); drawBoard(); drawBar(); drawCoach(); drawMoves(scroll); drawGraph(); drawAcc(); meta(); drawLive();
  $('prev').disabled = $('first').disabled = !ply && !line.length; $('next').disabled = $('last').disabled = ply === G.moves.length || !!line.length;
}

/* ---------- practice ---------- */
const errors = () => done() ? G.moves.map((m, i) => i + 1).filter(i => G.moves[i - 1].color === (flipped ? 'b' : 'w') && ERR.includes(judge(G, i).kind)) : [];
function practise(list, k, from) {
  if (!list.length) return;
  const { g, i } = list[k];
  if (g !== G) { run++; G = g; $('prog').hidden = true; }
  live?.stop(); liveKey = ''; liveLines = null;
  flipped = g.moves[i - 1].color === 'b';
  prac = { list, k, from, msg: '', solved: false }; line = []; sel = null; ply = i - 1; view('board'); render(true);
}
function drawPractice(el) {
  const { i } = prac.list[prac.k], a = G.ev[i - 1], kn = KIND[judge(G, i).kind][0].toLowerCase(), vs = prac.from ? ` against ${esc((flipped ? G.h.White : G.h.Black) || 'your opponent')}` : '';
  el.innerHTML = `<h2>Find a better move (${prac.k + 1} of ${prac.list.length})</h2><p>In the game${vs}: <b>${esc(label(i))}</b>, ${kn === 'inaccuracy' ? 'an' : 'a'} ${kn}. ${esc(prac.msg) || 'What should have been played?'}</p>` +
    (prac.solved ? pvHtml('best', i - 1, [], G.fens[i - 1], a.p, '<b>Best</b>') : '') +
    `<div class="row">${prac.solved ? '' : '<button id="ans">Show answer</button>'}${prac.k + 1 < prac.list.length ? `<button id="nx" class="${prac.solved ? 'main' : ''}">Next</button>` : ''}<button id="quit">Finish</button></div>`;
  if ($('ans')) $('ans').onclick = () => { prac.solved = true; prac.msg = 'Here is the answer.'; render(); };
  if ($('nx')) $('nx').onclick = () => practise(prac.list, prac.k + 1, prac.from);
  $('quit').onclick = () => { const f = prac.from; go(i); if (f) view(f); };
}
async function attempt(m) {
  const p = prac, { i } = p.list[p.k], a = G.ev[i - 1], s = m.color === 'w' ? 1 : -1;
  const ok = t => { p.solved = true; p.msg = t; };
  if (m.lan === a.p[0]) ok(`Yes, ${m.san} is the best move.`);
  else if (m.lan === G.moves[i - 1].lan) p.msg = "That's the move from the game. Try another.";
  else {
    p.busy = true; p.msg = `Checking ${m.san}…`; render();
    let e = terminal(m.after);
    if (!e) {
      live ||= new Engine(x => { failed = 'Stockfish could not start: ' + x; drawCoach(); });
      const r = await live.search(posCmd(G, i - 1, [m]), 'depth 16 movetime 4000');
      if (prac !== p) return;
      e = r?.[0] && white(r[0], m.after.split(' ')[1]);
    }
    p.busy = false;
    if (!e) p.msg = 'That check was interrupted. Try again.';
    else if (s * (win(a) - win(e)) < 5) ok(`${m.san} works too (${show(e)}).`);
    else p.msg = `${m.san} isn't it (${show(e)}). Try again.`;
  }
  render();
}
$('prac').onclick = () => practise(errors().map(i => ({ g: G, i })), 0);

/* ---------- controls ---------- */
$('first').onclick = () => go(0); $('prev').onclick = back; $('next').onclick = () => go(ply + 1); $('last').onclick = () => go(G.moves.length);
$('flip').onclick = () => { flipped = !flipped; sel = null; if (prac) go(ply); else render(); };
$('live').onchange = () => drawLive();
$('depth').value = store.get('depth', 12); if (!$('depth').value) $('depth').value = 12;
$('depth').onchange = () => { store.set('depth', +$('depth').value); if (G) openGame(G.pgn, ply); };
addEventListener('keydown', e => {
  if ($('dlg').open || $('board-view').hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  const f = { ArrowLeft: back, ArrowRight: () => { if (!line.length) go(ply + 1); }, Home: () => go(0), End: () => go(G.moves.length), f: () => $('flip').click() }[e.key];
  if (f) { e.preventDefault(); f(); }
});
$('copy').onclick = async () => {
  let o = Object.entries(G.h).map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n';
  G.moves.forEach((m, i) => {
    const j = judge(G, i + 1), e = G.ev[i + 1], n = m.before.split(' ')[5];
    o += (m.color === 'w' ? n + '. ' : n + '... ') + m.san + (j ? KIND[j.kind][4] : '') + (e && e.t == null ? ` { [%eval ${e.m != null ? '#' + e.m : (e.c / 100).toFixed(2)}] }` : '') + ' ';
  });
  try { await navigator.clipboard.writeText(o + (G.h.Result || '*')); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Copy was blocked'; }
  setTimeout(() => $('copy').textContent = 'Copy annotated PGN', 1800);
};
new ResizeObserver(() => G && drawGraph()).observe($('graph'));

/* ---------- adding games ---------- */
const now = new Date(); $('month').value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
$('user').value = store.get('user', ''); $('site').value = store.get('site', 'c');
function link() {
  const u = encodeURIComponent($('user').value.trim().toLowerCase()), c = $('site').value === 'c', a = $('dl');
  $('mwrap').hidden = !c;
  const ok = u && (!c || /^\d{4}-\d\d$/.test($('month').value));
  if (ok) a.href = c ? `https://api.chess.com/pub/player/${u}/games/${$('month').value.replace('-', '/')}/pgn` : `https://lichess.org/api/games/user/${u}?max=50&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`;
  else a.removeAttribute('href');
  a.classList.toggle('main', !!ok); a.textContent = ok ? `Download ${$('user').value.trim()}'s games` : 'Type your username at the top of the page first';
}
for (const id of ['user', 'site', 'month']) $(id).addEventListener('input', () => { store.set('user', $('user').value.trim()); store.set('site', $('site').value); link(); });
for (const id of ['count', 'tc']) { $(id).value = store.get(id, $(id).value); $(id).onchange = () => store.set(id, $(id).value); }
link();
const row = (h, i, extra) => `<button data-i="${i}"><span>${esc(h.White || 'White')} – ${esc(h.Black || 'Black')}</span><small>${esc([(h.Date || '').replace(/\./g, '-'), h.Result, extra].filter(Boolean).join('  '))}</small></button>`;
$('open').onclick = () => {
  $('why').hidden = $('getbox').hidden = true;
  $('err').textContent = '';
  const l = store.get('games', []); $('recbox').hidden = !l.length;
  $('rec').innerHTML = l.map((g, i) => row(headersOf(g.pgn), i, g.w != null && g.b != null ? `${g.w.toFixed(0)}% / ${g.b.toFixed(0)}%` : '')).join('');
  $('rec').onclick = e => { const i = e.target.closest('[data-i]')?.dataset.i; if (i != null) start(l[i].pgn); };
  $('dlg').showModal();
};
$('close').onclick = () => $('dlg').close();
function start(pgn) {
  try { failed = ''; openGame(pgn); $('dlg').close(); }
  catch (e) { $('err').textContent = /not supported|No moves/.test(e.message) ? e.message : "That game couldn't be read. Check that the whole PGN was copied, including every move."; $('err').scrollIntoView({ block: 'center' }); }
}
function take(text) {
  $('err').textContent = '';
  const l = split(text);
  if (!l.length) { $('err').textContent = 'Paste a game or choose a file first.'; return; }
  if (l.length === 1) return start(l[0]);
  l.sort((a, b) => { const k = p => { const h = headersOf(p); return (h.UTCDate || h.Date || '') + (h.UTCTime || ''); }; return k(b).localeCompare(k(a)); });
  $('pickbox').hidden = false; $('pickh').textContent = `Choose one of ${l.length} games, newest first`;
  $('pick').innerHTML = l.slice(0, 300).map((p, i) => row(headersOf(p), i)).join('');
  $('pick').onclick = e => { const i = e.target.closest('[data-i]')?.dataset.i; if (i != null) start(l[i]); };
  $('all').onclick = () => { $('dlg').close(); report(l.slice(0, +$('count').value), $('user').value.trim()); };
  $('all').textContent = `Analyse the last ${Math.min(l.length, +$('count').value)} together`;
  $('dlg').scrollTop = 0;
}
$('load').onclick = () => take($('pgn').value);
const files = async fs => take((await Promise.all([...fs].map(f => f.text()))).join('\n\n'));
$('file').onchange = e => { if (e.target.files.length) files(e.target.files); };
addEventListener('dragover', e => { e.preventDefault(); $('dlg').classList.add('over'); });
addEventListener('dragleave', () => $('dlg').classList.remove('over'));
addEventListener('drop', e => { e.preventDefault(); $('dlg').classList.remove('over'); if (e.dataTransfer.files.length) { if (!$('dlg').open) $('open').click(); files(e.dataTransfer.files); } });


/* ---------- username search ---------- */
function view(v) {
  $('board-view').hidden = v !== 'board'; $('report-view').hidden = v !== 'report';
  $('tabB').setAttribute('aria-pressed', v === 'board'); $('tabR').setAttribute('aria-pressed', v === 'report');
  if (v === 'board' && G) drawGraph(); else live?.stop(), liveKey = '';
}
class Told extends Error {} // an error whose text is meant for the person
async function getGames(site, user, n, tc) {
  const name = site === 'c' ? 'Chess.com' : 'Lichess', u = encodeURIComponent(user.toLowerCase());
  const get = async url => {
    const r = await fetch(url);
    if (r.status === 404) throw new Told(`${name} has no player called “${user}”. Check the spelling.`);
    if (r.status === 429) throw new Told(`${name} is limiting requests. Wait a minute and try again.`);
    if (!r.ok) throw new Told(`${name} answered with an error (${r.status}). Try again shortly.`);
    return r;
  };
  if (site === 'l') {
    const types = { all: 'ultraBullet,bullet,blitz,rapid,classical,correspondence', daily: 'correspondence', bullet: 'ultraBullet,bullet', rapid: 'rapid,classical' }[tc] || tc;
    return split(await (await get(`https://lichess.org/api/games/user/${u}?max=${n}&perfType=${types}`)).text());
  }
  const months = (await (await get(`https://api.chess.com/pub/player/${u}/games/archives`)).json()).archives.reverse(), out = [];
  for (const m of months.slice(0, 24)) { // one request at a time, as Chess.com asks
    let l; try { l = (await (await get(m)).json()).games; } catch (e) { if (e instanceof Told && /no player/.test(e.message)) continue; throw e; }
    out.push(...l.filter(g => g.rules === 'chess' && g.pgn && (tc === 'all' || g.time_class === tc)).sort((a, b) => b.end_time - a.end_time).map(g => g.pgn));
    if (out.length >= n) break;
  }
  return out.slice(0, n);
}
$('find').onsubmit = async e => {
  e.preventDefault();
  const user = $('user').value.trim(), site = $('site').value; if (!user) return $('user').focus();
  const my = ++rrun; view('report'); R = null; $('rep').innerHTML = ''; status(`Finding ${user}'s games…`);
  try {
    const l = await getGames(site, user, +$('count').value, $('tc').value);
    if (my !== rrun) return;
    if (!l.length) return status(`No ${$('tc').value === 'all' ? '' : $('tc').selectedOptions[0].text.toLowerCase() + ' '}games found for ${user}.`);
    report(l, user);
  } catch (err) {
    if (my !== rrun) return;
    if (err instanceof Told) return status(err.message);
    // Blocked or offline: inside Claude, pages may not contact other sites
    status(`This page can't contact ${site === 'c' ? 'Chess.com' : 'Lichess'} from here. Download the games as a file instead, then drop it in.`, true);
    $('open').click(); $('why').hidden = $('getbox').hidden = false;
  }
};

/* ---------- report over many games ---------- */
let R = null, rrun = 0;
function status(t, _, frac) {
  $('rstat').textContent = t; $('rprog').hidden = frac == null; $('stop').hidden = frac == null;
  if (frac != null) $('rprog').firstElementChild.style.width = frac * 100 + '%';
}
$('stop').onclick = () => { rrun++; status(R?.rows.length ? `Stopped after ${R.rows.length} games.` : 'Stopped.'); };
async function report(pgns, user) {
  const my = ++rrun, alive = () => my === rrun, depth = +$('depth').value;
  view('report'); await openingsReady;
  // Whose games are these? Trust the name typed if it plays in them, else take the commonest name.
  const names = {}; for (const p of pgns) { const h = headersOf(p); for (const n of [h.White, h.Black]) if (n) names[n.toLowerCase()] = (names[n.toLowerCase()] || 0) + 1; }
  let who = user.toLowerCase(); if (!names[who]) who = Object.entries(names).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  R = { who, rows: [], skipped: 0 }; drawReport();
  for (let k = 0; k < pgns.length; k++) {
    if (!alive()) return;
    status(`Analysing game ${k + 1} of ${pgns.length}…`, false, k / pgns.length);
    await new Promise(r => setTimeout(r)); // let the page breathe
    let g; try { g = parse(pgns[k]); } catch { R.skipped++; continue; }
    const black = (g.h.Black || '').toLowerCase() === who;
    if (!black && (g.h.White || '').toLowerCase() !== who) { R.skipped++; continue; }
    if (!restore(g, depth)) { if (!await analyse(g, depth, alive, false, (a, b) => status(`Analysing game ${k + 1} of ${pgns.length}…`, false, (k + a / b) / pgns.length))) return; save(g); }
    if (!alive()) return;
    R.name = black ? g.h.Black : g.h.White;
    R.rows.push(summary(g, black ? 'b' : 'w')); drawReport();
  }
  store.set('report', { who, ids: R.rows.map(r => r.g.id) });
  status(R.rows.length ? `Checked to depth ${depth}.${R.skipped ? ` ${R.skipped} skipped (variants, or no moves played).` : ''}` : 'None of those games could be analysed.');
}
const PH = ['Opening', 'Middlegame', 'Endgame'];
function summary(g, c) {
  const res = g.h.Result === '1/2-1/2' ? .5 : (g.h.Result === '1-0') === (c === 'w') ? 1 : 0;
  const r = { g, c, res: /^(1-0|0-1|1\/2)/.test(g.h.Result) ? res : null, acc: accuracy(g, c), n: {}, ph: [[], [], []], errs: [] };
  g.moves.forEach((m, k) => {
    if (m.color !== c) return;
    const j = judge(g, k + 1), pieces = (m.before.split(' ')[0].match(/[nbrq]/gi) || []).length;
    r.n[j.kind] = (r.n[j.kind] || 0) + 1;
    r.ph[pieces <= 6 ? 2 : k < 20 ? 0 : 1].push(moveAcc(j.loss));
    if (ERR.includes(j.kind) && j.kind !== 'i') r.errs.push({ g, i: k + 1, loss: j.loss, kind: j.kind });
  });
  return r;
}
const avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const pct = x => x == null ? '–' : x.toFixed(1);
const score = l => { const s = l.filter(r => r.res != null); return s.length ? Math.round(100 * avg(s.map(r => r.res))) + '%' : '–'; };
function drawReport() {
  const el = $('rep'), l = R?.rows || [];
  if (!l.length) { el.innerHTML = ''; return; }
  const cnt = v => l.filter(r => r.res === v).length, tot = {}, moves = l.reduce((a, r) => a + Object.values(r.n).reduce((x, y) => x + y, 0), 0);
  for (const r of l) for (const k in r.n) tot[k] = (tot[k] || 0) + r.n[k];
  const ph = [0, 1, 2].map(p => l.flatMap(r => r.ph[p])), pa = ph.map(avg), big = Math.max(...Object.values(tot));
  const errs = l.flatMap(r => r.errs).sort((a, b) => b.loss - a.loss);
  const ops = {}; for (const r of l) { const n = (r.g.opening || 'Other').split(':')[0]; (ops[r.c + n] ||= { n, c: r.c, l: [] }).l.push(r); }
  const opl = Object.values(ops).sort((a, b) => b.l.length - a.l.length);
  const tips = [], enough = [0, 1, 2].filter(p => ph[p].length >= 15);
  if (enough.length > 1) { const w = enough.sort((a, b) => pa[a] - pa[b]); if (pa[w.at(-1)] - pa[w[0]] >= 2) tips.push(`Your weakest phase is the <b>${PH[w[0]].toLowerCase()}</b>, at ${pct(pa[w[0]])}% accuracy against ${pct(pa[w.at(-1)])}% in the ${PH[w.at(-1)].toLowerCase()}.`); }
  tips.push(`You average <b>${((tot.b || 0) / l.length).toFixed(1)} blunders</b> and ${((tot.m || 0) / l.length).toFixed(1)} mistakes a game.`);
  if (tot.x) tips.push(`<b>${tot.x} time${tot.x > 1 ? 's' : ''}</b> your opponent slipped and you missed the chance.`);
  const bad = opl.filter(o => o.l.length > 1 && o.n !== 'Other').sort((a, b) => avg(a.l.map(r => r.acc)) - avg(b.l.map(r => r.acc)))[0];
  if (bad && opl.length > 1) tips.push(`Your least accurate repeated opening is the <b>${esc(bad.n)}</b> as ${bad.c === 'w' ? 'White' : 'Black'} (${pct(avg(bad.l.map(r => r.acc)))}% over ${bad.l.length} games).`);
  const opp = r => esc((r.c === 'w' ? r.g.h.Black : r.g.h.White) || '?');
  el.innerHTML = `<div class="top"><div><h2>${esc(R.name)}</h2><p>${l.length} game${l.length > 1 ? 's' : ''}: ${cnt(1)} won, ${cnt(.5)} drawn, ${cnt(0)} lost</p></div>
    <p class="huge">${pct(avg(l.map(r => r.acc)))}<small>% average accuracy</small></p></div>
  <div class="cols"><section><h3>What to work on</h3><ul>${tips.map(t => `<li>${t}</li>`).join('')}</ul>
    ${errs.length ? `<button class="main" id="pracall">Practise my ${Math.min(20, errs.length)} costliest mistakes</button>` : ''}</section>
  <section><h3>Average move accuracy by phase</h3>${PH.map((n, p) => `<div class="bar"><span>${n}</span><i><u style="width:${pa[p] ?? 0}%"></u></i><b>${pct(pa[p])}</b></div>`).join('')}</section>
  <section><h3>Every move, rated</h3>${Object.keys(KIND).map(k => `<div class="bar"><span>${chip(k)} ${KIND[k][1]}</span><i><u style="width:${100 * (tot[k] || 0) / big}%;background:${KIND[k][3]}"></u></i><b>${tot[k] || 0}</b></div>`).join('')}<p class="hint">${moves} moves in total</p></section>
  <section><h3>Openings</h3><table><thead><tr><th>Opening</th><th>Games</th><th>Score</th><th>Accuracy</th></tr></thead><tbody>${opl.slice(0, 12).map(o => `<tr><td>${esc(o.n)} <small>as ${o.c === 'w' ? 'White' : 'Black'}</small></td><td>${o.l.length}</td><td>${score(o.l)}</td><td>${pct(avg(o.l.map(r => r.acc)))}</td></tr>`).join('')}</tbody></table></section></div>
  <section><h3>Games</h3><div class="games">${l.map((r, i) => `<button data-g="${i}"><b class="res r${r.res === 1 ? 1 : r.res === 0 ? 0 : 5}">${r.res === 1 ? 'Won' : r.res === 0 ? 'Lost' : r.res === .5 ? 'Drew' : '–'}</b><span>${opp(r)}<small>${esc(r.g.opening || 'Unknown opening')}</small></span><span class="ks">${['br', 'gr', 'm', 'x', 'b'].filter(k => r.n[k]).map(k => chip(k) + r.n[k]).join(' ')}</span><b class="a">${pct(r.acc)}</b></button>`).join('')}</div></section>`;
  if ($('pracall')) $('pracall').onclick = () => { stopReport(); practise(errs.slice(0, 20), 0, 'report'); };
}
const stopReport = () => { if (!$('stop').hidden) $('stop').click(); };
$('rep').onclick = e => { const i = e.target.closest('[data-g]')?.dataset.g; if (i != null) { showGame(R.rows[i].g); scrollTo(0, 0); } };
$('tabB').onclick = () => { view('board'); render(); };
$('tabR').onclick = async () => {
  view('report'); if (R) return;
  const s = store.get('report', null), all = store.get('games', []), l = s?.ids.map(id => all.find(g => g.id === id)?.pgn).filter(Boolean);
  if (l?.length) { report(l, s.who); } else status('Type your username above to get a report on your recent games.');
};

await openingsReady;
const o = store.get('open', null);
try { openGame(o?.pgn || SAMPLE, o ? o.ply : 0); } catch { openGame(SAMPLE); }
