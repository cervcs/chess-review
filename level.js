// Plays like a particular player: Stockfish scores every legal move, and this picks one that costs about as much
// as that player's moves cost in the game, mixed with what is usual at their rating.
const cap = v => Math.max(-1000, Math.min(1000, v));
const cp = (e, s) => e.t != null ? e.t * s * 1000 : e.m != null ? (e.m * s > 0 ? 1000 : -1000) : cap(e.c * s);
// Average centipawns lost per move at a rating. A rough curve, only used to steady a small sample.
export const typical = elo => 180 * Math.exp(-Math.max(400, Math.min(2900, elo)) / 1300);

// What each of a player's moves cost in a reviewed game. Book moves and positions already decided say little, so they are left out.
export function profile(g, color) {
  const s = color === 'w' ? 1 : -1, losses = [];
  g.moves.forEach((m, k) => { if (m.color !== color || k < g.book) return; const a = cp(g.ev[k], s), b = cp(g.ev[k + 1], s); if (Math.abs(a) < 900) losses.push(m.lan === g.ev[k].p?.[0] ? 0 : Math.max(0, a - b)); });
  const elo = +(color === 'w' ? g.h.WhiteElo : g.h.BlackElo) || null, mean = losses.length ? losses.reduce((x, y) => x + y, 0) / losses.length : null;
  return { elo, losses, mean, usual: elo ? typical(elo) : mean ?? 55, sight: !elo ? 3 : elo < 1000 ? 1 : elo < 1400 ? 2 : elo < 1800 ? 3 : 6, deep: elo > 2200 ? 16 : elo > 1700 ? 13 : 10 };
}
// How much the next move should cost
export function draw(p, rnd = Math.random) {
  const n = p.losses.length;
  if (rnd() < n / (n + 12)) return p.losses[Math.floor(rnd() * n)];
  return rnd() < .45 ? 0 : -Math.log(1 - rnd()) * p.usual / .55; // nearly half of moves are as good as best; the rest trail off
}
// lines: Stockfish's score for every legal move, best first, from the mover's side. Returns the move as 'e2e4'.
export function choose(lines, p, { last, rnd = Math.random } = {}) {
  const val = l => l.m != null ? (Math.abs(l.m) <= p.sight ? Math.sign(l.m) * (3000 - 20 * Math.abs(l.m)) : Math.sign(l.m) * 1300) : Math.max(-1250, Math.min(1250, l.c)); // a mate too far off to see is just a won position
  const l = lines.filter(x => x?.p?.[0]).map(x => ({ u: x.p[0], v: val(x), x })).sort((a, b) => b.v - a.v); if (!l.length) return null;
  if (l.length === 1) return l[0].u;
  if (l[0].x.m === 1 && rnd() < (p.elo && p.elo < 900 ? .8 : .97)) return l[0].u;
  if (last && l[0].u.slice(2, 4) === last && rnd() < .9) return l[0].u; // taking back is what everyone sees first
  const want = draw(p, rnd), off = a => Math.abs(l[0].v - a.v - want), ok = l.filter(a => l[0].v - a.v <= want * 1.4 + 12), near = Math.min(...ok.map(off)), pick = ok.filter(a => off(a) <= near + 8);
  return pick[Math.floor(rnd() * pick.length)].u;
}
