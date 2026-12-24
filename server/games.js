// Fetches a player's public games from Chess.com or Lichess and puts both in one shape.
import { nameOpening, openingsReady } from '../core.js';

export class Told extends Error {} // an error whose text is meant for the person asking
const UA = 'chess-review connector (https://github.com/cervcs/chess-review)';
const cache = new Map(); // url -> {t, v}; kept while this server instance is warm
async function get(url, site, keep, json = true) {
  const hit = cache.get(url); if (hit && Date.now() - hit.t < keep) return hit.v;
  let r;
  try { r = await fetch(url, { headers: { 'user-agent': UA, accept: json ? 'application/json' : 'application/x-ndjson' }, signal: AbortSignal.timeout(30000) }); }
  catch { throw new Told(`${site} did not answer. Try again in a moment.`); }
  if (r.status === 404) throw new Told(`${site} has no player with that username. Check the spelling, or try the other site.`);
  if (r.status === 429) throw new Told(`${site} is limiting requests right now. Wait a minute and try again.`);
  if (!r.ok) throw new Told(`${site} answered with an error (${r.status}). Try again shortly.`);
  const v = json ? await r.json() : (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l));
  cache.set(url, { t: Date.now(), v }); while (cache.size > 60) cache.delete(cache.keys().next().value);
  return v;
}
const low = s => String(s || '').toLowerCase();
const HOW = { checkmated: 'checkmate', mate: 'checkmate', resigned: 'resignation', resign: 'resignation', timeout: 'time', outoftime: 'time', abandoned: 'abandoned', agreed: 'agreement', draw: 'draw', repetition: 'repetition', stalemate: 'stalemate', insufficient: 'too little material', '50move': '50-move rule', timevsinsufficient: 'time, too little material' };
export const sansOf = pgn => pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, '').split(/\s+/).filter(t => t && !/^(\d+\.+|1-0|0-1|1\/2-1\/2|\*|\$\d+)$/.test(t)).map(t => t.replace(/^\d+\.+/, '')).filter(Boolean);

function fromChessCom(g, me) {
  if (g.rules !== 'chess' || !g.pgn) return null;
  const c = low(g.white.username) === me ? 'w' : 'b', a = c === 'w' ? g.white : g.black, b = c === 'w' ? g.black : g.white;
  return { url: g.url, end: g.end_time, c, res: a.result === 'win' ? 1 : b.result === 'win' ? 0 : .5, how: HOW[a.result === 'win' ? b.result : a.result] || a.result, speed: g.time_class, rated: g.rated, me: a.rating, opp: b.rating, vs: b.username, acc: g.accuracies?.[c === 'w' ? 'white' : 'black'], pgn: g.pgn };
}
function fromLichess(g, me) {
  if (g.variant !== 'standard' || !g.moves) return null;
  const name = p => p.user?.name || (p.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous');
  const c = low(name(g.players.white)) === me ? 'w' : 'b', a = g.players[c === 'w' ? 'white' : 'black'], b = g.players[c === 'w' ? 'black' : 'white'], sans = g.moves.split(' ');
  const d = new Date(g.createdAt).toISOString(), date = d.slice(0, 10).replace(/-/g, '.'), result = g.winner ? (g.winner === 'white' ? '1-0' : '0-1') : '1/2-1/2';
  const pgn = `[Event "Lichess"]\n[Date "${date}"]\n[White "${name(g.players.white)}"]\n[Black "${name(g.players.black)}"]\n[Result "${result}"]\n[UTCTime "${d.slice(11, 19)}"]\n\n${sans.map((s, i) => (i % 2 ? '' : i / 2 + 1 + '. ') + s).join(' ')} ${result}`;
  return { url: 'https://lichess.org/' + g.id, end: Math.round((g.lastMoveAt || g.createdAt) / 1000), c, res: g.winner ? +((g.winner === 'white') === (c === 'w')) : .5, how: HOW[g.status] || g.status, speed: g.speed === 'ultraBullet' ? 'bullet' : g.speed === 'correspondence' ? 'daily' : g.speed, rated: g.rated, me: a.rating, opp: b.rating, vs: name(b), acc: a.analysis?.accuracy, sans, pgn };
}
export const USER = /^[\w-]{2,30}$/;
// Newest first. Returns {games, complete}: complete is false when older games exist beyond the limit.
export async function load({ username, site = 'chess.com', max_games = 300, speed, include_unrated = false }) {
  await openingsReady;
  const user = String(username || '').trim().replace(/^@/, ''); if (!USER.test(user)) throw new Told('That does not look like a username. Use letters, numbers, - and _ only.');
  const me = low(user), max = Math.max(1, Math.min(site === 'lichess' ? 300 : 1000, Math.round(max_games) || 300)), out = []; let complete = true;
  const take = g => { if (!g || (!include_unrated && !g.rated) || (speed && g.speed !== speed)) return; g.sans ||= sansOf(g.pgn); if (g.sans.length < 2) return; g.opening = nameOpening(g.sans) || 'Unnamed opening'; out.push(g); };
  if (site === 'lichess') {
    const perf = { bullet: 'ultraBullet,bullet', daily: 'correspondence' }[speed] || speed || 'ultraBullet,bullet,blitz,rapid,classical,correspondence';
    const l = await get(`https://lichess.org/api/games/user/${me}?max=${max}&finished=true&accuracy=true&perfType=${perf}${include_unrated ? '' : '&rated=true'}`, 'Lichess', 3e5, false);
    l.forEach(g => take(fromLichess(g, me))); complete = l.length < max;
  } else {
    const base = `https://api.chess.com/pub/player/${me}/games/archives`, months = (await get(base, 'Chess.com', 3e5)).archives.slice().reverse(), stop = Date.now() + 25000;
    for (const [i, m] of months.entries()) { // one request at a time, as Chess.com asks
      if (out.length >= max || i >= 60 || Date.now() > stop) { complete = false; break; }
      (await get(m, 'Chess.com', i ? 36e5 : 12e4)).games.sort((a, b) => b.end_time - a.end_time).forEach(g => take(fromChessCom(g, me)));
    }
    if (out.length > max) { out.length = max; complete = false; }
  }
  if (!out.length) throw new Told(`No ${include_unrated ? '' : 'rated '}${speed ? speed + ' ' : ''}games were found for ${user} on ${site === 'lichess' ? 'Lichess' : 'Chess.com'}.${include_unrated ? '' : ' Set include_unrated to true to look at casual games too.'}`);
  return { games: out, complete, user };
}
