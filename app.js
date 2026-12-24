import { Chess } from './chess.js';
import { $, esc, store, SAMPLE, START, Engine, openingsReady, win, show, moveAcc, white, KIND, ERR, chip, V, judge, accuracy, split, headersOf, parse, terminal, done, posCmd, restore, save, analyse, sanLine, WHY, why, onEngineFail, trim } from './core.js?v=15';
import { profile, choose } from './level.js?v=15';
import { Board } from './board.js?v=15';

const root = document.documentElement;
const html = (id, h) => { $(id).innerHTML = h; };
const avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const pct = x => x == null ? '–' : x.toFixed(1);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const low = s => (s || '').toLowerCase();
const day = s => { const m = (s || '').match(/^(\d{4})\.(\d\d)\.(\d\d)$/); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
const clock = s => s == null ? '' : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${s < 20 ? (s % 60).toFixed(1).padStart(4, '0') : String(Math.floor(s % 60)).padStart(2, '0')}`;
const depth = () => +$('depth').value || 12;

/* ---------- look, sound, tooltip ---------- */
const look = { theme: root.dataset.theme, board: 'green', v: 2, sound: true, arrow: true, clock: false, clockAsk: true, ...(l => l.v === 2 || l.board !== 'petrol' ? l : { ...l, board: 'green' })(store.get('look', {})), v: 2 };
const applyLook = () => { root.dataset.theme = look.theme; root.dataset.board = look.board; store.set('look', look); };
const BOARDS = { green: ['Green', '#ececd8', '#6c955a'], petrol: ['Petrol', '#e9e6d8', '#4f8790'], rose: ['Rose', '#f4e3dd', '#b9606a'], slate: ['Slate', '#dfe3ea', '#74839c'], wood: ['Wood', '#efd9b4', '#b07d4f'] };
function drawSettings() {
  html('sBoard', Object.entries(BOARDS).map(([k, [n, a, b]]) => `<button data-b="${k}" aria-label="${n}" aria-pressed="${look.board === k}"><i style="background:conic-gradient(${a} 25%,${b} 0 50%,${a} 0 75%,${b} 0)"></i></button>`).join(''));
  for (const r of document.getElementsByName('th')) r.checked = r.value === look.theme;
  $('sSound').checked = look.sound; $('sClock').checked = look.clock; $('sArrow').checked = look.arrow;
}
$('gear').onclick = () => { drawSettings(); $('dset').showModal(); };
$('sTheme').onchange = e => { look.theme = e.target.value; applyLook(); };
$('sBoard').onclick = e => { const b = e.target.closest('[data-b]')?.dataset.b; if (b) { look.board = b; applyLook(); drawSettings(); } };
$('sSound').onchange = e => { look.sound = e.target.checked; applyLook(); };
// Clock analysis is an optional extra: off until someone turns it on
function setClock(on) { look.clock = on; applyLook(); if (at === 'insights') drawReport(); if (at === 'review') render(true); }
$('sClock').onchange = e => setClock(e.target.checked);
$('sArrow').onchange = e => { look.arrow = e.target.checked; applyLook(); if (at === 'review') render(); };
let sure = false;
$('wipe').onclick = () => {
  if (!sure) { sure = true; $('wipe').textContent = 'Press again to delete everything'; setTimeout(() => { sure = false; $('wipe').textContent = 'Delete my saved games and practice'; }, 4000); return; }
  for (const k of ['games', 'report', 'open', 'puz', 'pst', 'user']) { try { localStorage.removeItem('cg.' + k); } catch { /* nothing stored */ } }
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
const VIEWS = ['home', 'games', 'review', 'analyse', 'finish', 'practice', 'insights'];
let at = '';
function view(v, push = true) {
  if (v === 'report') v = 'insights'; // links from the previous version
  if (!VIEWS.includes(v)) v = 'home';
  if (push && location.hash !== '#' + v) { location.hash = v; return; } // hashchange calls back
  const moved = at !== v; at = v; tip.hidden = true;
  for (const x of VIEWS) $(x).hidden = x !== v;
  $('foot').hidden = v === 'review' || v === 'analyse' || v === 'finish';
  for (const a of document.querySelectorAll('.nav nav a')) a.toggleAttribute('aria-current', a.hash === '#' + (v === 'review' || v === 'finish' ? 'games' : v));
  if (v !== 'review') { stopPlay(); if (moved) live?.stop(); liveKey = ''; }
  if (v !== 'review' && mode === 'load' && G) { grun++; mode = 'left'; trim(); } // stop a review that was left unfinished
  if (v !== 'analyse') abKey = '';
  if (moved) scrollTo(0, 0);
  document.title = { home: '', games: 'Games - ', review: '', analyse: 'Analysis board - ', finish: 'Play it out - ', practice: 'Practice - ', insights: 'Insights - ' }[v] + 'Chess game review';
  if (v !== 'home') heroStop();
  paint();
  if (v === 'review' && mode === 'left') return showGame(G, me);
  if (v === 'review') { if (!G) { const o = store.get('open', null); openPgn(o?.pgn || SAMPLE, false); } else render(true); }
  if (v === 'insights') showReport();
  if (v === 'practice') showPractice();
  if (v === 'analyse') abDraw();
  if (v === 'finish') { if (O) oDraw(); else view(G ? 'review' : 'home'); }
}
addEventListener('hashchange', () => view(location.hash.slice(1), false));

/* ---------- home: find a player, pick a game ---------- */
const DEF = {
  br: 'A sacrifice that works', gr: 'The only move that holds the position', best: "Stockfish's first choice", ex: 'Practically as good as the best move', good: 'Fine, but something was slightly better',
  book: 'Known opening theory', i: 'Gives away a little', m: 'Costs a real part of your chances', x: 'Your opponent slipped and you let them off', b: 'Throws away a big part of the position',
};
const hero = parse(SAMPLE), hb = new Board($('hboard'), { label: "Morphy's Opera Game, playing through" });
const HK = 'book book book book book book book i best best best i best good good best best i br best best i gr ex br best gr i best best br best best'.split(' ');
let hp = 31, ht = 0;
function heroDraw() { const m = hero.moves[hp - 1]; hb.set({ fen: hero.fens[hp], last: m, kind: HK[hp - 1], locked: true }); }
function heroStart() { clearTimeout(ht); heroDraw(); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return; const step = () => { hp = hp >= 33 ? 18 : hp + 1; heroDraw(); ht = setTimeout(step, hp === 33 ? 5000 : hp === 31 ? 3200 : 1700); }; ht = setTimeout(step, 3200); }
function heroStop() { clearTimeout(ht); }
const site = () => document.querySelector('[name=site]:checked').value;
let S = null, srun = 0, sp = 'all', fr = 'all', fc = 'all', fq = ''; // S: the player whose games are listed
const gkey = h => [low(h.White), low(h.Black), h.UTCDate || h.Date, h.UTCTime || h.StartTime || ''].join('|');
const paint = () => { if (at === 'home') drawHome(); else if (at === 'games') drawGames(); };
const reviewed = () => new Map(store.get('games', []).filter(x => x.v === 2).map(x => [gkey(headersOf(x.pgn)), x]));
const SP = { Bullet: '<path d="M4 16l9-9c2-2 5-3 7-3 0 2-1 5-3 7l-9 9zM4 16l4 4M11 9l4 4"/>', Blitz: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>', Rapid: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>', Classical: '<path d="M6 3h12M6 21h12M7 3c0 6 10 12 10 18M17 3c0 6-10 12-10 18"/>', Daily: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1M12 20v1M3 12h1M20 12h1M5.600 5.600l.8.8M17.600 17.600l.8.8M5.600 18.400l.8-.8M17.600 6.400l.8-.8"/>' };
const colourOf = h => low(h.Black) === low(S.name) ? 'b' : 'w', dateOf = h => h.EndDate || h.UTCDate || h.Date, resKey = r => r === 1 ? 'w' : r === 0 ? 'l' : 'd';
// How the game ended, when the site says so
const howOf = (h, p) => { const t = h.Termination || '', m = t.match(/(?:won|drawn) (.+)$/i); return m ? m[1].replace(/^by /, '').replace(/^on time$/, 'on time') : /time forfeit/i.test(t) ? 'on time' : /#\s*(\{[^}]*\}\s*)?[\d/-]+\s*$/.test(p) ? 'checkmate' : ''; };
function mini(fen, last, flip) {
  const at = (f, r) => `left:${(flip ? 7 - f : f) * 12.5}%;top:${(flip ? r : 7 - r) * 12.5}%`; let o = '';
  if (last) for (const s of [last.from, last.to]) o += `<u style="${at(s.charCodeAt(0) - 97, s[1] - 1)}"></u>`;
  fen.split(' ')[0].split('/').forEach((row, y) => { let f = 0; for (const c of row) { if (+c) { f += +c; continue; } o += `<i style="${at(f, 7 - y)};background-image:url(pieces/${c < 'a' ? 'w' : 'b'}${c.toLowerCase()}.svg)"></i>`; f++; } });
  return o;
}
// The final position, move count and your standout moves are worked out when a row first scrolls into view.
function rowMore(i, el) {
  const h = S.hs[i], c = colourOf(h), rv = reviews.get(gkey(h)), key = rv ? rv.depth : 0; let x = (S.fin ||= [])[i];
  if (!x || x.key !== key) {
    try {
      const g = parse(S.pgns[i]); x = { key, pic: mini(g.fens.at(-1), g.moves.at(-1), c === 'b'), n: Math.ceil(g.moves.length / 2), k: '' };
      if (rv && rv.ev.length === g.fens.length) { g.ev = rv.ev; const t = {}; g.moves.forEach((m, k) => { if (m.color === c) { const j = judge(g, k + 1); if (j) t[j.kind] = (t[j.kind] || 0) + 1; } }); x.k = ['br', 'gr', 'm', 'x', 'b'].filter(k => t[k]).map(k => `<span title="${KIND[k][1]}">${chip(k)}${t[k]}</span>`).join(''); }
    } catch { x = { key, pic: '', n: 0, k: '' }; }
    S.fin[i] = x;
  }
  el.querySelector('.mini').innerHTML = x.pic; el.querySelector('.mvn').textContent = x.n ? plural(x.n, 'move') : ''; el.querySelector('.kc').innerHTML = x.k;
}
let reviews = new Map();
const seen = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { seen.unobserve(e.target); if (S && S.hs[e.target.dataset.g]) rowMore(+e.target.dataset.g, e.target); } }, { rootMargin: '300px' });
const watchRows = id => { seen.disconnect(); for (const b of $(id).querySelectorAll('[data-g]')) seen.observe(b); };
const ring = a => `<span class="ring" title="Your accuracy"><svg viewBox="0 0 60 60"><circle class="bg" cx="30" cy="30" r="26"/><circle class="fg" cx="30" cy="30" r="26" pathLength="100" stroke-dasharray="${a} 100"/></svg>${pct(a)}</span>`;
function gameRow(h, i, sp) {
  const c = colourOf(h), op = c === 'w' ? 'Black' : 'White', r = resOf(h, c), rv = reviews.get(gkey(h)), how = howOf(h, S.pgns[i]);
  return `<button data-g="${i}" class="${rv ? 'rvd' : ''}"><span class="mini"></span><span class="gi"><span class="t1"><em class="res ${resKey(r)}">${r === 1 ? 'Win' : r === 0 ? 'Loss' : r == null ? '–' : 'Draw'}</em><b>${esc(h[op] || '?')}</b>${h[op + 'Elo'] ? `<span class="soft">${esc(h[op + 'Elo'])}</span>` : ''}</span><span class="op">${esc(openName(h))}</span><span class="t3"><span><i class="sq2 ${c}"></i>${c === 'w' ? 'White' : 'Black'}</span>${sp ? `<span><svg viewBox="0 0 24 24" aria-hidden="true">${SP[sp] || ''}</svg>${sp}</span>` : ''}<span>${esc(day(dateOf(h)).replace(/,? \d{4}$/, ''))}</span><span class="mvn"></span>${how ? `<span class="mvn2">${esc(how[0].toUpperCase() + how.slice(1))}</span>` : ''}</span></span><span class="kc"></span>${rv && rv[c] != null ? ring(rv[c]) : ''}<span class="go">${rv ? 'Open' : 'Review'}</span></button>`;
}
// Record, form, accuracy and rating over the games loaded so far
function gameStats() {
  const l = S.hs.map((h, i) => ({ h, c: colourOf(h), sp: speed({ h }) })).map(x => ({ ...x, r: resOf(x.h, x.c) })), n = { w: 0, d: 0, l: 0 }; for (const x of l) if (x.r != null) n[resKey(x.r)]++;
  const acc = l.map(x => reviews.get(gkey(x.h))?.[x.c]).filter(a => a != null), by = {}; for (const x of l) { const e = +x.h[x.c === 'w' ? 'WhiteElo' : 'BlackElo']; if (e) (by[x.sp] ||= []).unshift(e); }
  const [sp2, e] = Object.entries(by).sort((a, b) => b[1].length - a[1].length)[0] || [], lo = e && Math.min(...e), hi = e && Math.max(...e), dif = e && e.at(-1) - e[0];
  return `<div class="gst"><div><p>Last ${plural(l.length, 'game')}</p><b>${n.w}<small>won</small> ${n.d}<small>drawn</small> ${n.l}<small>lost</small></b><div class="wdl">${['w', 'd', 'l'].map(k => n[k] ? `<i class="${k}" style="flex:${n[k]}"></i>` : '').join('')}</div></div>
    <div><p>Recent form, newest first</p><div class="form">${l.filter(x => x.r != null).slice(0, 10).map(x => { const k = resKey(x.r); return `<i class="${k}">${k.toUpperCase()}</i>`; }).join('')}</div></div>
    <div><p>Your accuracy</p><b>${acc.length ? pct(avg(acc)) + `<small>in ${acc.length} reviewed</small>` : '–<small>review a game</small>'}</b></div>
    ${e ? `<div><p>${esc(sp2 || 'Game')} rating</p><b>${e.at(-1)}${dif ? `<small class="${dif > 0 ? 'up' : 'dn'}">${dif > 0 ? '+' : '−'}${Math.abs(dif)}</small>` : ''}</b>${e.length > 2 && hi > lo ? `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M${e.map((v, i) => `${(i / (e.length - 1) * 100).toFixed(1)} ${(27 - (v - lo) / (hi - lo) * 24).toFixed(1)}`).join('L')}"/></svg>` : ''}</div>` : ''}</div>`;
}
function drawHome() {
  heroStart(); $('recent').hidden = !S; if (!S) return;
  reviews = reviewed(); const l = S.pgns.slice(0, 3).map((p, i) => { const h = S.hs[i] ||= headersOf(p); return gameRow(h, i, speed({ h })); }).join('');
  html('recent', `<div class="rh"><h2>${esc(S.name)}'s latest games</h2><a class="btn" href="#games">See all games</a></div><div class="gl2">${l || `<p class="soft pad">${S.busy ? 'Finding your games…' : esc(S.msg || 'No games found.')}</p>`}</div>`); watchRows('recent');
}
function drawGames() {
  $('phead').hidden = $('nog').hidden = false; $(S ? 'nog' : 'phead').hidden = true;
  if (!S) { $('filters').hidden = $('gbusy').hidden = $('more').hidden = true; html('glist', ''); $('gmsg').textContent = ''; return; }
  reviews = reviewed(); S.pgns.forEach((p, i) => { S.hs[i] ||= headersOf(p); });
  html('phead', `<div class="who">${S.pic ? `<img class="av" alt="" src="${esc(S.pic)}">` : `<div class="av">${esc((S.name || '?')[0].toUpperCase())}</div>`}<div class="grow"><h1>${esc(S.name)}</h1><p class="soft">${S.where === 'c' ? 'Chess.com' : S.where === 'l' ? 'Lichess' : 'From your file'}</p></div><button id="swap">Change player</button></div>${S.pgns.length ? gameStats() : ''}`);
  $('swap').onclick = () => { location.hash = 'home'; view('home', false); $('user').focus(); $('user').select(); };
  const l = S.pgns.map((p, i) => { const h = S.hs[i] ||= headersOf(p); return { h, i, sp: speed({ h }) }; }).filter(x => { const c = low(x.h.Black) === low(S.name) ? 'b' : 'w'; return (sp === 'all' || x.sp === sp) && (fc === 'all' || c === fc) && (fr === 'all' || resOf(x.h, c) === +fr) && (!fq || low(c === 'w' ? x.h.Black : x.h.White).includes(low(fq)) || low(openName(x.h)).includes(low(fq))); }), kinds = [...new Set(S.hs.map(h => speed({ h })).filter(Boolean))];
  html('fsp', `<option value="all">All speeds</option>${kinds.map(k => `<option ${sp === k ? 'selected' : ''}>${k}</option>`).join('')}`); $('filters').hidden = !S.pgns.length;
  const mon = []; for (const x of l) { const m = (dateOf(x.h) || '').slice(0, 7); if (mon.at(-1)?.m !== m) mon.push({ m, l: [] }); mon.at(-1).l.push(x); }
  const title = m => /^\d{4}\.\d\d$/.test(m) ? new Date(+m.slice(0, 4), m.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'Undated';
  html('glist', mon.map(({ m, l }) => `<div class="mon"><h2>${title(m)}</h2><span>${plural(l.length, 'game')}</span></div>${l.map(({ h, i, sp }) => gameRow(h, i, sp)).join('')}`).join('') || (S.busy ? '' : `<p class="soft pad">${S.pgns.length ? 'No games match those filters.' : ''}</p>`));
  $('gbusy').hidden = !S.busy; $('more').hidden = S.busy || S.end || !S.where; $('gmsg').textContent = S.msg || ''; watchRows('glist');
}
const resOf = (h, c) => /^1\/2/.test(h.Result) ? .5 : /^(1-0|0-1)$/.test(h.Result) ? +((h.Result === '1-0') === (c === 'w')) : null;
const openName = h => h.Opening && h.Opening !== '?' ? h.Opening : decodeURIComponent((h.ECOUrl || '').split('/').pop()).replace(/-/g, ' ').replace(/\s?\d+\..*$/, '').replace(/\.{3}.*$/, '').replace(/ with \d.*$/i, '');
$('fsp').onchange = e => { sp = e.target.value; drawGames(); }; $('fre').onchange = e => { fr = e.target.value; drawGames(); }; $('fco').onchange = e => { fc = e.target.value; drawGames(); }; $('fqu').oninput = e => { fq = e.target.value.trim(); drawGames(); };
const clearFilters = () => { sp = fr = fc = 'all'; fq = ''; $('fre').value = $('fco').value = 'all'; $('fqu').value = ''; };
html('legend', Object.keys(KIND).map(k => `<div>${chip(k)}<b>${KIND[k][0].replace(' move', '')}</b><span>${DEF[k]}</span></div>`).join(''));
$('glist').onclick = $('recent').onclick = e => { const i = e.target.closest('[data-g]')?.dataset.g; if (i != null) openAt(+i); };
$('more').onclick = () => loadMore();
$('find').onsubmit = e => { e.preventDefault(); const u = $('user').value.trim(); if (u) search(u, site()); };
$('hopen').onclick = () => openPgn(SAMPLE);
class Told extends Error {} // an error whose text is meant for the person
async function get(url) {
  const name = S.where === 'c' ? 'Chess.com' : 'Lichess';
  let r; try { r = await fetch(url); } catch { throw new Told(`Couldn't reach ${name}. Check your connection and try again.`); }
  if (r.status === 404) throw new Told(`${name} has no player called “${S.name}”.`);
  if (r.status === 429) throw new Told(`${name} is limiting requests. Wait a minute and try again.`);
  if (!r.ok) throw new Told(`${name} answered with an error (${r.status}). Try again shortly.`);
  return r;
}
async function search(user, where, go = true) {
  const my = ++srun; $('ferr').textContent = ''; clearFilters();
  S = { name: user, where, pgns: [], hs: [], buf: [], busy: true, pic: '' }; const me = S; R = null; rrun++;
  if (go) view('games'); paint();
  if (where === 'c') fetch('https://api.chess.com/pub/player/' + encodeURIComponent(low(user))).then(r => r.json()).then(p => { if (S === me && /^https:/.test(p.avatar || '')) { S.pic = p.avatar; paint(); } }).catch(() => {});
  try {
    if (where === 'c') S.months = (await (await get(`https://api.chess.com/pub/player/${encodeURIComponent(low(user))}/games/archives`)).json()).archives.reverse();
    if (my !== srun) return;
    await fill(me, 20); if (my !== srun) return;
    const h = S.hs[0] || (S.pgns[0] && headersOf(S.pgns[0])); if (h) S.name = low(h.White) === low(user) ? h.White : low(h.Black) === low(user) ? h.Black : user;
    store.set('user', S.name); store.set('site', where); $('user').value = S.name;
    try { history.replaceState(null, '', `?u=${encodeURIComponent(S.name)}&s=${where}${location.hash}`); } catch { /* address stays as it is */ }
    if (!S.pgns.length) S.msg = 'This player has no standard games yet.';
  } catch (e) {
    if (my !== srun) return;
    if (!(e instanceof Told)) console.error(e);
    S = null; $('user').value = user; for (const r of document.getElementsByName('site')) r.checked = r.value === where;
    $('ferr').textContent = e instanceof Told ? e.message + (/no player/.test(e.message) ? ' Check the spelling, or try the other site.' : '') : 'Something went wrong reading those games. Try again.';
    if (at === 'games') view('home'); else paint(); return;
  }
  me.busy = false; paint(); if (at === 'insights') showReport();
}
// Adds n more games, newest first
async function fill(p, n) {
  const u = encodeURIComponent(low(p.name));
  if (p.where === 'l') {
    const last = p.pgns.length && headersOf(p.pgns.at(-1)), until = last ? `&until=${Date.parse(`${last.UTCDate.replace(/\./g, '-')}T${last.UTCTime}Z`) - 1}` : '';
    const l = split(await (await get(`https://lichess.org/api/games/user/${u}?max=${n}&clocks=true&opening=true&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence${until}`)).text());
    p.pgns.push(...l); if (l.length < n) p.end = true; return;
  }
  while (p.buf.length < n && p.months.length) { // one request at a time, as Chess.com asks
    const m = p.months.shift(); let l; try { l = (await (await get(m)).json()).games; } catch (e) { if (/no player/.test(e.message)) continue; throw e; }
    p.buf.push(...l.filter(g => g.rules === 'chess' && g.pgn).sort((a, b) => b.end_time - a.end_time).map(g => g.pgn));
  }
  p.pgns.push(...p.buf.splice(0, n)); if (!p.buf.length && !p.months.length) p.end = true;
}
async function loadMore() {
  const me = S; S.busy = true; S.msg = ''; paint();
  try { await fill(me, 20); } catch (e) { me.msg = e instanceof Told ? e.message : "Couldn't load more games. Try again."; }
  me.busy = false; if (S === me) paint();
}

/* ---------- insights over many games ---------- */
let detOpen = true, R = null, rrun = 0, F = { c: 'all', r: 'all' };
const busy = (t, f) => { $('rprog').hidden = f == null; if (f != null) { $('rstat').textContent = t; $('rprog').querySelector('u').style.width = f * 100 + '%'; } };
const say = t => { $('rmsg').textContent = t || ''; };
$('stop').onclick = () => { rrun++; trim(); busy('', null); say(R?.rows.length ? `Stopped after ${plural(R.rows.length, 'game')}.` : 'Stopped.'); finishReport(); };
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
  store.set('report', { who: R.who, name: R.name, ids: R.rows.map(r => r.g.id) });
  const old = store.get('puz', []), seen = new Set(old.map(p => p.id)), add = R.rows.flatMap(r => r.errs).filter(e => !seen.has(e.g.id + ':' + e.i)).map(puzzle);
  store.set('puz', [...add, ...old].slice(0, 400)); if (P && P.who !== R.who) P = null; badge(); drawReport();
}
function summary(g, c) {
  const res = resOf(g.h, c);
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
  const n = due().length;
  html('rhead', `<div class="who"><div class="grow"><h1>Insights</h1><p class="soft">${R?.rows.length ? `What ${esc(R.name)}'s last ${plural(R.rows.length, 'game')} have in common` : 'What your games have in common'}</p></div>
  <div class="acts">${R?.rows.length && $('rprog').hidden && S && R.rows.length < Math.min(50, S.pgns.length) ? `<button id="more2">Use ${Math.min(50, S.pgns.length)} games</button>` : ''}${n ? `<a class="btn" href="#practice">Practise ${plural(n, 'mistake')}</a>` : ''}</div></div>`);
  if ($('more2')) $('more2').onclick = () => insights(50);
}
function drawReport() {
  drawHead();
  if (!R?.rows.length) { html('rep', ''); return; }
  const l = R.rows.filter(r => (F.c === 'all' || r.c === F.c) && (F.r === 'all' || r.res === +F.r));
  const seg = (k, o) => `<div class="seg">${o.map(([v, n]) => `<button data-f="${k}:${v}" aria-pressed="${F[k] === v}">${n}</button>`).join('')}</div>`;
  const filt = `<div class="filt">${seg('c', [['all', 'Both colours'], ['w', 'White'], ['b', 'Black']])}${seg('r', [['all', 'All results'], ['1', 'Won'], ['0.5', 'Drew'], ['0', 'Lost']])}</div>`;
  if (!l.length) { html('rep', `${filt}<div class="empty"><h2>No games match</h2><p>Try another colour or result.</p></div>`); return; }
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
  html('rep', `${filt}<div class="kpi"><div class="hot"><b>${pct(avg(l.map(r => r.acc)))}%</b><p>average accuracy. Your opponents played at ${pct(avg(l.map(r => r.opp)))}%.</p></div>
    <div><b>${w.a.join(' / ')}</b><p>won, drawn, lost</p>${w.bar}</div>
    <div><b>${((tot.b || 0) / n).toFixed(1)}</b><p>blunders a game, and ${((tot.m || 0) / n).toFixed(1)} mistakes</p></div>
    ${diff != null && same ? `<div><b>${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff)}</b><p>rating over these games, now ${elo[0].elo}</p></div>` : `<div><b>${(tot.br || 0) + (tot.gr || 0)}</b><p>brilliant or great moves</p></div>`}</div>
  <div class="grid">
    <section class="card w5"><h2>What to fix first</h2><ul class="fix">${fix.slice(0, 3).map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>${errs.length ? `<button class="main" id="pgo">Practise these ${errs.length} positions</button>` : ''}</section>
    <section class="card w7"><h2>Accuracy, game by game</h2><svg id="trend" role="img" aria-label="Accuracy in each game, oldest to newest. The same numbers are in the games list below."></svg><div class="key"><span><i style="background:var(--win)"></i>Won</span><span><i style="background:var(--draw)"></i>Drew</span><span><i style="background:var(--loss)"></i>Lost</span></div></section>
    <section class="card w5"><h2>Why the mistakes happened</h2>${errs.length ? wl.map(([k, v]) => hbar(WHY[k], 0, 100 * v / wl[0][1], v, '', '', true)).join('') + `<p class="soft" style="margin-top:8px">Mistakes, misses and blunders only: ${errs.length} in ${plural(n, 'game')}.</p>` : '<p class="soft" style="margin-bottom:20px">No mistakes or blunders in these games.</p>'}
      </section>
    <section class="card w7"><h2>Openings</h2><table><thead><tr><th>Opening</th><th>Games</th><th class="hide">Results</th><th>Accuracy</th></tr></thead><tbody>${opl.slice(0, 8).map(o => `<tr><td>${esc(o.o)}<small>as ${o.c === 'w' ? 'White' : 'Black'}</small></td><td>${o.l.length}</td><td class="hide">${wdl(o.l).bar}</td><td>${pct(avg(o.l.map(r => r.acc)))}</td></tr>`).join('')}</tbody></table></section>
  </div>
  <details id="det" ${detOpen ? 'open' : ''}><summary>More detail</summary><div class="grid">
    <section class="card w5"><h2>Every move, rated</h2>${Object.keys(KIND).map(k => hbar(chip(k) + KIND[k][1], 0, 100 * (tot[k] || 0) / big, tot[k] || 0, KIND[k][3], `${KIND[k][1]}|${DEF[k]}`)).join('')}</section>
    <section class="card w7"><h2>Accuracy by phase</h2>${PH.map((x, p) => hbar(x, 0, pa[p] ?? 0, pct(pa[p]), '', `${x}|${plural(ph[p].length, 'move')}`, true)).join('')}</section>
    ${clockOn ? '<section class="card w5"><h2>Accuracy by time left</h2>' + TM.map((x, p) => hbar(x, 0, ta[p] ?? 0, tm[p].length ? pct(ta[p]) : '–', '', `${x}|${plural(tm[p].length, 'move')}, book moves left out`, true)).join('') + '<p class="soft" style="margin-top:8px">Share of your starting clock still left when you moved.</p></section>' : ''}
    ${timed && !look.clock && look.clockAsk ? '<section class="card w12 extra"><div><h2>Recommended extra: clock analysis</h2><p class="soft">See whether you play worse when your time is running low, and how long you spent on each move.</p></div><button class="main" id="ckon">Turn it on</button><button id="ckno">No thanks</button></section>' : ''}
  </div></details>`);
  $('det').ontoggle = e => { detOpen = e.target.open; };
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
  const g = e.target.closest('[data-g]')?.dataset.g; if (g != null) showGame(R.rows[+g].g, R.rows[+g].c);
};
function insights(n) {
  const my = ++rrun; R = { who: low(S.name), name: S.name, rows: [], skipped: 0 }; F = { c: 'all', r: 'all' }; say(''); drawReport(); run(S.pgns.slice(0, n), my);
}
async function showReport() {
  if (R?.rows.length || !$('rprog').hidden) return drawReport();
  drawHead();
  if (S?.pgns.length) {
    const n = Math.min(10, S.pgns.length);
    html('rep', `<div class="empty"><i style="background-image:url(pieces/wq.svg)"></i><h2>Find the pattern in your mistakes</h2><p>Stockfish reviews your last ${plural(n, 'game')} together and picks out what's costing you most. It takes a minute or two.</p><button class="main" id="goin">Review my last ${plural(n, 'game')}</button>${S.pgns.length > 10 ? `<button id="goin2">Use all ${Math.min(50, S.pgns.length)} listed games</button>` : ''}</div>`); if ($('goin2')) $('goin2').onclick = () => insights(50);
    $('goin').onclick = () => insights(n); return;
  }
  if (S?.busy) { html('rep', '<p class="soft">Finding your games…</p>'); return; }
  html('rep', '<div class="empty"><i style="background-image:url(pieces/wq.svg)"></i><h2>Pick a player first</h2><p>Type your username and your games will appear, then come back here.</p><a class="btn main" href="#home">Find my games</a></div>');
}

/* ---------- reviewing one game ---------- */
// Steps: load (Stockfish working), sum (the summary), step (move by move), end
let G = null, me = null, gi = -1, mode = 'load', ply = 0, line = [], best = null, retry = null, grun = 0, tab = 'moves', live = null, liveKey = '', liveLines = null, failed = '', playing = 0;
const bd = new Board($('board'), { onMove: play });
onEngineFail.call = m => { failed = m; busy('', null); say(m + '. Reload the page, or try an up-to-date browser.'); if (G) drawSay(); };
const fenNow = () => line.length ? line.at(-1).after : G.fens[ply];
function openAt(i) { gi = i; const g = parse2(S.pgns[i]); if (!g) return; showGame(g, low(g.h.Black) === low(S.name) ? 'b' : 'w'); }
function parse2(p) { try { return parse(p); } catch { S.msg = "That game can't be reviewed. It may be a variant, or have no moves."; view('games'); paint(); return null; } }
function deeper() { const g = G; showGame(g, me, true, 18); }
function openPgn(pgn, go = true) { const g = parse(pgn), u = low(store.get('user', '')); gi = -1; showGame(g, u && low(g.h.Black) === u ? 'b' : u && low(g.h.White) === u ? 'w' : null, go); }
function showGame(g, c = null, go = true, force = 0) {
  const my = ++grun; live?.stop(); stopPlay(); G = g; me = c; line = []; best = retry = null; liveKey = ''; liveLines = null; ply = 0; failed = '';
  if (S && gi < 0) gi = S.pgns.indexOf(g.pgn);
  bd.flipped = me === 'b'; store.set('open', { pgn: g.pgn });
  if (!force && restore(g, 0)) { ply = g.moves.length; setMode('sum'); if (go) view('review'); return; }
  setMode('load'); if (go) view('review');
  let shownAt = 0;
  analyse(g, force || depth(), () => my === grun, true, (a, b) => {
    const f = a / b; if ($('lbar')) { $('lbar').style.width = f * 100 + '%'; $('lpct').textContent = Math.round(f * 100) + '%'; }
    if (Date.now() - shownAt > 160 && mode === 'load') { shownAt = Date.now(); ply = Math.round(f * g.moves.length); drawTop(); } // play through the game while it works
  }).then(ok => { if (!ok) return; save(g); keepMistakes(g); ply = g.moves.length; setMode('sum'); });
}
// Your mistakes from any reviewed game become practice positions
function keepMistakes(g) {
  if (!me || !S || g.h.Event?.startsWith('Sample:') || low(S.name) !== low(me === 'w' ? g.h.White : g.h.Black)) return;
  const old = store.get('puz', []), seen = new Set(old.map(p => p.id)), add = summary(g, me).errs.filter(e => !seen.has(e.g.id + ':' + e.i)).map(e => ({ ...puzzle(e), who: low(S.name) }));
  store.set('puz', [...add, ...old].slice(0, 400)); badge();
}
const mineErrs = () => done(G) ? G.moves.map((_, k) => k + 1).filter(i => (!me || G.moves[i - 1].color === me) && ERR.includes(judge(G, i).kind) && judge(G, i).kind !== 'i') : [];
const label = (g, i) => { const m = g.moves[i - 1], n = m.before.split(' ')[5]; return `${n}${m.color === 'w' ? '.' : '…'} ${m.san}`; };
const btn = (a, t, c = '') => `<button data-a="${a}" class="${c}">${t}</button>`;
const bubble = h => `<div class="say"><span class="pony"></span><div class="bub" aria-live="polite">${h}</div></div>`;
const GRAPH = '<svg id="graph" role="img" aria-label="Evaluation over the game. Click to jump to a move."></svg>';

function setMode(m) {
  mode = m; if (m !== 'step') { line = []; best = retry = null; stopPlay(); }
  $('review').dataset.mode = m; $('over').hidden = m !== 'step' && m !== 'end'; $('bkto').textContent = S ? 'Games' : 'Home';
  const b = $('pbody'), f = $('pfoot');
  if (m === 'load') { b.innerHTML = `<div class="load"><b id="lpct">0%</b><h2>Reviewing your game</h2><p class="soft">Stockfish is checking every move.</p><div class="track"><u id="lbar"></u></div></div>`; f.innerHTML = ''; }
  if (m === 'sum') { const n = mineErrs().length; b.innerHTML = bubble(sumText() + playOffer()) + GRAPH + moments() + table() + phases() + `<div class="ends two">${btn('board', 'Open on the analysis board')}${G.depth < 18 ? btn('deeper', 'Analyse deeper') : ''}<button data-a="copy" id="copy">Copy PGN with ratings</button></div><p class="soft sm">Checked by Stockfish 19 to depth ${G.depth}${G.opening ? `. Opening: ${esc(G.opening)}` : ''}.</p>`; f.innerHTML = (n ? btn('redo', `Retry ${plural(n, 'mistake')}`) : '') + btn('start', 'Start review', 'main wide'); }
  if (m === 'step') {
    b.innerHTML = `<div id="say"></div>${GRAPH}<div class="tabs" role="tablist"><button role="tab" data-t="moves">Moves</button><button role="tab" data-t="eng">Engine</button><button role="tab" data-t="sum">Summary</button></div><div class="mv" id="mv"></div><div id="eng"><div id="lines"></div></div><div id="stab"></div>`;
    f.innerHTML = `<button data-a="first" aria-label="Start of game">«</button><button data-a="prev" aria-label="Previous move">‹</button><button data-a="play" id="play" aria-label="Play through the game"></button><button data-a="next" id="next" class="main">Next</button><button data-a="key" class="kb" data-tip="Next key moment|Jumps to the next great move, mistake or blunder">Key move</button>`;
  }
  if (m === 'end') {
    const n = mineErrs().length, more = S && gi >= 0 && gi < S.pgns.length - 1;
    b.innerHTML = bubble(n ? `<h2>That's the whole game</h2><p>${me ? 'You' : 'The players'} had ${plural(n, 'costly move')}. Have another go at ${n === 1 ? 'it' : 'them'} while it's fresh.</p>` : `<h2>That's the whole game</h2><p>No mistakes or blunders to go back to. Nicely played.</p>`) + GRAPH + `<div class="ends">${terminal(G.fens.at(-1)) ? '' : btn('playend', 'Play it out from here')}${n ? btn('redo', `Retry ${plural(n, 'mistake')}`, 'main') : ''}${more ? btn('nextgame', 'Review the next game', n ? '' : 'main') : ''}${btn('sum', 'Back to the summary')}${btn('games', 'All games')}<button data-a="copy" id="copy" class="link">Copy the game with ratings (PGN)</button></div>`; f.innerHTML = '';
  }
  render(true);
}
function sumText() {
  const w = accuracy(G, 'w'), b = accuracy(G, 'b'), errs = G.moves.map((_, k) => ({ i: k + 1, l: judge(G, k + 1).loss })).sort((x, y) => y.l - x.l)[0], turn = errs?.l >= 10 ? ` The biggest turning point was <button class="in" data-p="${errs.i}">${esc(label(G, errs.i))}</button>.` : ' It was a steady game with no big swings.';
  if (!me) return `<h2>${esc(G.opening || 'Game review')}</h2><p>White played at ${pct(w)}% accuracy and Black at ${pct(b)}%.${turn}</p>`;
  const r = resOf(G.h, me), a = me === 'w' ? w : b, o = me === 'w' ? b : w, vs = esc((me === 'w' ? G.h.Black : G.h.White) || 'your opponent');
  const t = r === 1 ? (a >= 90 ? 'A clean win' : a >= o ? 'A deserved win' : 'You got away with one') : r === 0 ? (a > o ? 'Unlucky, you played the better moves' : a >= 85 ? 'A good fight' : 'One to learn from') : r === .5 ? 'An even game' : 'Here is your game';
  return `<h2>${t}</h2><p>You played at ${pct(a)}% accuracy against ${vs}, who managed ${pct(o)}%.${turn}</p>`;
}
// The best and worst of your moves (or of both players, if we don't know who you are)
function moments() {
  const l = G.moves.map((m, k) => ({ i: k + 1, c: m.color, ...judge(G, k + 1) })).filter(x => !me || x.c === me), hi = l.find(x => x.kind === 'br') || l.find(x => x.kind === 'gr'), lo = [...l].sort((a, b) => b.loss - a.loss)[0];
  const b = (x, t) => `<button data-p="${x.i}">${chip(x.kind)}<span><small>${t}</small>${esc(label(G, x.i))}</span></button>`;
  return `<div class="mom">${hi ? b(hi, 'Best moment') : ''}${lo?.loss >= 5 ? b(lo, 'Costliest move') : ''}</div>`;
}
function phases() {
  const L = me === 'b' ? 'b' : 'w', a = summary(G, L).ph, b = summary(G, L === 'w' ? 'b' : 'w').ph;
  return `<div class="tb ph"><h2>Accuracy by phase</h2>${PH.map((n, i) => a[i].length || b[i].length ? `<div class="rw"><b>${pct(avg(a[i]))}</b><span>${n}</span><b>${pct(avg(b[i]))}</b></div>` : '').join('')}</div>`;
}
function table() {
  const c = { w: {}, b: {} }; G.moves.forEach((m, k) => (c[m.color][judge(G, k + 1).kind] ||= []).push(k + 1));
  const L = me === 'b' ? 'b' : 'w', Rr = L === 'w' ? 'b' : 'w', nm = x => esc((x === 'w' ? G.h.White : G.h.Black) || (x === 'w' ? 'White' : 'Black'));
  const n = (x, k) => c[x][k] ? `<button data-j="${c[x][k]}" style="color:var(--k-${k})" aria-label="${nm(x)}: ${c[x][k].length} ${KIND[k][1]}, show">${c[x][k].length}</button>` : '<span class="z">0</span>';
  return `<div class="tb"><div class="hd2"><span><b>${nm(L)}</b><em class="${L}">${pct(accuracy(G, L))}</em></span><small>Accuracy</small><span><b>${nm(Rr)}</b><em class="${Rr}">${pct(accuracy(G, Rr))}</em></span></div>${Object.keys(KIND).map(k => `<div class="rw" data-tip="${KIND[k][0]}|${DEF[k]}">${n(L, k)}<span>${chip(k)}${KIND[k][1]}</span>${n(Rr, k)}</div>`).join('')}</div>`;
}

/* moving through the game */
function goto(p, quiet) {
  if (!G) return; const was = ply; line = []; best = retry = null; ply = Math.max(0, Math.min(G.moves.length, p));
  if (!quiet && ply && ply !== was) sound(G.moves[ply - 1].captured);
  if (mode !== 'step') setMode('step'); else render(true);
}
function next() {
  if (mode === 'sum') return goto(0, true);
  if (best) { if (best.k < best.ms.length) { best.k++; line = best.ms.slice(0, best.k); sound(line.at(-1).captured); return render(); } return goto(best.i, true); }
  if (retry) return retryNext();
  if (line.length) return goto(ply, true);
  if (ply >= G.moves.length) return setMode('end');
  goto(ply + 1);
}
function prev() {
  if (best) { if (best.k > 1) { best.k--; line = best.ms.slice(0, best.k); return render(); } return goto(best.i, true); }
  if (retry) return goto(retry.i, true);
  if (line.length) { line.pop(); return render(); }
  goto(ply - 1, true);
}
function showBest(i) { stopPlay(); const q = retry?.q; best = { i, ms: sanLine(G.fens[i - 1], G.ev[i - 1].p), k: 1 }; retry = null; if (!best.ms.length) { best = null; return; } best.q = q; ply = i - 1; line = [best.ms[0]]; sound(line[0].captured); render(); }
function startRetry(i, q = null) { stopPlay(); if (mode !== 'step') setMode('step'); best = null; line = []; retry = { i, q, msg: '', state: 'ask' }; ply = i - 1; render(true); }
function retryNext() { const { i, q } = retry; if (q) { const n = q[q.indexOf(i) + 1]; if (n) return startRetry(n, q); retry = null; return setMode('end'); } goto(Math.min(G.moves.length, i + 1), true); }
async function play(m) {
  if (mode !== 'step') return m.lan === G.moves[ply]?.lan ? goto(ply + 1) : (setMode('step'), line.push(m), render());
  sound(m.captured);
  if (retry) return tryMove(m);
  if (best) { line = best.ms.slice(0, best.k); best = null; }
  if (!line.length && G.moves[ply]?.lan === m.lan) return goto(ply + 1, true);
  line.push(m); render();
}
async function tryMove(m) {
  const r = retry, a = G.ev[r.i - 1], s = m.color === 'w' ? 1 : -1; if (r.state !== 'ask') return render();
  const yes = t => { line = [m]; r.state = 'ok'; r.msg = t; render(); };
  if (m.lan === a.p[0]) return yes(`${esc(m.san)} is the best move.`);
  if (m.lan === G.moves[r.i - 1].lan) { r.msg = "That's the move from the game. Try something else."; return render(); }
  line = [m]; r.state = 'wait'; r.msg = `Checking ${esc(m.san)}…`; render();
  let e = terminal(m.after);
  if (!e) { live ||= new Engine(x => onEngineFail.call('Stockfish could not start: ' + x)); const l = await live.search('fen ' + m.after, 'depth 14 movetime 3000'); if (retry !== r) return; e = l?.[0] && white(l[0], m.after.split(' ')[1]); }
  if (e && s * (win(a) - win(e)) < 5) return yes(`${esc(m.san)} works too.`);
  line = []; r.state = 'ask'; r.msg = e ? `${esc(m.san)} isn't it. Try again.` : 'That check was interrupted. Try again.'; render();
}
function stopPlay() { clearInterval(playing); playing = 0; $('play')?.classList.remove('on'); }
function togglePlay() { if (playing) return stopPlay(); if (mode !== 'step') setMode('step'); if (ply >= G.moves.length) goto(0, true); $('play').classList.add('on'); playing = setInterval(() => { if (ply >= G.moves.length || line.length || retry) stopPlay(); else goto(ply + 1); }, 1100); }
const KEYS = ['br', 'gr', 'm', 'x', 'b'];
function nextKey() { if (!done(G)) return; const l = G.moves.map((_, k) => k + 1).filter(i => KEYS.includes(judge(G, i).kind)); if (l.length) goto(l.find(i => i > ply) ?? l[0]); }

/* drawing */
const pvs = {};
function pvHtml(key, from, pre, fen, ucis, head) {
  const ms = sanLine(fen, ucis); pvs[key] = { from, pre, ms };
  return `<div class="pv"><b>${head}</b>${ms.map((m, i) => { const [, t, , , , n] = m.before.split(' '); return `<button data-pv="${key}" data-n="${i + 1}">${t === 'w' ? n + '. ' : i ? '' : n + '… '}${esc(m.san)}</button>`; }).join('')}</div>`;
}
const evalNow = () => best ? G.ev[best.i - 1] : line.length ? terminal(fenNow()) || (liveLines?.[0] && white(liveLines[0], fenNow().split(' ')[1])) : G.ev[ply];
function render(scroll) {
  if (!G) return;
  if (liveKey !== posCmd(G, ply, line)) liveLines = null;
  drawTop(); drawGraph();
  if (mode === 'step') { drawSay(); drawTab(scroll); drawLive(); $('next').textContent = best ? (best.k < best.ms.length ? 'Next' : 'Back to the game') : retry ? (retry.state === 'ok' ? 'Next' : 'Skip') : line.length ? 'Back to the game' : ply >= G.moves.length ? 'Finish' : 'Next'; }
}
function drawTop() {
  const j = mode === 'step' && !line.length && !retry && ply ? judge(G, ply) : null;
  bd.set({ fen: fenNow(), last: line.at(-1) || G.moves[ply - 1], kind: j?.kind || (best && best.k === 1 ? 'best' : retry?.state === 'ok' ? 'best' : null), best: look.arrow && j && j.loss > 0 && j.kind !== 'book' && mode === 'step' ? G.ev[ply - 1].p?.[0] : null, locked: mode === 'load' || (retry && retry.state !== 'ask') });
  const e = evalNow(), b = $('bar');
  if (e) { b.classList.toggle('flip', bd.flipped); b.children[0].style.height = win(e) + '%'; const wl = win(e) >= 50; b.children[1].textContent = show(e).replace(/^[+-]/, ''); b.children[1].className = `${wl === bd.flipped ? 'up' : ''} ${wl ? '' : 'inv'}`; b.setAttribute('aria-label', 'Evaluation ' + show(e)); }
  const pcs = new Chess(fenNow()).board().flat().filter(Boolean), full = { p: 8, n: 2, b: 2, r: 2, q: 1 }, cnt = { w: {}, b: {} }; for (const p of pcs) cnt[p.color][p.type] = (cnt[p.color][p.type] || 0) + 1;
  const mat = c => Object.keys(full).reduce((a, k) => a + V[k] * (cnt[c][k] || 0), 0);
  for (const [id, c] of [['pTop', bd.flipped ? 'w' : 'b'], ['pBot', bd.flipped ? 'b' : 'w']]) {
    const o = c === 'w' ? 'b' : 'w', n = c === 'w' ? G.h.White : G.h.Black, el = c === 'w' ? G.h.WhiteElo : G.h.BlackElo, d = mat(c) - mat(o);
    const took = Object.keys(full).map(k => `<i style="background-image:url(pieces/${o}${k}.svg)"></i>`.repeat(Math.max(0, full[k] - (cnt[o][k] || 0)))).join('');
    let t = null; if (look.clock) for (let i = ply; i > 0; i--) if (G.moves[i - 1].color === c && G.clk[i] != null) { t = G.clk[i]; break; } if (look.clock && t == null && G.clk.length && G.base) t = G.base;
    html(id, `<b>${esc(n || (c === 'w' ? 'White' : 'Black'))}</b>${el && el !== '?' ? `<span class="soft">${esc(el)}</span>` : ''}<span class="cp">${took}${d > 0 ? `<em>+${d}</em>` : ''}</span>${t != null ? `<span class="ck2">${clock(t)}</span>` : ''}`);
  }
}
function drawSay() {
  const el = $('say'); if (!el) return; let t;
  const e = evalNow(), top = (k, a, b) => `<h2>${k ? chip(k) : ''}<span>${a}</span><em>${b || ''}</em></h2>`;
  if (failed) t = `<h2>Engine problem</h2><p>${esc(failed)}. Reload the page, or try an up-to-date browser.</p>`;
  else if (best) {
    const m = best.ms[0];
    t = top('best', best.k === 1 ? `${esc(m.san)} was best` : esc(line.at(-1).san), show(e)) + `<p>${best.k === 1 ? `Instead of ${esc(G.moves[best.i - 1].san)}. Press Next to see how it could have gone.` : 'How the game could have continued.'}</p><div class="acts2">${best.q ? btn('nextq', best.q.indexOf(best.i) < best.q.length - 1 ? 'Next mistake' : 'Finish') : btn('back', 'Back to the game')}</div>`;
  } else if (retry) {
    const m = G.moves[retry.i - 1];
    t = retry.state === 'ok' ? top('best', 'Correct') + `<p>${retry.msg}</p>` : top(judge(G, retry.i).kind, 'Find a better move') + `<p>${retry.msg || `${esc(m.san)} was ${KIND[judge(G, retry.i).kind][0] === 'Miss' ? 'a missed chance' : 'a ' + KIND[judge(G, retry.i).kind][0].toLowerCase()}. What should ${m.color === me ? 'you' : m.color === 'w' ? 'White' : 'Black'} play?`}</p><div class="acts2">${btn('best', 'Show the answer')}</div>`;
  } else if (line.length) t = top('', 'Your idea', show(e) || '…') + `<p>${line.map(m => esc(m.san)).join(' ')}</p><div class="acts2">${btn('board', 'Open on the analysis board')}</div>`;
  else if (!ply) t = top('', esc(G.opening || 'The start of the game')) + '<p>Press Next to go through the moves.</p>';
  else {
    const j = judge(G, ply), m = G.moves[ply - 1], a = G.ev[ply - 1], b = G.ev[ply], s = m.color === 'w', you = m.color === me, who = you ? 'You' : s ? 'White' : 'Black', err = ERR.includes(j.kind), k = KIND[j.kind][0].toLowerCase();
    const is = { br: 'is brilliant', gr: 'is a great move', best: 'is best', ex: 'is excellent', good: 'is good', book: 'is a book move', i: 'is an inaccuracy', m: 'is a mistake', x: 'is a miss', b: 'is a blunder' }[j.kind];
    t = top(j.kind, `${esc(m.san)} ${is}`, show(b));
    let p = b.t ? 'Checkmate.' : j.kind === 'book' ? (G.opening ? `This is the ${esc(G.opening)}.` : 'Known opening theory.') : j.kind === 'br' ? `${who} gave up material, and it works.` : j.kind === 'gr' ? 'The only move that keeps the position this good.' : j.kind === 'best' ? `${you ? 'You' : 'They'} found the strongest move here.` : j.kind === 'ex' ? 'Practically as strong as the best move.' : j.kind === 'good' ? 'Solid, though there was something slightly better.' : j.kind === 'i' ? 'There was a better option here.' : esc(why(G, ply).t);
    if (look.clock && err && G.spent[ply] != null && (G.spent[ply] < 2 || G.spent[ply] > G.base * .15)) p += ` Played in ${G.spent[ply] < 10 ? G.spent[ply].toFixed(1) : Math.round(G.spent[ply])} seconds.`;
    t += `<p>${p}</p>`;
    if (err && a.p?.length && !b.t) t += pvHtml('best', ply - 1, [], G.fens[ply - 1], a.p.slice(0, 4), 'Better') + (b.p?.length ? pvHtml('pun', ply, [], G.fens[ply], b.p.slice(0, 4), 'Reply') : '');
    const more = j.loss > 0 && !b.t && j.kind !== 'book' && a.p?.length; if (b.t == null) t += `<div class="acts2">${more ? btn('best', 'Show best move') + (err && j.kind !== 'i' ? btn('retry', 'Retry') : '') : ''}${btn('playhere', 'Play from here')}</div>`;
  }
  el.innerHTML = bubble(t);
}
function drawMv(scroll) {
  const el = $('mv'); let h = '';
  G.moves.forEach((m, k) => {
    const i = k + 1, n = m.before.split(' ')[5], j = judge(G, i); if (m.color === 'w') h += `<span>${n}.</span>`; else if (!k) h += `<span>${n}.</span><i></i>`;
    h += `<button data-p="${i}" class="${i === ply && !line.length ? 'on' : ''}"><span class="s"${j && !['best', 'ex', 'good', 'book'].includes(j.kind) ? ` style="color:var(--k-${j.kind})"` : ''}>${esc(m.san)}</span>${j ? chip(j.kind, 1) : ''}${look.clock && G.spent[i] != null ? `<small>${G.spent[i] < 10 ? G.spent[i].toFixed(1) : Math.round(G.spent[i])}s</small>` : ''}</button>`;
  });
  const y = el.scrollTop; el.innerHTML = h; el.scrollTop = y;
  const on = el.querySelector('.on'); if (scroll) el.scrollTop = on ? on.offsetTop - el.offsetTop - el.clientHeight / 2 + 18 : 0;
}
function drawTab(scroll) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.t === tab);
  $('mv').hidden = tab !== 'moves'; $('eng').hidden = tab !== 'eng'; $('stab').hidden = tab !== 'sum';
  if (tab === 'moves') drawMv(scroll); if (tab === 'sum' && !$('stab').firstChild) $('stab').innerHTML = table() + phases();
}
function drawGraph() {
  const el = $('graph'); if (!G || !el) return;
  const W = el.clientWidth || 400, H = 84, n = G.moves.length, X = i => i / n * W, Y = e => H - win(e) / 100 * H, pts = G.ev.map((e, i) => e && [X(i), Y(e)]).filter(Boolean);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`);
  el.innerHTML = (pts.length > 1 ? `<path fill="#f4f4f2" d="M${pts[0][0]} ${H}${pts.map(p => 'L' + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}L${pts.at(-1)[0]} ${H}Z"/>` : '') +
    `<line x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#85858c" stroke-dasharray="3 4"/>${mode === 'step' ? `<line x1="${X(ply)}" x2="${X(ply)}" y2="${H}" stroke="var(--acc)" stroke-width="3"/>` : ''}` +
    G.moves.map((_, k) => { const j = judge(G, k + 1); return j && KEYS.includes(j.kind) ? `<circle cx="${Math.max(6, Math.min(W - 6, X(k + 1)))}" cy="${Math.max(7, Math.min(H - 7, Y(G.ev[k + 1])))}" r="5" fill="${KIND[j.kind][3]}" stroke="#fff" stroke-width="1.5"/>` : ''; }).join('');
}
function drawLive() {
  const box = $('lines'), want = done(G) && at === 'review' && mode === 'step' && !best && !retry && (tab === 'eng' || line.length);
  if (!want) { if (liveKey) live?.stop(); liveKey = ''; if (box) box.innerHTML = ''; return; }
  const fen = fenNow(), pos = posCmd(G, ply, line);
  if (terminal(fen)) { live?.stop(); liveKey = ''; if (box) box.innerHTML = '<p class="soft">The game is over here.</p>'; return; }
  const paint = () => {
    const box = $('lines'); if (!box || tab !== 'eng') { if (box) box.innerHTML = ''; return; } const turn = fen.split(' ')[1], pre = [...line], from = ply;
    box.innerHTML = liveLines ? liveLines.filter(Boolean).map((l, i) => pvHtml('l' + i, from, pre, fen, l.p.slice(0, 6), show(white(l, turn)))).join('') + `<p class="soft" style="margin-top:8px">Depth ${liveLines[0]?.d ?? ''}. Click a move to play it out.</p>` : '<p class="soft">Thinking…</p>';
  };
  if (pos === liveKey) return paint();
  liveKey = pos; liveLines = null; paint(); live ||= new Engine(m => onEngineFail.call('Stockfish could not start: ' + m)); let t = 0;
  const upd = (l, force) => { if (liveKey !== pos || (!force && Date.now() - t < 250)) return; t = Date.now(); liveLines = l.map(x => ({ ...x })); paint(); if (line.length) { drawTop(); const x = $('say')?.querySelector('h2 em'); if (x) x.textContent = show(evalNow()); } };
  live.search(pos, 'depth 22 movetime 10000', 3, l => upd(l)).then(l => l && upd(l, true));
}
async function copyPgn() {
  let o = Object.entries(G.h).map(([k, v]) => `[${k} "${v}"]`).join('\n') + '\n\n';
  G.moves.forEach((m, k) => { const j = judge(G, k + 1), e = G.ev[k + 1], n = m.before.split(' ')[5]; o += (m.color === 'w' ? n + '. ' : n + '... ') + m.san + (j ? KIND[j.kind][4] : '') + (e && e.t == null ? ` { [%eval ${e.m != null ? '#' + e.m : (e.c / 100).toFixed(2)}] }` : '') + ' '; });
  try { await navigator.clipboard.writeText(o + (G.h.Result || '*')); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Copy was blocked'; }
}
const ACT = {
  start: () => goto(0, true), first: () => goto(0, true), prev, next, play: togglePlay, sum: () => { ply = G.moves.length; setMode('sum'); }, games: () => view(S ? 'games' : 'home'),
  best: () => showBest(retry ? retry.i : ply), retry: () => startRetry(ply), back: () => goto(best.i, true), nextq: () => { retry = { i: best.i, q: best.q }; best = null; retryNext(); },
  redo: () => { const q = mineErrs(); startRetry(q[0], q); }, nextgame: () => openAt(gi + 1), flip: () => { bd.set({ ...bd.o, flipped: !bd.flipped }); render(); },
  key: () => { stopPlay(); nextKey(); }, copy: copyPgn, deeper, playend: () => oStart(G.moves.length), playhere: () => oStart(ply), board: () => abOpen(fenNow()), leave: () => ACT.games(), over: () => ACT.sum(),
};
$('review').addEventListener('click', e => {
  const a = e.target.closest('[data-a]')?.dataset.a; if (a) return ACT[a]();
  const tb = e.target.closest('[data-t]')?.dataset.t; if (tb) { tab = tb; drawTab(true); return drawLive(); }
  const p = e.target.closest('[data-p]')?.dataset.p; if (p) { stopPlay(); return goto(+p); }
  const j = e.target.closest('[data-j]')?.dataset.j?.split(','); if (j) return goto(+j[0]);
  const v = e.target.closest('[data-pv]'); if (v) { const x = pvs[v.dataset.pv]; stopPlay(); best = retry = null; ply = x.from; line = [...x.pre, ...x.ms.slice(0, +v.dataset.n)]; sound(line.at(-1).captured); return render(); }
  if (e.target.closest('#graph') && done(G)) { const r = $('graph').getBoundingClientRect(); stopPlay(); goto(Math.round((e.clientX - r.left) / r.width * G.moves.length)); }
});
addEventListener('keydown', e => {
  if (at !== 'review' || mode === 'load' || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.key === ' ' || e.key === 'Enter') && e.target.tagName === 'BUTTON') return;
  const f = { ArrowLeft: prev, ArrowRight: () => { if (mode !== 'end') next(); }, Enter: next, Home: () => goto(0, true), End: () => goto(G.moves.length), ' ': togglePlay, n: nextKey, f: ACT.flip }[e.key];
  if (f) { e.preventDefault(); f(); }
});
let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (at === 'insights' && R?.rows.length) drawReport(); if (at === 'review') drawGraph(); }, 150); });

/* ---------- the free analysis board ---------- */
let ab = { start: hero.fens[0], line: [], ply: 0 }, abKey = '', abLines = null;
const abd = new Board($('aboard'), { onMove: m => { sound(m.captured); ab.line = [...ab.line.slice(0, ab.ply), m]; ab.ply++; abDraw(); }, label: 'Analysis board' });
const abFen = () => ab.ply ? ab.line[ab.ply - 1].after : ab.start;
function abOpen(fen) { ab = { start: fen, line: [], ply: 0 }; abd.flipped = at === 'review' ? bd.flipped : false; view('analyse'); if (at === 'analyse') abDraw(); }
function abGo(p) { ab.ply = Math.max(0, Math.min(ab.line.length, p)); abDraw(); }
function abDraw() {
  const fen = abFen(), end = terminal(fen), turn = fen.split(' ')[1];
  abd.set({ fen, last: ab.line[ab.ply - 1], best: look.arrow ? abLines?.[0]?.p[0] : null });
  html('amoves', ab.line.map((m, i) => { const [, t, , , , n] = m.before.split(' '); return `${t === 'w' ? `<span>${n}.</span>` : i ? '' : `<span>${n}…</span>`}<button data-m="${i + 1}" class="${i + 1 === ab.ply ? 'on' : ''}">${esc(m.san)}</button>`; }).join('') || '<p class="soft">Move the pieces for both sides. Stockfish shows its three best ideas as you go.</p>');
  $('afen').value = fen; $('aundo').disabled = !ab.ply; $('afwd').disabled = ab.ply >= ab.line.length;
  if (end) { live?.stop(); abKey = ''; abLines = null; abd.set({ ...abd.o, best: null }); html('alines', `<p><b>${end.t ? 'Checkmate.' : 'Drawn position.'}</b></p>`); html('aeval', end.t ? '#' : '0.0'); abBar(end); return; }
  if (abKey === fen) return;
  abKey = fen; abLines = null; abd.set({ ...abd.o, best: null }); html('alines', '<p class="soft">Thinking…</p>'); live ||= new Engine(m => onEngineFail.call('Stockfish could not start: ' + m)); let t = 0;
  const upd = (l, force) => {
    if (abKey !== fen || at !== 'analyse' || (!force && Date.now() - t < 250)) return; t = Date.now(); abLines = l.map(x => ({ ...x })); const e = white(l[0], turn);
    html('aeval', show(e)); abBar(e); abd.set({ ...abd.o, best: look.arrow ? l[0].p[0] : null });
    html('alines', l.filter(Boolean).map((x, i) => `<div class="pv"><b>${show(white(x, turn))}</b>${sanLine(fen, x.p.slice(0, 7)).map((m, k) => { const [, c, , , , n] = m.before.split(' '); return `<button data-l="${i}" data-n="${k + 1}">${c === 'w' ? n + '. ' : k ? '' : n + '… '}${esc(m.san)}</button>`; }).join('')}</div>`).join('') + `<p class="soft sm">Depth ${l[0].d}</p>`);
  };
  live.search('fen ' + fen, 'depth 24 movetime 15000', 3, l => l[0] && upd(l)).then(l => l?.[0] && upd(l, true));
}
function abBar(e) { const b = $('abar'); b.classList.toggle('flip', abd.flipped); b.children[0].style.height = win(e) + '%'; b.setAttribute('aria-label', 'Evaluation ' + show(e)); }
$('analyse').onclick = e => {
  const m = e.target.closest('[data-m]')?.dataset.m, l = e.target.closest('[data-l]'); if (m) return abGo(+m);
  if (l && abLines) { const ms = sanLine(abFen(), abLines[+l.dataset.l].p.slice(0, +l.dataset.n)); ab.line = [...ab.line.slice(0, ab.ply), ...ms]; ab.ply += ms.length; sound(ms.at(-1).captured); abDraw(); }
};
$('aundo').onclick = () => abGo(ab.ply - 1); $('afwd').onclick = () => abGo(ab.ply + 1);
$('areset').onclick = () => { ab = { start: hero.fens[0], line: [], ply: 0 }; abDraw(); };
$('aflip').onclick = () => { abd.set({ ...abd.o, flipped: !abd.flipped }); if (abLines) abBar(white(abLines[0], abFen().split(' ')[1])); };
$('aset').onsubmit = e => {
  e.preventDefault(); const v = $('afen').value.trim(); $('aerr').textContent = '';
  try { if (/^\[|^1\./.test(v)) { const g = parse(v); ab = { start: g.fens[0], line: g.moves, ply: g.moves.length }; } else { new Chess(v); ab = { start: v, line: [], ply: 0 }; } abDraw(); } catch { $('aerr').textContent = "That isn't a valid position or game."; }
};
addEventListener('keydown', e => { if (at !== 'analyse' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return; if (e.key === 'ArrowLeft') abGo(ab.ply - 1); if (e.key === 'ArrowRight') abGo(ab.ply + 1); });

/* ---------- play it out: finish a game against someone at your opponent's level ---------- */
let O = null; // {g, from, me, pro: {w, b}, line, auto, bar, ev, busy}
const obd = new Board($('oboard'), { onMove: m => oMove(m), label: 'Play it out' });
const nameOf = (g, c) => (c === 'w' ? g.h.White : g.h.Black) || (c === 'w' ? 'White' : 'Black');
const oFen = () => O.line.length ? O.line.at(-1).after : O.g.fens[O.from];
const loserOf = g => g.h.Result === '1-0' ? 'b' : g.h.Result === '0-1' ? 'w' : null;
function playOffer() {
  if (terminal(G.fens.at(-1))) return '';
  const how = howOf(G.h, G.pgn).toLowerCase(), l = loserOf(G), who = l && (l === me ? 'You' : esc(nameOf(G, l)));
  return `<div class="acts2">${btn('playend', !who ? 'Play it out' : /time/.test(how) ? `${who} ran out of time. Play it out` : /resign/.test(how) ? `${who} resigned. Play it out` : 'Play it out from the end')}</div>`;
}
function oStart(from, side) {
  const l = loserOf(G), c = side || me || (l ? (l === 'w' ? 'b' : 'w') : 'w');
  O = { g: G, from, me: c, pro: { w: profile(G, 'w'), b: profile(G, 'b') }, line: [], auto: false, bar: O?.bar || false, ev: G.ev[from], busy: false }; obd.flipped = c === 'b';
  if (at === 'finish') oDraw(); else view('finish');
}
// How the played-out game has ended, if it has: {t: 1 White won, -1 Black won, 0 drawn, why}
function oEnd() {
  const fen = oFen(), c = new Chess(fen), key = f => f.split(' ').slice(0, 4).join(' ');
  if (c.isCheckmate()) return { t: c.turn() === 'w' ? -1 : 1, why: 'checkmate' };
  if (c.isStalemate()) return { t: 0, why: 'stalemate' }; if (c.isInsufficientMaterial()) return { t: 0, why: 'too little material to win' };
  if (+fen.split(' ')[4] >= 100) return { t: 0, why: 'the 50-move rule' };
  return [...O.g.fens.slice(0, O.from + 1), ...O.line.map(m => m.after)].filter(f => key(f) === key(fen)).length >= 3 ? { t: 0, why: 'repetition' } : null;
}
function oMove(m) { sound(m.captured); O.line.push(m); O.ev = null; oDraw(); }
function oDraw() {
  if (at !== 'finish' || !O) return;
  const o = O, g = o.g, fen = oFen(), turn = fen.split(' ')[1], end = oEnd(), mine = turn === o.me, them = o.me === 'w' ? 'b' : 'w', op = esc(nameOf(g, them)), n = o.line.length, moves = Math.ceil(n / 2);
  obd.set({ fen, last: o.line.at(-1) || g.moves[o.from - 1], locked: !!end || !mine || o.auto });
  for (const [id, c] of [['oTop', obd.flipped ? 'w' : 'b'], ['oBot', obd.flipped ? 'b' : 'w']]) { const e = c === 'w' ? g.h.WhiteElo : g.h.BlackElo; html(id, `<b>${esc(nameOf(g, c))}</b>${e ? `<span class="soft">${esc(e)}</span>` : ''}${c === o.me && !o.auto ? '' : '<span class="sim">Stockfish at this level</span>'}`); }
  let h;
  if (end) {
    const r = end.t === 0 ? .5 : +((end.t === 1) === (o.me === 'w')), l = loserOf(g), quit = o.from === g.moves.length && l && /resign/i.test(howOf(g.h, g.pgn)), you = o.auto ? esc(nameOf(g, o.me)) + ' would have' : 'You';
    h = `<h2>${r === 1 ? `${you} won` : r === 0 ? `${you} lost` : 'A draw'}</h2><p>It ended by ${end.why} after ${plural(moves, 'more move')}. ${!quit ? '' : (l === o.me ? r === 0 : r === 1) ? `${l === o.me ? 'Resigning' : `${op}'s resignation`} looks fair, at least this time.` : `${l === o.me ? 'You resigned' : op + ' resigned'} too early: there was still a game here.`}</p>`;
  } else if (o.auto) h = `<h2>Playing itself out</h2><p>Both sides are playing at the level they showed in this game.</p>`;
  else if (!mine) h = `<h2>${op} is thinking…</h2>`;
  else h = n ? `<h2>Your move</h2>${o.hint ? `<p>Stockfish would play <b>${esc(o.hint.san)}</b>.</p>` : ''}` : `<h2>Your move</h2><p>You're ${o.me === 'w' ? 'White' : 'Black'}. Carry on the game, and Stockfish will answer the way ${op} was playing.</p>`;
  html('osay', bubble(h)); obd.set({ ...obd.o, best: o.hint && mine && !end ? o.hint.lan : null });
  const p = o.pro[them], a = accuracy(g, them);
  html('olevel', `<p class="soft">${op}'s level: ${[p.elo && `rated ${p.elo}`, a != null && `${pct(a)}% accuracy in this game`].filter(Boolean).join(', ')}. ${p.losses.length < 12 ? 'This was a short game, so the rating counts for more.' : ''}</p>`);
  const all = [...g.moves.slice(Math.max(0, o.from - 4), o.from).map(m => [m, 1]), ...o.line.map(m => [m, 0])], el = $('omv');
  el.innerHTML = all.map(([m, old], i) => { const w = m.color === 'w', no = m.before.split(' ')[5]; return `${w || !i ? `<span>${no}.</span>${w ? '' : '<i></i>'}` : ''}<b class="${old ? 'soft' : ''}">${esc(m.san)}</b>`; }).join(''); el.scrollTop = el.scrollHeight;
  const b = (k, t, c = '', off) => `<button data-o="${k}" class="${c}" ${off ? 'disabled' : ''}>${t}</button>`;
  html('obtn', end ? `${b('review', 'Review this finish', 'main')}${b('again', 'Play it again')}${b('swap', 'Try the other side')}${b('back', 'Take back')}`
    : `${b('back', 'Take back', '', !n || o.auto)}${b('hint', 'Hint', '', !mine || o.auto)}${b('auto', o.auto ? 'Take over' : 'Let it play itself')}${b('bar', o.bar ? 'Hide evaluation' : 'Show evaluation')}${b('again', 'Start again', '', !n)}${b('swap', 'Switch sides')}`);
  if (end) o.ev = end; oBar();
  if (!end && (!mine || o.auto)) oThink(o, fen, turn);
}
function oBar() { const e = O.ev; $('oframe').classList.toggle('nobar', !O.bar); if (!e || !O.bar) return; const b = $('obar'); b.classList.toggle('flip', obd.flipped); b.children[0].style.height = win(e) + '%'; b.setAttribute('aria-label', 'Evaluation ' + show(e)); }
const oEngine = () => live ||= new Engine(m => onEngineFail.call('Stockfish could not start: ' + m));
async function oThink(o, fen, turn) {
  if (o.busy === fen) return; o.busy = fen; const ok = () => O === o && at === 'finish' && oFen() === fen && (o.auto || turn !== o.me), p = o.pro[turn], t = Date.now(), prev = o.line.at(-1) || o.g.moves[o.from - 1];
  let l = await oEngine().search('fen ' + fen, 'depth 8 movetime 1200', 80), u = null;
  if (l && ok()) { u = choose(l, p, { last: prev?.captured ? prev.to : null }); if (p.deep > 10 && u === l[0].p[0]) { const d = await oEngine().search('fen ' + fen, `depth ${p.deep} movetime 1500`); if (d?.[0]) { l = d; u = d[0].p[0]; } } }
  await new Promise(r => setTimeout(r, Math.max(0, (o.auto ? 450 : 800) - (Date.now() - t))));
  if (o.busy === fen) o.busy = false; if (!ok()) return;
  const m = u && sanLine(fen, [u])[0]; if (!m) { if (at === 'finish') setTimeout(() => ok() && !o.busy && oThink(o, fen, turn), 400); return; }
  const at2 = l.find(x => x?.p?.[0] === u) || l[0]; sound(m.captured); o.hint = null; o.line.push(m); o.ev = white(at2, turn); oDraw();
}
$('finish').addEventListener('click', async e => {
  const k = e.target.closest('[data-o]')?.dataset.o; if (!k || !O) return; const o = O;
  if (k === 'leave') { if (G !== o.g) { G = o.g; } return view('review'); }
  if (k === 'flip') { obd.set({ ...obd.o, flipped: !obd.flipped }); return oDraw(); }
  if (k === 'bar') { o.bar = !o.bar; if (o.bar && !o.ev && oFen().split(' ')[1] === o.me) { const f = oFen(), l = await oEngine().search('fen ' + f, 'depth 12 movetime 1500'); if (l?.[0] && O === o && oFen() === f) o.ev = white(l[0], o.me); } return oDraw(); }
  if (k === 'back') { o.hint = null; o.ev = null; o.auto = false; do o.line.pop(); while (o.line.length && oFen().split(' ')[1] !== o.me); o.busy = false; return oDraw(); }
  if (k === 'auto') { o.auto = !o.auto; o.hint = null; o.busy = false; return oDraw(); }
  if (k === 'hint') { const f = oFen(), l = await oEngine().search('fen ' + f, 'depth 14 movetime 2500'); if (l?.[0] && O === o && oFen() === f) { o.hint = sanLine(f, l[0].p.slice(0, 1))[0]; o.ev = white(l[0], o.me); oDraw(); } return; }
  if (k === 'again' || k === 'swap') { const c = k === 'swap' ? (o.me === 'w' ? 'b' : 'w') : o.me; G = o.g; return oStart(o.from, c); }
  if (k === 'review') { // the whole game with the new ending, kept out of your saved games and practice
    const end = oEnd(), g = o.g, ms = [...g.moves.slice(0, o.from), ...o.line], res = end.t === 1 ? '1-0' : end.t === -1 ? '0-1' : '1/2-1/2', q = s => String(s).replace(/["\\]/g, ''), st = g.fens[0], n0 = +st.split(' ')[5], b0 = st.split(' ')[1] === 'b';
    const pgn = `[Event "Sample: played out"]\n[White "${q(nameOf(g, 'w'))}"]\n[Black "${q(nameOf(g, 'b'))}"]\n[Date "${q(g.h.UTCDate || g.h.Date || '')}"]\n[Result "${res}"]\n${g.h.WhiteElo ? `[WhiteElo "${q(g.h.WhiteElo)}"]\n` : ''}${g.h.BlackElo ? `[BlackElo "${q(g.h.BlackElo)}"]\n` : ''}${st === START ? '' : `[SetUp "1"]\n[FEN "${st}"]\n`}\n${ms.map((m, i) => { const j = i + b0; return j % 2 ? (i ? '' : `${n0}... `) + m.san : `${n0 + j / 2}. ${m.san}`; }).join(' ')} ${res}`;
    gi = -1; showGame(parse(pgn), o.me);
  }
});

/* ---------- practice ---------- */
const DAY = 864e5, GAP = [1, 3, 7, 21, 60];
const puzzle = e => ({ who: R?.who, id: e.g.id + ':' + e.i, fen: e.g.fens[e.i - 1], last: e.i > 1 ? { from: e.g.moves[e.i - 2].from, to: e.g.moves[e.i - 2].to } : null, san: label(e.g, e.i), lan: e.g.moves[e.i - 1].lan, ev: e.g.ev[e.i - 1], kind: e.kind, why: e.why, vs: e.vs, loss: Math.round(e.loss), date: e.g.h.Date });
// Practice follows whoever the latest report is about
const mine = () => { const w = low(store.get('user', '')); return store.get('puz', []).filter(p => !p.who || p.who === w); };
const stats = () => store.get('pst', {}); // id: {n: solved in a row, d: next due, t: tries, r: right first time}
function due() { const s = stats(), now = Date.now(); return mine().filter(p => !s[p.id]?.n || s[p.id].d <= now); }
function badge() { const n = due().length; $('due').hidden = !n; $('due').textContent = n > 99 ? '99+' : n; }
let P = null, pb = null, pfilter = 'all';
function startPractice(list) { P = { who: R?.who || store.get('report', null)?.who, list: [...list].sort((a, b) => b.loss - a.loss), k: 0, right: 0, seen: 0 }; fresh(); }
function fresh() { Object.assign(P, { state: 'ask', msg: '', wrong: 0, after: null }); }
function showPractice() {
  const all = mine(), s = stats();
  if (!all.length) { $('practice').innerHTML = '<h1>Practice</h1><div class="empty" style="margin-top:20px"><i style="background-image:url(pieces/wq.svg)"></i><h2>Nothing to practise yet</h2><p>Review a game or two. Every mistake becomes a position for you to solve here.</p><a class="btn main" href="#games">Pick a game</a></div>'; return; }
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
  const names = {}; for (const p of l) { const h = headersOf(p); for (const n of [h.White, h.Black]) if (n) names[n] = (names[n] || 0) + 1; }
  srun++; rrun++; R = null; clearFilters(); S = { name: Object.entries(names).sort((a, b) => b[1] - a[1])[0]?.[0] || '', where: '', pgns: l.slice(0, 500), hs: [], end: true, pic: '' };
  $('dpgn').close(); view('games'); paint();
}
$('load').onclick = () => take($('pgn').value);
$('file').onchange = async e => { if (e.target.files.length) take((await Promise.all([...e.target.files].map(f => f.text()))).join('\n\n')); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) { if (!$('dpgn').open) $('open').click(); take((await Promise.all(f.map(x => x.text()))).join('\n\n')); } });

/* ---------- start ---------- */
await openingsReady; badge();
$('depth').value = store.get('depth', 12); if (!$('depth').value) $('depth').value = 12; $('depth').onchange = () => store.set('depth', $('depth').value);
{
  const q = new URLSearchParams(location.search), u = q.get('u')?.slice(0, 40) || store.get('user', ''), w = q.get('u') ? (q.get('s') === 'l' ? 'l' : 'c') : store.get('site', 'c');
  $('user').value = u; for (const r of document.getElementsByName('site')) r.checked = r.value === w;
  const v = location.hash.slice(1); view(v || (q.get('u') ? 'games' : 'home'), false);
  if (u) search(u, w, false);
}
