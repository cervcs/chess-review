// Stockfish reviews, using the same ratings and accuracy rules as the website.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse, judge, accuracy, moveAcc, why, show, terminal, posCmd, white, done, sanLine, WHY, KIND, ERR, openingsReady } from '../core.js';
import { r1 } from './stats.js';

const file = fileURLToPath(new URL('../engine/stockfish.js', import.meta.url));
class Engine {
  constructor() {
    this.p = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'ignore'] }); this.buf = '';
    this.p.on('error', () => this.end?.(null)); this.p.on('exit', () => { this.dead = true; this.end?.(null); }); this.p.stdin.on('error', () => {});
    this.p.stdout.on('data', d => { this.buf += d; const l = this.buf.split('\n'); this.buf = l.pop(); l.forEach(s => this.line(s)); });
    this.send('setoption name MultiPV value 2');
  }
  send(s) { this.p.stdin.write(s + '\n'); }
  line(s) {
    if (s.startsWith('info') && s.includes(' pv ') && !/bound/.test(s)) { const n = k => +(s.match(new RegExp(` ${k} (-?\\d+)`)) || [])[1], mate = / score mate /.test(s); this.l[(n('multipv') || 1) - 1] = { [mate ? 'm' : 'c']: n(mate ? 'mate' : 'cp'), p: s.split(' pv ')[1].trim().split(' ') }; }
    else if (s.startsWith('bestmove')) this.end?.(this.l);
  }
  go(pos, depth) { if (this.dead) return null; return new Promise(ok => { this.l = []; this.end = x => { this.end = null; ok(x); }; this.send('position ' + pos); this.send(`go depth ${depth} movetime 1500`); }); }
  quit() { this.p.kill(); }
}
async function check(g, e, depth, stop) {
  g.ev = g.fens.map(terminal); g.depth = depth;
  for (let i = 0; i < g.fens.length; i++) {
    if (g.ev[i]) continue; if (Date.now() > stop) return false;
    const r = await e.go(posCmd(g, i), depth); if (!r) throw new Error('engine stopped');
    const turn = g.fens[i].split(' ')[1], short = l => { const x = white(l, turn); return x.m != null ? { m: x.m } : { c: x.c }; };
    g.ev[i] = r[0] ? { ...short(r[0]), p: r[0].p.slice(0, 8), ...(r[1] ? { s: short(r[1]) } : {}) } : { c: 0, p: [] };
  }
  return done(g);
}
const PH = ['opening', 'middlegame', 'endgame'], avg = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
const phase = (m, k) => (m.before.split(' ')[0].match(/[nbrq]/gi) || []).length <= 6 ? 2 : k < 20 ? 0 : 1;
const num = i => `${Math.ceil(i / 2)}${i % 2 ? '.' : '...'}`;
const mistake = (g, i) => { const j = judge(g, i), w = why(g, i), m = g.moves[i - 1]; return { move: `${num(i)} ${m.san}`, rating: KIND[j.kind][0], win_chance_lost_pct: r1(j.loss), better: sanLine(m.before, g.ev[i - 1].p?.slice(0, 5)).map(x => x.san).join(' '), reason: w.t, type: WHY[w.k], eval_after: show(g.ev[i]) + ' (from White\'s side)', position_before: m.before }; };

export async function reviewOne(game, seconds = 45) {
  await openingsReady; const g = parse(game.pgn), e = new Engine();
  try { if (!await check(g, e, 12, Date.now() + seconds * 1000) && !await check(g, e, 7, Date.now() + 10000)) throw new Error('too long'); } finally { e.quit(); }
  const c = game.c, n = {}, ph = [[], [], []], bad = [], good = [];
  g.moves.forEach((m, k) => { if (m.color !== c) return; const j = judge(g, k + 1); n[KIND[j.kind][1]] = (n[KIND[j.kind][1]] || 0) + 1; ph[phase(m, k)].push(moveAcc(j.loss)); if (ERR.includes(j.kind) && j.kind !== 'i') bad.push(mistake(g, k + 1)); if (j.kind === 'br' || j.kind === 'gr') good.push(`${num(k + 1)} ${m.san} (${KIND[j.kind][0]})`); });
  return { opening: g.opening, accuracy: r1(accuracy(g, c)), opponent_accuracy: r1(accuracy(g, c === 'w' ? 'b' : 'w')), move_ratings: n, accuracy_by_phase: Object.fromEntries(PH.map((p, i) => [p, r1(avg(ph[i]))])), mistakes: bad, standout_moves: good, moves: g.moves.map((m, k) => (k % 2 ? '' : `${k / 2 + 1}. `) + m.san).join(' '), engine: `Stockfish 19 lite, depth ${g.depth}` };
}
export async function patterns(games, seconds = 45) {
  await openingsReady; const e = new Engine(), stop = Date.now() + seconds * 1000, types = {}, ph = [[], [], []], per = [], worst = []; let used = 0;
  try {
    for (const game of games) {
      let g; try { g = parse(game.pgn); } catch { continue; }
      if (!await check(g, e, 9, stop)) break; used++; let k9 = 0;
      g.moves.forEach((m, k) => { if (m.color !== game.c) return; const j = judge(g, k + 1), p = phase(m, k); ph[p].push(moveAcc(j.loss)); if (!ERR.includes(j.kind) || j.kind === 'i') return; k9++; const t = WHY[why(g, k + 1).k], x = types[t] ||= { count: 0, opening: 0, middlegame: 0, endgame: 0 }; x.count++; x[PH[p]]++; worst.push({ loss: j.loss, x: { game: game.url, opening: game.opening, ...mistake(g, k + 1) } }); });
      per.push({ url: game.url, result: game.res === 1 ? 'won' : game.res ? 'drew' : 'lost', opening: game.opening, accuracy: r1(accuracy(g, game.c)), mistakes: k9 });
    }
  } finally { e.quit(); }
  return { games_reviewed: used, games_requested: games.length, average_accuracy: r1(avg(per.map(p => p.accuracy))), accuracy_by_phase: Object.fromEntries(PH.map((p, i) => [p, { accuracy: r1(avg(ph[i])), moves: ph[i].length }])), mistake_types: Object.fromEntries(Object.entries(types).sort((a, b) => b[1].count - a[1].count)), costliest_mistakes: worst.sort((a, b) => b.loss - a.loss).slice(0, 8).map(w => w.x), games: per, engine: 'Stockfish 19 lite, depth 9 (quick scan)' };
}
