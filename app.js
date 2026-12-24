import { Chess } from './chess.js';
import { $, esc, store, SAMPLE, Engine, openingsReady, win, show, moveAcc, white, KIND, ERR, chip, V, judge, accuracy, split, headersOf, parse, terminal, done, posCmd, restore, save, analyse, sanLine, WHY, why, onEngineFail } from './core.js?v=7';
import { Board } from './board.js?v=7';

const root = document.documentElement;
const html = (id, h) => { $(id).innerHTML = h; };
const avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const pct = x => x == null ? '–' : x.toFixed(1);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const low = s => (s || '').toLowerCase();
const day = s => { const m = (s || '').match(/^(\d{4})\.(\d\d)\.(\d\d)$/); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const clock = s => s == null ? '' : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${s < 20 ? (s % 60).toFixed(1).padStart(4, '0') : String(Math.floor(s % 60)).padStart(2, '0')}`;
const depth = () => +$('depth').value;

/* ---------- look, sound, tooltip ---------- */
const look = { theme: root.dataset.theme, board: root.dataset.board || 'petrol', sound: true, clock: false, clockAsk: true, ...store.get('look', {}) };
const applyLook = () => { root.dataset.theme = look.theme; root.dataset.board = look.board; store.set('look', look); };
const BOARDS = { petrol: ['Petrol', '#e9e6d8', '#4f8790'], rose: ['Rose', '#f4e3dd', '#b9606a'], slate: ['Slate', '#dfe3ea', '#74839c'], wood: ['Wood', '#efd9b4', '#b07d4f'] };
function drawSettings() {
  html('sBoard', Object.entries(BOARDS).map(([k, [n, a, b]]) => `<button data-b="${k}" aria-label="${n}" aria-pressed="${look.board === k}"><i style="background:conic-gradient(${a} 25%,${b} 0 50%,${a} 0 75%,${b} 0)"></i></button>`).join(''));
  for (const r of document.getElementsByName('th')) r.checked = r.value === look.theme;
  $('sSound').checked = look.sound; $('sClock').checked = look.clock;
}
$('gear').onclick = () => { drawSettings(); $('dset').showModal(); };
$('sTheme').onchange = e => { look.theme = e.target.value; applyLook(); drawGraph(); };
$('sBoard').onclick = e => { const b = e.target.closest('[data-b]')?.dataset.b; if (b) { look.board = b; applyLook(); drawSettings(); } };
$('sSound').onchange = e => { look.sound = e.target.checked; applyLook(); };
// Clock analysis is an optional extra: off until someone turns it on
function setClock(on) { look.clock = on; applyLook(); if (at === 'report') drawReport(); if (at === 'review') render(); }
$('sClock').onchange = e => setClock(e.target.checked);
let sure = false;
$('wipe').onclick = () => {
  if (!sure) { sure = true; $('wipe').textContent = 'Press again to delete everything'; setTimeout(() => { sure = false; $('wipe').textContent = 'Delete my saved games and practice'; }, 4000); return; }
  for (const k of ['games', 'report', 'open', 'puz', 'pst']) { try { localStorage.removeItem('cg.' + k); } catch { /* nothing stored */ } }
  location.hash = '#home'; location.reload();
};
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });

let ac;
function sound(cap) {
  if (!look.sound) return;
  try {
    ac ||= new AudioContext(); const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(cap ? 240 : 330, t); o.frequency.exponentialRampToValueAtTime(cap ? 90 : 150, t + .07);
    g.gain.setValueAtTime(cap ? .3 : .18, t); g.gain.exponentialRampToValueAtTime(.001, t + .1); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .11);
  } catch { /* no audio here */ }
}
// Anything with data-tip shows it on hover or focus. The text is plain; a | splits title and detail.
const tip = $('tip');
function showTip(e) {
  const el = e.target.closest?.('[data-tip]'); if (!el) { tip.hidden = true; return; }
  const [a, b] = el.dataset.tip.split('|'); tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: a }), b || ''); tip.hidden = false;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}
addEventListener('pointerover', showTip); addEventListener('focusin', showTip); addEventListener('scroll', () => { tip.hidden = true; }, true);

/* ---------- views ---------- */
const VIEWS = ['home', 'report', 'review', 'practice'];
let at = '';
function view(v, push = true) {
  if (!VIEWS.includes(v)) v = 'home';
  if (push && location.hash !== '#' + v) { location.hash = v; return; } // hashchange calls back
  const moved = at !== v; at = v; tip.hidden = true;
  for (const x of VIEWS) $(x).hidden = x !== v;
  $('foot').hidden = v === 'review';
  for (const a of document.querySelectorAll('.nav nav a')) a.toggleAttribute('aria-current', a.hash === '#' + v);
  if (v !== 'review') { stopPlay(); live?.stop(); liveKey = ''; }
  if (moved) scrollTo(0, 0);
  if (v === 'home') { drawBack(); heroStart(); } else heroStop();
  if (v === 'review') { if (!G) openPgn(store.get('open', null)?.pgn || SAMPLE, store.get('open', null)?.ply || 0, false); render(true); }
  if (v === 'report') showReport();
  if (v === 'practice') showPractice();
}
addEventListener('hashchange', () => view(location.hash.slice(1), false));

/* ---------- home ---------- */
const DEF = {
  br: 'A sacrifice that works.', gr: 'The only move that keeps the position this good.', best: "Stockfish's own first choice.", ex: 'As good as the best move, near enough.', good: 'Fine, with something slightly better.',
  book: 'Known opening theory.', i: 'Gives away a little.', m: 'Costs a real part of your chances.', x: 'Your opponent slipped and you let them off.', b: 'Throws away the position, or a big part of it.',
};
html('legend', Object.keys(KIND).map(k => `<div>${chip(k)}<b>${KIND[k][0].replace(' move', '')}</b><span>${DEF[k]}</span></div>`).join(''));
const hero = parse(SAMPLE), hb = new Board($('hboard'), { label: "Morphy's Opera Game, playing through" });
const HK = 'book book book book book book book i best best best i best good good best best i br best best i gr ex br best gr i best best br best best'.split(' ');
const HW = [36, 34, 32, 29, 24, 20, 17, 17, 17, 12, 8, 7, 5, 5, 2, 0, 0]; // Black's share of the bar, from ply 17
let hp = 31, ht = 0;
function heroDraw() {
  const m = hero.moves[hp - 1]; hb.set({ fen: hero.fens[hp], last: m, kind: HK[hp - 1], locked: true });
  $('hbar').style.height = 100 - HW[Math.max(0, hp - 17)] + '%';
  html('hcap', `${chip(HK[hp - 1])} ${Math.ceil(hp / 2)}${hp % 2 ? '.' : '…'} ${esc(m.san)} in Morphy's Opera Game, 1858`);
}
function heroStart() { clearTimeout(ht); heroDraw(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const step = () => { hp = hp >= 33 ? 18 : hp + 1; heroDraw(); ht = setTimeout(step, hp === 33 ? 5000 : hp === 31 ? 3200 : 1700); }; ht = setTimeout(step, 3200); }
function heroStop() { clearTimeout(ht); }
$('hopen').onclick = () => openPgn(SAMPLE, 0);
function drawBack() {
  const r = store.get('report', null), n = due().length; $('back').hidden = !(r?.ids?.length || n);
  html('back', `<div><div class="grow"><h2>Welcome back${r?.name ? ', ' + esc(r.name) : ''}</h2><p class="soft">${r?.ids?.length ? `Your last report covers ${plural(r.ids.length, 'game')}.` : ''} ${n ? `${plural(n, 'position')} ready to practise.` : ''}</p></div>${r?.ids?.length ? '<a class="btn main" href="#report">Open my report</a>' : ''}${n ? '<a class="btn" href="#practice">Practise</a>' : ''}</div>`);
}
const site = () => document.querySelector('[name=site]:checked').value;
{
  $('user').value = store.get('user', ''); for (const r of document.getElementsByName('site')) r.checked = r.value === store.get('site', 'c');
  for (const id of ['count', 'tc', 'depth']) { const v = store.get(id, null); if (v != null) $(id).value = v; if (!$(id).value) $(id).selectedIndex = id === 'count' ? 1 : 0; $(id).onchange = () => store.set(id, $(id).value); }
}

/* ---------- fetching games ---------- */
class Told extends Error {} // an error whose text is meant for the person
async function getGames(where, user, n, tc) {
  const name = where === 'c' ? 'Chess.com' : 'Lichess', u = encodeURIComponent(low(user));
  const get = async url => {
    let r; try { r = await fetch(url); } catch { throw new Told(`Couldn't reach ${name}. Check your connection and try again.`); }
    if (r.status === 404) throw new Told(`${name} has no player called “${user}”. Check the spelling, or try the other site.`);
    if (r.status === 429) throw new Told(`${name} is limiting requests. Wait a minute and try again.`);
    if (!r.ok) throw new Told(`${name} answered with an error (${r.status}). Try again shortly.`);
    return r;
  };
  if (where === 'l') {
    const types = { all: 'ultraBullet,bullet,blitz,rapid,classical,correspondence', daily: 'correspondence', bullet: 'ultraBullet,bullet', rapid: 'rapid,classical' }[tc] || tc;
    return split(await (await get(`https://lichess.org/api/games/user/${u}?max=${n}&clocks=true&perfType=${types}`)).text());
  }
  const months = (await (await get(`https://api.chess.com/pub/player/${u}/games/archives`)).json()).archives.reverse(), out = [];
  for (const m of months.slice(0, 24)) { // one request at a time, as Chess.com asks
    let l; try { l = (await (await get(m)).json()).games; } catch (e) { if (/no player/.test(e.message)) continue; throw e; }
    out.push(...l.filter(g => g.rules === 'chess' && g.pgn && (tc === 'all' || g.time_class === tc)).sort((a, b) => b.end_time - a.end_time).map(g => g.pgn));
    if (out.length >= n) break;
  }
  return out.slice(0, n);
}
async function avatar(where, user) { if (where !== 'c') return ''; try { return (await (await fetch('https://api.chess.com/pub/player/' + encodeURIComponent(low(user)))).json()).avatar || ''; } catch { return ''; } }

/* ---------- the report ---------- */
let R = null, rrun = 0, F = { c: 'all', r: 'all' };
const busy = (t, f) => { $('rprog').hidden = f == null; if (f != null) { $('rstat').textContent = t; $('rprog').querySelector('u').style.width = f * 100 + '%'; } };
const say = t => { $('rmsg').textContent = t || ''; };
$('stop').onclick = () => { rrun++; busy('', null); say(R?.rows.length ? `Stopped after ${plural(R.rows.length, 'game')}.` : 'Stopped.'); finishReport(); };
$('find').onsubmit = e => { e.preventDefault(); search($('user').value.trim(), site(), +$('count').value, $('tc').value); };
async function search(user, where, n, tc) {
  if (!user) return $('user').focus();
  store.set('user', user); store.set('site', where);
  const my = ++rrun; R = { who: low(user), name: user, where, n, tc, rows: [], skipped: 0, pic: '' }; F = { c: 'all', r: 'all' };
  say(''); busy(`Finding ${user}'s games…`, 0); view('report'); drawReport();
  avatar(where, user).then(p => { if (my === rrun && /^https:/.test(p)) { R.pic = p; drawHead(); } });
  try {
    const l = await getGames(where, user, n, tc); if (my !== rrun) return;
    if (!l.length) { busy('', null); return say(`No ${tc === 'all' ? '' : tc + ' '}games found for ${user}. Try another speed.`); }
    try { history.replaceState(null, '', `?u=${encodeURIComponent(user)}&s=${where}${location.hash}`); } catch { /* address stays as it is */ }
    await run(l, my);
  } catch (e) { if (my !== rrun) return; busy('', null); say(e instanceof Told ? e.message : 'Something went wrong while reading those games. Try again.'); if (!(e instanceof Told)) console.error(e); }
}
async function run(pgns, my) {
  const alive = () => my === rrun, dp = depth(); await openingsReady;
  R.total = pgns.length;
  for (let k = 0; k < pgns.length; k++) {
    if (!alive()) return;
    const t = `Reviewing game ${k + 1} of ${pgns.length}`; busy(t, k / pgns.length);
    await new Promise(r => setTimeout(r)); // let the page breathe
    let g; try { g = parse(pgns[k]); } catch { R.skipped++; continue; }
    const black = low(g.h.Black) === R.who; if (!black && low(g.h.White) !== R.who) { R.skipped++; continue; }
    if (!restore(g, dp)) { if (!await analyse(g, dp, alive, false, (a, b) => busy(t, (k + a / b) / pgns.length))) return; save(g); }
    if (!alive()) return;
    R.name = black ? g.h.Black : g.h.White; R.rows.push(summary(g, black ? 'b' : 'w')); drawReport();
  }
  busy('', null); say(R.rows.length ? '' : 'None of those games could be reviewed. They may be variants, or have no moves.'); finishReport();
}
function finishReport() {
  if (!R?.rows.length) return;
  store.set('report', { who: R.who, name: R.name, where: R.where, n: R.n, tc: R.tc, pic: R.pic, ids: R.rows.map(r => r.g.id) });
  const old = store.get('puz', []), seen = new Set(old.map(p => p.id)), add = R.rows.flatMap(r => r.errs).filter(e => !seen.has(e.g.id + ':' + e.i)).map(puzzle);
  store.set('puz', [...add, ...old].slice(0, 400)); if (P && P.who !== R.who) P = null; badge(); drawReport();
}
function summary(g, c) {
  const res = /^1\/2/.test(g.h.Result) ? .5 : /^(1-0|0-1)$/.test(g.h.Result) ? +((g.h.Result === '1-0') === (c === 'w')) : null;
  const r = { g, c, res, acc: accuracy(g, c), opp: accuracy(g, c === 'w' ? 'b' : 'w'), n: {}, ph: [[], [], []], tm: [[], [], [], []], errs: [], elo: +(c === 'w' ? g.h.WhiteElo : g.h.BlackElo) || null, vs: (c === 'w' ? g.h.Black : g.h.White) || '?', velo: +(c === 'w' ? g.h.BlackElo : g.h.WhiteElo) || null };
  g.moves.forEach((m, k) => {
    if (m.color !== c) return;
    const i = k + 1, j = judge(g, i), a = moveAcc(j.loss), pieces = (m.before.split(' ')[0].match(/[nbrq]/gi) || []).length;
    r.n[j.kind] = (r.n[j.kind] || 0) + 1; r.ph[pieces <= 6 ? 2 : k < 20 ? 0 : 1].push(a);
    if (g.clk[i] != null && j.kind !== 'book') { const left = g.clk[i] / g.base; r.tm[left > .5 ? 0 : left > .25 ? 1 : left > .1 ? 2 : 3].push(a); }
    if (ERR.includes(j.kind) && j.kind !== 'i') r.errs.push({ g, i, loss: j.loss, kind: j.kind, why: why(g, i).k, vs: r.vs });
  });
  return r;
}
const PH = ['Opening', 'Middlegame', 'Endgame'], TM = ['Over half left', 'Quarter to half', '10 to 25%', 'Under 10%'];
const wdl = l => { const n = v => l.filter(r => r.res === v).length, a = [n(1), n(.5), n(0)]; return { a, bar: `<div class="wdl" data-tip="${a[0]} won, ${a[1]} drawn, ${a[2]} lost">${['w', 'd', 'l'].map((k, i) => a[i] ? `<i class="${k}" style="flex:${a[i]}"></i>` : '').join('')}</div>` }; };
const hbar = (label, v, w, val, col, tp, wide) => `<div class="hb${wide ? ' wide' : ''}" ${tp ? `data-tip="${esc(tp)}"` : ''}><span>${label}</span><i><u style="width:${w}%${col ? ';background:' + col : ''}"></u></i><b>${val}</b></div>`;

function drawHead() {
  if (!R) { html('rhead', ''); return; }
  const el = R.rows.find(r => r.elo)?.elo;
  html('rhead', `<div class="who">${R.pic ? `<img class="av" alt="" src="${esc(R.pic)}">` : `<div class="av">${esc((R.name || '?')[0].toUpperCase())}</div>`}<div class="grow"><h1>${esc(R.name)}</h1><p class="soft">${R.where === 'l' ? 'Lichess' : R.where === 'c' ? 'Chess.com' : 'Your files'}${el ? `, rated ${el} in the latest game` : ''}</p></div>
  <div class="acts">${R.where && $('rprog').hidden ? `<button id="again">Check for new games</button>${R.n < 50 ? `<button id="more">Review ${R.n < 10 ? 10 : R.n < 20 ? 20 : 50} games</button>` : ''}` : ''}<a class="btn" href="#home">New search</a></div></div>`);
  if ($('again')) $('again').onclick = () => search(R.name, R.where, R.n, R.tc);
  if ($('more')) $('more').onclick = () => search(R.name, R.where, R.n < 10 ? 10 : R.n < 20 ? 20 : 50, R.tc);
}
function drawReport() {
  drawHead();
  if (!R?.rows.length) { html('rep', ''); return; }
  const l = R.rows.filter(r => (F.c === 'all' || r.c === F.c) && (F.r === 'all' || r.res === +F.r));
  const seg = (k, o) => `<div class="seg">${o.map(([v, n]) => `<button data-f="${k}:${v}" aria-pressed="${F[k] === v}">${n}</button>`).join('')}</div>`;
  const filt = `<div class="filt">${seg('c', [['all', 'Both colours'], ['w', 'White'], ['b', 'Black']])}${seg('r', [['all', 'All results'], ['1', 'Won'], ['0.5', 'Drew'], ['0', 'Lost']])}</div>`;
  if (!l.length) { html('rep', filt + '<div class="empty"><h2>No games match</h2><p>Try another colour or result.</p></div>'); return; }
  const tot = {}, w = wdl(l); for (const r of l) for (const k in r.n) tot[k] = (tot[k] || 0) + r.n[k];
  const ph = [0, 1, 2].map(p => l.flatMap(r => r.ph[p])), pa = ph.map(avg), tm = [0, 1, 2, 3].map(p => l.flatMap(r => r.tm[p])), ta = tm.map(avg);
  const errs = l.flatMap(r => r.errs).sort((a, b) => b.loss - a.loss), big = Math.max(...Object.values(tot)), n = l.length;
  const wy = {}; for (const e of errs) wy[e.why] = (wy[e.why] || 0) + 1; const wl = Object.entries(wy).sort((a, b) => b[1] - a[1]);
  const elo = l.filter(r => r.elo), diff = elo.length > 1 ? elo[0].elo - elo.at(-1).elo : null, same = new Set(l.map(r => speed(r.g))).size === 1;
  const ops = {}; for (const r of l) { const o = (r.g.opening || 'Other').split(':')[0]; (ops[r.c + o] ||= { o, c: r.c, l: [] }).l.push(r); }
  const opl = Object.values(ops).sort((a, b) => b.l.length - a.l.length);

  // What to fix: the clearest findings, most useful first
  const fix = [];
  const top = wl.find(([k]) => k !== 'deep'); if (top && top[1] > 1) fix.push([top[1] + '×', { hung: 'you left a piece where it could be taken. Before each move, check what your opponent can capture.', free: 'you missed a piece you could have taken for free. Look at every capture first.', mate: 'you allowed a forced mate. Check for checks against your king before you move.', nomate: 'you had a forced mate and missed it. Look at every check when the enemy king is exposed.', tac: 'you walked into a tactic that cost material. Before you move, look for your opponent\'s checks and captures.', mtac: 'you missed a tactic that wins material. Look at every check and capture before you settle on a move.', king: 'your king came under attack. Get it safe before you start anything else.', pawn: 'you dropped a pawn, or missed one. Count attackers and defenders before each capture.' }[top[0]]]);
  const en = [0, 1, 2].filter(p => ph[p].length >= 15).sort((a, b) => pa[a] - pa[b]); if (en.length > 1 && pa[en.at(-1)] - pa[en[0]] >= 2) fix.push([pct(pa[en[0]]) + '%', `is your ${PH[en[0]].toLowerCase()} accuracy, your weakest phase. Your ${PH[en.at(-1)].toLowerCase()} is at ${pct(pa[en.at(-1)])}%.`]);
  if (look.clock && tm[3].length >= 10 && tm[0].length >= 10 && ta[0] - ta[3] >= 3) fix.push([`−${(ta[0] - ta[3]).toFixed(0)}`, `points of accuracy once you're under 10% of your clock. Play the opening faster and save time for later.`]);
  if (tot.x > 1) fix.push([tot.x + '×', 'your opponent slipped and you let them off. After a strange move, ask what it leaves undefended.']);
  const bad = opl.filter(o => o.l.length > 1 && o.o !== 'Other').sort((a, b) => avg(a.l.map(r => r.acc)) - avg(b.l.map(r => r.acc)))[0]; if (bad && opl.length > 2) fix.push([pct(avg(bad.l.map(r => r.acc))) + '%', `accuracy in the ${esc(bad.o)} as ${bad.c === 'w' ? 'White' : 'Black'}, your lowest in an opening you repeat.`]);
  if (!fix.length) fix.push([((tot.b || 0) / n).toFixed(1), 'blunders a game. Nothing else stands out yet, so review more games for a clearer picture.']);

  const timed = tm.some(t => t.length), clockOn = look.clock && timed;
  html('rep', `${filt}
  <div class="kpi"><div class="hot"><b>${pct(avg(l.map(r => r.acc)))}%</b><p>average accuracy. Your opponents played at ${pct(avg(l.map(r => r.opp)))}%.</p></div>
    <div><b>${w.a.join(' / ')}</b><p>won, drawn, lost</p>${w.bar}</div>
    <div><b>${((tot.b || 0) / n).toFixed(1)}</b><p>blunders a game, and ${((tot.m || 0) / n).toFixed(1)} mistakes</p></div>
    ${diff != null && same ? `<div><b>${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)}</b><p>rating over these games, now ${elo[0].elo}</p></div>` : `<div><b>${(tot.br || 0) + (tot.gr || 0)}</b><p>brilliant or great moves</p></div>`}</div>
  <div class="grid">
    <section class="card w5"><h2>What to fix first</h2><ul class="fix">${fix.slice(0, 3).map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>${errs.length ? `<button class="main" id="pgo">Practise these ${errs.length} positions</button>` : ''}</section>
    <section class="card w7"><h2>Accuracy, game by game</h2><svg id="trend" role="img" aria-label="Accuracy in each game, oldest to newest. The same numbers are in the games list below."></svg><div class="key"><span><i style="background:var(--win)"></i>Won</span><span><i style="background:var(--draw)"></i>Drew</span><span><i style="background:var(--loss)"></i>Lost</span></div></section>
    <section class="card w5"><h2>Every move, rated</h2>${Object.keys(KIND).map(k => hbar(chip(k) + KIND[k][1], 0, 100 * (tot[k] || 0) / big, tot[k] || 0, KIND[k][3], `${KIND[k][1]}|${DEF[k]}`)).join('')}</section>
    <section class="card w7"><h2>Why the mistakes happened</h2>${errs.length ? wl.map(([k, v]) => hbar(WHY[k], 0, 100 * v / wl[0][1], v, '', '', true)).join('') + `<p class="soft" style="margin:8px 0 20px">Mistakes, misses and blunders only: ${errs.length} in ${plural(n, 'game')}.</p>` : '<p class="soft" style="margin-bottom:20px">No mistakes or blunders in these games.</p>'}
      <h2>Accuracy by phase</h2>${PH.map((x, p) => hbar(x, 0, pa[p] ?? 0, pct(pa[p]), '', `${x}|${plural(ph[p].length, 'move')}`, true)).join('')}</section>
    ${clockOn ? '<section class="card w5"><h2>Accuracy by time left</h2>' + TM.map((x, p) => hbar(x, 0, ta[p] ?? 0, tm[p].length ? pct(ta[p]) : '–', '', `${x}|${plural(tm[p].length, 'move')}, book moves left out`, true)).join('') + '<p class="soft" style="margin-top:8px">Share of your starting clock still left when you moved.</p></section>' : ''}
    <section class="card ${clockOn ? 'w7' : 'w12'}"><h2>Openings</h2><table><thead><tr><th>Opening</th><th>Games</th><th class="hide">Results</th><th>Accuracy</th></tr></thead><tbody>${opl.slice(0, 8).map(o => `<tr><td>${esc(o.o)}<small>as ${o.c === 'w' ? 'White' : 'Black'}</small></td><td>${o.l.length}</td><td class="hide">${wdl(o.l).bar}</td><td>${pct(avg(o.l.map(r => r.acc)))}</td></tr>`).join('')}</tbody></table></section>
    ${timed && !look.clock && look.clockAsk ? '<section class="card w12 extra"><div><h2>Recommended extra: clock analysis</h2><p class="soft">See whether you play worse when your time is running low, and how long you spent on each move.</p></div><button class="main" id="ckon">Turn it on</button><button id="ckno">No thanks</button></section>' : ''}
    <section class="card w12"><h2>Games</h2><div class="gl">${l.map(r => { const k = r.res === 1 ? 'w' : r.res === 0 ? 'l' : 'd'; return `<button data-g="${R.rows.indexOf(r)}"><i class="${k}"></i><span class="r"><b>${{ w: 'Won', l: 'Lost', d: r.res == null ? 'Unfinished' : 'Drew' }[k]}</b> <span class="soft">as ${r.c === 'w' ? 'White' : 'Black'}</span></span><span class="o">${esc(r.vs)}${r.velo ? ` (${r.velo})` : ''}<small>${esc(r.g.opening || 'Unknown opening')}</small></span><span class="ks">${['br', 'gr', 'm', 'x', 'b'].filter(x => r.n[x]).map(x => chip(x) + r.n[x]).join(' ')}</span><span class="t soft">${day(r.g.h.Date)}<small>${speed(r.g)}</small></span><span class="a">${pct(r.acc)}</span></button>`; }).join('')}</div></section>
  </div>`);
  if ($('pgo')) $('pgo').onclick = () => { finishReport(); P = null; pfilter = 'all'; startPractice(errs.map(puzzle)); view('practice'); };
  if ($('ckon')) { $('ckon').onclick = () => setClock(true); $('ckno').onclick = () => { look.clockAsk = false; setClock(false); }; }
  drawTrend(l);
}
function speed(g) { const t = g.h.TimeControl || ''; if (t.includes('/') || t === '-') return 'Daily'; const [b, i] = t.split('+').map(Number); if (!b) return ''; const s = b + 40 * (i || 0); return s < 180 ? 'Bullet' : s < 480 || (s < 600 && b < 600) ? 'Blitz' : s < 1500 || b < 1800 ? 'Rapid' : 'Classical'; }
function drawTrend(rows) {
  const el = $('trend'); if (!el) return;
  const l = [...rows].reverse(), W = el.clientWidth || 600, H = 210, lo = Math.min(90, Math.floor(Math.min(...l.map(r => r.acc)) / 10) * 10), X = i => l.length === 1 ? W / 2 : 44 + i / (l.length - 1) * (W - 64), Y = v => 12 + (100 - v) / (100 - lo) * (H - 40);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); const ticks = []; for (let v = lo; v <= 100; v += lo < 60 ? 20 : 10) ticks.push(v);
  el.innerHTML = ticks.map(v => `<line x1="40" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="32" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('') +
    `<polyline fill="none" stroke="var(--soft)" stroke-width="2" stroke-linejoin="round" points="${l.map((r, i) => X(i).toFixed(1) + ',' + Y(r.acc).toFixed(1)).join(' ')}"/>` +
    l.map((r, i) => `<circle cx="${X(i)}" cy="${Y(r.acc)}" r="6.5" fill="var(--${r.res === 1 ? 'win' : r.res === 0 ? 'loss' : 'draw'})" stroke="var(--surf)" stroke-width="2"/><circle data-g="${R.rows.indexOf(r)}" data-tip="${esc(pct(r.acc) + '% against ' + r.vs)}|${esc([r.res === 1 ? 'Won' : r.res === 0 ? 'Lost' : 'Drew', day(r.g.h.Date)].filter(Boolean).join(', '))}" cx="${X(i)}" cy="${Y(r.acc)}" r="16" fill="transparent"/>`).join('') +
    `<text x="44" y="${H - 2}">Oldest</text><text x="${W - 4}" y="${H - 2}" text-anchor="end">Newest</text>`;
}
$('rep').onclick = e => {
  const f = e.target.closest('[data-f]')?.dataset.f; if (f) { const [k, v] = f.split(':'); F[k] = v; drawReport(); return; }
  const g = e.target.closest('[data-g]')?.dataset.g; if (g != null) { gi = +g; showGame(R.rows[gi].g); }
};
async function showReport() {
  if (R) return R.rows.length && drawReport();
  const s = store.get('report', null), all = store.get('games', []), l = (s?.ids || []).map(id => all.find(g => g.id === id)?.pgn).filter(Boolean);
  if (!l.length) { html('rep', '<div class="empty"><i style="background-image:url(pieces/bk.svg)"></i><h2>No report yet</h2><p>Search for your username and your report will appear here.</p><a class="btn main" href="#home">Find my games</a></div>'); return; }
  const my = ++rrun; R = { ...s, name: s.name || s.who, where: s.where ?? store.get('site', 'c'), n: s.n || 10, tc: s.tc || 'all', rows: [], skipped: 0 };
  await run(l, my);
}

/* ---------- the review board ---------- */
let G = null, gi = -1, ply = 0, line = [], grun = 0, tab = 'moves', live = null, liveKey = '', liveLines = null, failed = '', playing = 0;
const bd = new Board($('board'), { onMove: play });
onEngineFail.call = m => { failed = m; busy('', null); say(m + '. Reload the page, or try an up-to-date browser.'); if (G) drawCoach(); };
const fenNow = () => line.length ? line.at(-1).after : G.fens[ply];
function openPgn(pgn, p = 0, go = true) { const g = parse(pgn); gi = -1; restore(g, 0); showGame(g, p, go); }
function showGame(g, p = 0, go = true) {
  const my = ++grun; live?.stop(); stopPlay(); G = g; line = []; liveKey = ''; liveLines = null; ply = Math.min(p, g.moves.length);
  const me = R?.rows[gi]?.g === g ? R.rows[gi].c : low(g.h.Black) === low(store.get('user', '')) ? 'b' : 'w'; bd.flipped = me === 'b';
  store.set('open', { pgn: g.pgn, ply });
  if (go) view('review'); render(true);
  if (done(g)) { $('gprog').hidden = true; return; }
  let q = false; $('gprog').hidden = false;
  analyse(g, depth(), () => my === grun, true, (a, b) => { $('gprog').firstElementChild.style.width = 100 * a / b + '%'; if (!q) { q = true; setTimeout(() => { q = false; if (my === grun) render(); }, 120); } })
    .then(ok => { if (ok) { save(g); $('gprog').hidden = true; render(true); } });
}
function goto(p, quiet) {
  if (!G) return; const was = ply + line.length; line = []; ply = Math.max(0, Math.min(G.moves.length, p)); store.set('open', { pgn: G.pgn, ply });
  if (!quiet && ply && ply !== was) sound(G.moves[ply - 1].captured); render(true);
}
const fwd = () => { if (!line.length) goto(ply + 1); };
const bwd = () => { if (line.length) { line.pop(); render(); } else goto(ply - 1, true); };
function play(m) { sound(m.captured); if (!line.length && G.moves[ply]?.lan === m.lan) return goto(ply + 1, true); line.push(m); render(); }
function stopPlay() { clearInterval(playing); playing = 0; $('play').classList.remove('on'); $('play').setAttribute('aria-label', 'Play through the game'); }
function togglePlay() { if (playing) return stopPlay(); if (ply >= G.moves.length) goto(0, true); $('play').classList.add('on'); $('play').setAttribute('aria-label', 'Pause'); playing = setInterval(() => { if (ply >= G.moves.length || line.length) stopPlay(); else fwd(); }, 1100); }
const KEYS = ['br', 'gr', 'm', 'x', 'b'];
function nextKey() { if (!done(G)) return; const l = G.moves.map((_, k) => k + 1).filter(i => KEYS.includes(judge(G, i).kind)); if (l.length) goto(l.find(i => i > ply) ?? l[0]); }
const pvs = {};
function pvHtml(key, from, pre, fen, ucis, head) {
  const ms = sanLine(fen, ucis); pvs[key] = { from, pre, ms };
  return `<div class="pv"><b>${head}</b>${ms.map((m, i) => { const [, t, , , , n] = m.before.split(' '); return `<button data-pv="${key}" data-n="${i + 1}">${t === 'w' ? n + '. ' : i ? '' : n + '… '}${esc(m.san)}</button>`; }).join('')}</div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-pv]'); if (!b) return; const v = pvs[b.dataset.pv]; stopPlay(); ply = v.from; line = [...v.pre, ...v.ms.slice(0, +b.dataset.n)]; sound(line.at(-1).captured); render(); });
const label = (g, i) => { const m = g.moves[i - 1], n = m.before.split(' ')[5]; return `${n}${m.color === 'w' ? '.' : '…'} ${m.san}`; };
const evalNow = () => line.length ? terminal(fenNow()) || (liveLines?.[0] && white(liveLines[0], fenNow().split(' ')[1])) : G.ev[ply];

function render(scroll) {
  if (!G || at !== 'review') return;
  const j = !line.length && ply ? judge(G, ply) : null;
  if (liveKey !== posCmd(G, ply, line)) liveLines = null;
  drawTop(j); drawCoach(); drawGraph(); drawTab(scroll); drawLive();
  $('prev').disabled = $('first').disabled = !ply && !line.length; $('next').disabled = $('last').disabled = ply === G.moves.length || !!line.length; $('key').disabled = !done(G);
}
function drawTop(j = !line.length && ply ? judge(G, ply) : null) {
  bd.set({ fen: fenNow(), last: line.at(-1) || G.moves[ply - 1], kind: j?.kind, best: line.length ? liveLines?.[0]?.p[0] : j && j.loss > 0 && j.kind !== 'book' ? G.ev[ply - 1].p?.[0] : null });
  const e = evalNow(), b = $('bar');
  if (e) { b.classList.toggle('flip', bd.flipped); b.children[0].style.height = win(e) + '%'; const wl = win(e) >= 50; b.children[1].textContent = show(e).replace(/^[+-]/, ''); b.children[1].className = `${wl === bd.flipped ? 'up' : ''} ${wl ? '' : 'inv'}`; b.setAttribute('aria-label', 'Evaluation ' + show(e)); }
  const board = new Chess(fenNow()).board().flat().filter(Boolean), full = { p: 8, n: 2, b: 2, r: 2, q: 1 }, cnt = { w: {}, b: {} }; for (const p of board) cnt[p.color][p.type] = (cnt[p.color][p.type] || 0) + 1;
  const mat = c => Object.keys(full).reduce((a, k) => a + V[k] * (cnt[c][k] || 0), 0);
  for (const [id, c] of [['pTop', bd.flipped ? 'w' : 'b'], ['pBot', bd.flipped ? 'b' : 'w']]) {
    const o = c === 'w' ? 'b' : 'w', n = c === 'w' ? G.h.White : G.h.Black, el = c === 'w' ? G.h.WhiteElo : G.h.BlackElo, d = mat(c) - mat(o);
    const took = Object.keys(full).map(k => `<i style="background-image:url(pieces/${o}${k}.svg)"></i>`.repeat(Math.max(0, full[k] - (cnt[o][k] || 0)))).join('');
    let t = null; if (look.clock) for (let i = ply; i > 0; i--) if (G.moves[i - 1].color === c && G.clk[i] != null) { t = G.clk[i]; break; } if (look.clock && t == null && G.clk.length && G.base) t = G.base;
    html(id, `<b>${esc(n || (c === 'w' ? 'White' : 'Black'))}</b>${el && el !== '?' ? `<span class="soft">${esc(el)}</span>` : ''}<span class="cp">${took}${d > 0 ? `<em>+${d}</em>` : ''}</span>${t != null ? `<span class="ck2">${clock(t)}</span>` : ''}`);
  }
  const h = G.h, rows = R?.rows.length && gi >= 0;
  html('ghead', `<b>${esc(h.White || 'White')} ${esc((h.Result || '').replace('1/2-1/2', '½–½').replace('-', '–'))} ${esc(h.Black || 'Black')}</b><span class="soft">${esc([G.opening, day(h.Date) || (h.Date || '').slice(0, 4), done(G) ? '' : 'reviewing…'].filter(Boolean).join(', '))}</span>`);
  $('gprev').style.visibility = $('gnext').style.visibility = rows ? '' : 'hidden'; if (rows) { $('gprev').disabled = gi <= 0; $('gnext').disabled = gi >= R.rows.length - 1; }
}
function drawCoach() {
  let t; const e = evalNow();
  if (failed) t = `<h2>Engine problem</h2><p>${esc(failed)}. Reload the page, or try an up-to-date browser.</p>`;
  else if (line.length) t = `<h2>Your own line<span>${show(e) || '…'}</span></h2><p>${line.map(m => esc(m.san)).join(' ')}</p><p style="margin-top:10px"><button id="ret">Back to the game</button></p>`;
  else if (!ply) t = `<h2>${esc(G.opening || 'Starting position')}</h2><p class="soft">Press play, step through the moves, or jump straight to the key moments. You can move the pieces to try your own ideas.</p>`;
  else {
    const j = judge(G, ply), m = G.moves[ply - 1];
    if (!j) t = `<h2>${esc(label(G, ply))}</h2><p class="soft">Stockfish hasn't reached this move yet…</p>`;
    else {
      const a = G.ev[ply - 1], b = G.ev[ply], s = m.color === 'w', who = s ? 'White' : 'Black', pc = x => Math.round(s ? win(x) : 100 - win(x)) + '%', err = ERR.includes(j.kind);
      t = `<h2>${chip(j.kind)}${esc(label(G, ply))}<span>${show(b)}</span></h2><p>`;
      if (b.t) t += 'Checkmate.';
      else if (j.kind === 'book') t += `Book move${G.opening ? `. This is the ${esc(G.opening)}` : ''}.`;
      else if (j.kind === 'br') t += 'Brilliant. It gives up material, and it works.';
      else if (j.kind === 'gr') t += `Great find. This is the only move that keeps ${who}'s position this good; the next best was ${show(a.s)}.`;
      else if (j.kind === 'best') t += 'The best move. Stockfish would play this too.';
      else if (err) t += `<b>${KIND[j.kind][0]}.</b> ${esc(why(G, ply).t)} ${who}'s winning chances went from ${pc(a)} to ${pc(b)}.`;
      else t += j.kind === 'ex' ? 'Excellent. Practically as good as the best move.' : 'Good, though there was something slightly better.';
      if (look.clock && G.spent[ply] != null && err && (G.spent[ply] < 2 || G.spent[ply] > G.base * .15)) t += ` Played in ${G.spent[ply] < 10 ? G.spent[ply].toFixed(1) : Math.round(G.spent[ply])} seconds.`;
      t += '</p>'; if (j.loss > 0 && !b.t && j.kind !== 'book') t += pvHtml('best', ply - 1, [], G.fens[ply - 1], a.p?.slice(0, 5), 'Better');
      if (err && b.p) t += pvHtml('pun', ply, [], G.fens[ply], b.p.slice(0, 5), 'Reply');
    }
  }
  html('coach', t); if ($('ret')) $('ret').onclick = () => goto(ply, true);
}
function drawGraph() {
  if (!G || at !== 'review') return;
  const el = $('graph'), W = el.clientWidth || 400, H = 88, n = G.moves.length, X = i => i / n * W, Y = e => H - win(e) / 100 * H, pts = G.ev.map((e, i) => e && [X(i), Y(e)]).filter(Boolean);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.innerHTML = (pts.length > 1 ? `<path fill="#f7f5ee" d="M${pts[0][0]} ${H}${pts.map(p => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}L${pts.at(-1)[0]} ${H}Z"/>` : '') +
    `<line x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8a9a9b" stroke-dasharray="3 4"/><line x1="${X(ply)}" x2="${X(ply)}" y2="${H}" stroke="#ff6a43" stroke-width="3"/>` +
    G.moves.map((_, k) => { const j = judge(G, k + 1); return j && KEYS.includes(j.kind) ? `<circle cx="${Math.max(6, Math.min(W - 6, X(k + 1)))}" cy="${Math.max(7, Math.min(H - 7, Y(G.ev[k + 1])))}" r="5" fill="${KIND[j.kind][3]}" stroke="#fff" stroke-width="1.5"/>` : ''; }).join('');
}
$('graph').onclick = e => { const r = $('graph').getBoundingClientRect(); goto(Math.round((e.clientX - r.left) / r.width * G.moves.length)); };
function drawTab(scroll) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.t === tab);
  const el = $('tab');
  if (tab === 'moves') {
    let h = '<div class="mv">';
    G.moves.forEach((m, k) => {
      const i = k + 1, n = m.before.split(' ')[5], j = judge(G, i); if (m.color === 'w') h += `<span>${n}.</span>`; else if (!k) h += `<span>${n}.</span><i></i>`;
      h += `<button data-p="${i}" class="${i === ply ? 'on' : ''}">${esc(m.san)}${j ? chip(j.kind) : ''}${look.clock && G.spent[i] != null ? `<small>${G.spent[i] < 10 ? G.spent[i].toFixed(1) : Math.round(G.spent[i])}s</small>` : ''}</button>`;
    });
    const y = el.scrollTop; el.innerHTML = h + '</div>'; el.scrollTop = y;
    const on = el.querySelector('.on'); if (scroll) el.scrollTop = on ? on.offsetTop - el.offsetTop - el.clientHeight / 2 + 18 : 0;
  } else if (tab === 'sum') {
    if (!done(G)) { el.innerHTML = '<p class="soft">Ready when the review finishes.</p>'; return; }
    const c = { w: {}, b: {} }; G.moves.forEach((m, k) => (c[m.color][judge(G, k + 1).kind] ||= []).push(k + 1));
    el.innerHTML = `<div class="cnt"><span></span><b class="n">White</b><b class="n">Black</b><span>Accuracy</span><b class="n big2">${pct(accuracy(G, 'w'))}</b><b class="n big2">${pct(accuracy(G, 'b'))}</b>` +
      Object.keys(KIND).map(k => `<span>${chip(k)}${KIND[k][1]}</span>` + ['w', 'b'].map(x => c[x][k] ? `<button data-j="${c[x][k]}" aria-label="${plural(c[x][k].length, KIND[k][0])}, show next">${c[x][k].length}</button>` : '<span class="n z">0</span>').join('')).join('') + '</div><p style="margin-top:12px"><button id="copy">Copy PGN with ratings</button></p>';
    $('copy').onclick = copyPgn;
  } else if (!el.querySelector('#lines')) el.innerHTML = '<div id="lines"></div>';
}
$('tab').onclick = e => { const p = e.target.closest('[data-p]')?.dataset.p, j = e.target.closest('[data-j]')?.dataset.j?.split(',').map(Number); if (p) goto(+p); else if (j) goto(j.find(i => i > ply) ?? j[0]); };
document.querySelector('.tabs').onclick = e => { const t = e.target.dataset.t; if (t) { tab = t; $('tab').innerHTML = ''; drawTab(true); drawLive(); } };
function drawLive() {
  const box = $('lines'), want = done(G) && at === 'review' && (tab === 'eng' || line.length);
  if (!want) { if (liveKey) live?.stop(); liveKey = ''; if (box) box.innerHTML = '<p class="soft">Starts when the review finishes.</p>'; return; }
  const fen = fenNow(), pos = posCmd(G, ply, line);
  if (terminal(fen)) { live?.stop(); liveKey = ''; if (box) box.innerHTML = '<p class="soft">The game is over here.</p>'; return; }
  const paint = () => {
    const box = $('lines'); if (!box) return; const turn = fen.split(' ')[1], pre = [...line], from = ply;
    box.innerHTML = liveLines ? liveLines.filter(Boolean).map((l, i) => pvHtml('l' + i, from, pre, fen, l.p.slice(0, 8), show(white(l, turn)))).join('') + `<p class="soft" style="margin-top:8px">Depth ${liveLines[0]?.d ?? ''}. Click a move to play it out.</p>` : '<p class="soft">Thinking…</p>';
  };
  if (pos === liveKey) return paint();
  liveKey = pos; liveLines = null; paint(); live ||= new Engine(m => onEngineFail.call('Stockfish could not start: ' + m)); let t = 0;
  const upd = (l, force) => { if (liveKey !== pos || (!force && Date.now() - t < 250)) return; t = Date.now(); liveLines = l.map(x => ({ ...x })); paint(); if (line.length) { drawTop(null); if ($('coach').querySelector('h2 span')) $('coach').querySelector('h2 span').textContent = show(evalNow()); } };
  live.search(pos, 'depth 22 movetime 10000', 3, l => upd(l)).then(l => l && upd(l, true));
}
async function copyPgn() {
  let o = Object.entries(G.h).map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n';
  G.moves.forEach((m, k) => { const j = judge(G, k + 1), e = G.ev[k + 1], n = m.before.split(' ')[5]; o += (m.color === 'w' ? n + '. ' : n + '... ') + m.san + (j ? KIND[j.kind][4] : '') + (e && e.t == null ? ` { [%eval ${e.m != null ? '#' + e.m : (e.c / 100).toFixed(2)}] }` : '') + ' '; });
  try { await navigator.clipboard.writeText(o + (G.h.Result || '*')); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Copy was blocked'; }
}
$('first').onclick = () => goto(0, true); $('prev').onclick = bwd; $('next').onclick = fwd; $('last').onclick = () => goto(G.moves.length); $('play').onclick = togglePlay; $('key').onclick = nextKey;
$('gprev').onclick = () => showGame(R.rows[--gi].g); $('gnext').onclick = () => showGame(R.rows[++gi].g);
addEventListener('keydown', e => {
  if (at !== 'review' || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ' && e.target.tagName === 'BUTTON') return;
  const f = { ArrowLeft: bwd, ArrowRight: fwd, Home: () => goto(0, true), End: () => goto(G.moves.length), ' ': togglePlay, n: nextKey, f: () => { bd.set({ ...bd.o, flipped: !bd.flipped }); render(); } }[e.key];
  if (f) { e.preventDefault(); f(); }
});
new ResizeObserver(() => { drawGraph(); }).observe($('graph'));
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (at === 'report' && R?.rows.length) drawReport(); }, 200); });

/* ---------- practice ---------- */
const DAY = 864e5, GAP = [1, 3, 7, 21, 60];
const puzzle = e => ({ who: R.who, id: e.g.id + ':' + e.i, fen: e.g.fens[e.i - 1], last: e.i > 1 ? { from: e.g.moves[e.i - 2].from, to: e.g.moves[e.i - 2].to } : null, san: label(e.g, e.i), lan: e.g.moves[e.i - 1].lan, ev: e.g.ev[e.i - 1], kind: e.kind, why: e.why, vs: e.vs, loss: Math.round(e.loss), date: e.g.h.Date });
// Practice follows whoever the latest report is about
const mine = () => { const w = store.get('report', null)?.who; return store.get('puz', []).filter(p => !p.who || p.who === w); };
const stats = () => store.get('pst', {}); // id: {n: solved in a row, d: next due, t: tries, r: right first time}
function due() { const s = stats(), now = Date.now(); return mine().filter(p => !s[p.id]?.n || s[p.id].d <= now); }
function badge() { const n = due().length; $('due').hidden = !n; $('due').textContent = n > 99 ? '99+' : n; }
let P = null, pb = null, pfilter = 'all';
function startPractice(list) { P = { who: R?.who || store.get('report', null)?.who, list: [...list].sort((a, b) => b.loss - a.loss), k: 0, right: 0, seen: 0 }; fresh(); }
function fresh() { Object.assign(P, { state: 'ask', msg: '', wrong: 0, after: null }); }
function showPractice() {
  const all = mine(), s = stats();
  if (!all.length) { $('practice').innerHTML = '<h1>Practice</h1><div class="empty" style="margin-top:20px"><i style="background-image:url(pieces/wq.svg)"></i><h2>Nothing to practise yet</h2><p>Review some of your games. Every mistake and blunder becomes a position for you to solve here.</p><a class="btn main" href="#home">Find my games</a></div>'; return; }
  const d = due().filter(p => pfilter === 'all' || p.why === pfilter), kinds = [...new Set(all.map(p => p.why))];
  if (!P && d.length) startPractice(d);
  const solved = all.filter(p => s[p.id]?.n).length, tried = all.map(p => s[p.id]).filter(Boolean), first = tried.filter(x => x.r).length;
  $('practice').innerHTML = `<h1>Practice</h1><p class="soft">Positions from your own games where you went wrong. Solve one and it comes back a few days later, to check it stuck.</p>
  <div class="filt" style="margin:16px 0 0"><div class="seg" style="flex-wrap:wrap">${[['all', 'All'], ...kinds.map(k => [k, WHY[k]])].map(([k, n]) => `<button data-k="${k}" aria-pressed="${pfilter === k}">${n}</button>`).join('')}</div></div>
  <div class="pz"><div><div id="pboard"></div></div><div class="side"><div class="card" id="pcard"></div>
  <div class="st"><div><b>${due().length}</b><span>to do now</span></div><div><b>${solved}</b><span>solved of ${all.length}</span></div><div><b>${tried.length ? Math.round(100 * first / tried.length) + '%' : '–'}</b><span>right first try</span></div></div></div></div>`;
  $('practice').querySelector('.filt').onclick = e => { const k = e.target.dataset.k; if (k) { pfilter = k; P = null; showPractice(); } };
  pb = new Board($('pboard'), { onMove: attempt, label: 'Practice board' }); drawPuzzle();
}
function drawPuzzle() {
  const c = $('pcard'); if (!c) return;
  if (!P || P.k >= P.list.length) {
    pb.set({ fen: P?.list.at(-1)?.fen || hero.fens[0], locked: true });
    c.innerHTML = `<h2>${P?.seen ? `${P.right} of ${P.seen} right first time` : 'All done for now'}</h2><p>Solved positions come back when they're due. Review more games to add new ones.</p><div class="row"><a class="btn main" href="#home">Review more games</a></div>`; P = P?.k >= P?.list.length ? null : P; return;
  }
  const p = P.list[P.k], over = P.state !== 'ask' && P.state !== 'wait', turn = p.fen.split(' ')[1];
  pb.set({ fen: P.after?.fen || p.fen, last: P.after?.m || p.last, flipped: turn === 'b', best: over && P.state === 'shown' ? p.ev.p[0] : null, kind: P.state === 'ok' ? 'best' : null, locked: P.state !== 'ask' });
  c.innerHTML = `<p class="soft">Position ${P.k + 1} of ${P.list.length}</p><h2>${{ ask: `${turn === 'w' ? 'White' : 'Black'} to play. Find a better move.`, wait: 'Checking…', ok: '<span class="ok">Correct</span>', shown: 'The answer' }[P.state]}</h2>
    <p>${P.msg ? P.msg : `Against ${esc(p.vs)} you played <b>${esc(p.san)}</b> ${chip(p.kind)}`}</p>${over ? pvHtml2(p) : ''}
    <div class="row">${over ? '<button class="main" id="pnext">Next position</button>' : `<button id="phint" ${P.hint ? 'disabled' : ''}>Hint</button><button id="pshow">Show answer</button>`}</div>`;
  if ($('phint')) $('phint').onclick = () => { P.hint = true; P.wrong++; const m = sanLine(p.fen, p.ev.p.slice(0, 1))[0]; P.msg = `${{ hung: 'One of your pieces is in danger.', free: 'Something can be taken for free.', mate: 'Your king is in danger.', nomate: 'There is a forced mate.', tac: 'Your opponent is threatening a tactic.', mtac: 'There is a tactic that wins material.', king: 'Think about king safety.', pawn: 'Count the pawns.', deep: 'Look for the most active move.' }[p.why]} Try moving the piece on <b>${m?.from}</b>.`; drawPuzzle(); };
  if ($('pshow')) $('pshow').onclick = () => { score(p, false); P.state = 'shown'; P.msg = `You played <b>${esc(p.san)}</b> ${chip(p.kind)} in the game.`; drawPuzzle(); };
  if ($('pnext')) { $('pnext').onclick = () => { P.k++; P.hint = false; fresh(); drawPuzzle(); }; $('pnext').focus({ preventScroll: true }); }
}
const pvHtml2 = p => `<p style="margin-top:8px"><b>Best line:</b> ${sanLine(p.fen, p.ev.p.slice(0, 6)).map(m => { const [, t, , , , n] = m.before.split(' '); return (t === 'w' ? n + '. ' : '') + esc(m.san); }).join(' ')}</p>`;
function score(p, ok) {
  const s = stats(), x = s[p.id] || { n: 0, t: 0, r: ok && !P.wrong }; P.seen++; if (ok && !P.wrong) P.right++;
  x.t++; x.n = ok ? x.n + 1 : 0; x.d = Date.now() + (ok ? GAP[Math.min(x.n - 1, 4)] * DAY : 0); s[p.id] = x; store.set('pst', s); badge();
}
async function attempt(m) {
  const me = P, p = P.list[P.k], s = m.color === 'w' ? 1 : -1; sound(m.captured);
  const right = t => { P.after = { fen: m.after, m }; score(p, true); P.state = 'ok'; P.msg = t; drawPuzzle(); };
  if (m.lan === p.ev.p[0]) return right(`<b>${esc(m.san)}</b> is the best move.`);
  if (m.lan === p.lan) { P.msg = `<span class="no">That's what you played in the game.</span> Try something else.`; P.wrong++; return drawPuzzle(); }
  P.state = 'wait'; P.msg = `Checking ${esc(m.san)}.`; P.after = { fen: m.after, m }; drawPuzzle();
  let e = terminal(m.after);
  if (!e) { live ||= new Engine(x => onEngineFail.call('Stockfish could not start: ' + x)); const r = await live.search('fen ' + m.after, 'depth 14 movetime 4000'); if (P !== me || P.list[P.k] !== p || P.state !== 'wait') return; e = r?.[0] && white(r[0], m.after.split(' ')[1]); }
  P.after = null; P.state = 'ask';
  if (!e) { P.msg = 'That check was interrupted. Try again.'; return drawPuzzle(); }
  if (s * (win(p.ev) - win(e)) < 5) return right(`<b>${esc(m.san)}</b> works too (${show(e)}).`);
  P.wrong++; P.msg = `<span class="no"><b>${esc(m.san)}</b> isn't it.</span> Stockfish gives ${show(e)} after that. Try again.`; drawPuzzle();
}

/* ---------- PGN import ---------- */
$('open').onclick = () => { $('err').textContent = ''; $('dpgn').showModal(); };
function take(text) {
  const l = split(text); if (!l.length) { $('err').textContent = 'Paste a game or choose a file first.'; return; }
  if (l.length === 1) { try { openPgn(l[0]); $('dpgn').close(); } catch (e) { $('err').textContent = /not supported|No moves/.test(e.message) ? e.message : "That game couldn't be read. Check that the whole PGN was copied."; } return; }
  const names = {}; for (const p of l) { const h = headersOf(p); for (const n of [h.White, h.Black]) if (n) names[low(n)] = (names[low(n)] || 0) + 1; }
  const u = low($('user').value), who = names[u] ? u : Object.entries(names).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  $('dpgn').close(); const my = ++rrun; R = { who, name: who, where: '', n: l.length, rows: [], skipped: 0, pic: '' }; say(''); view('report'); run(l.slice(0, 50), my);
}
$('load').onclick = () => take($('pgn').value);
$('file').onchange = async e => { if (e.target.files.length) take((await Promise.all([...e.target.files].map(f => f.text()))).join('\n\n')); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) { if (!$('dpgn').open) $('open').click(); take((await Promise.all(f.map(x => x.text()))).join('\n\n')); } });

/* ---------- start ---------- */
await openingsReady; badge();
{
  const q = new URLSearchParams(location.search), u = q.get('u')?.slice(0, 40), saved = store.get('report', null);
  if (u && low(u) !== saved?.who) { $('user').value = u; for (const r of document.getElementsByName('site')) r.checked = r.value === (q.get('s') === 'l' ? 'l' : 'c'); search(u, site(), +$('count').value, $('tc').value); }
  else view(location.hash.slice(1) || 'home', false);
}
