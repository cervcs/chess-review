import { load, Told } from './games.js';
import { openings, matching, compare, record, habits, line, span } from './stats.js';
import { reviewOne, patterns } from './review.js';

const S = (description, more = {}) => ({ type: 'string', description, ...more }), N = (description, min, max, def) => ({ type: 'integer', description, minimum: min, maximum: max, default: def });
const who = { username: S("The player's username"), site: S('Where the games were played', { enum: ['chess.com', 'lichess'], default: 'chess.com' }) };
const scope = { speed: S('Only this time control. Leave out for all', { enum: ['bullet', 'blitz', 'rapid', 'classical', 'daily'] }), max_games: N('How many recent games to use. Lichess allows at most 300', 10, 1000, 300), include_unrated: { type: 'boolean', description: 'Count casual games too', default: false } };
const color = S('Only games with this colour', { enum: ['white', 'black'] });
const side = (l, c) => c ? l.filter(g => g.c === c[0]) : l;
const tool = (name, title, description, props, required, run) => ({ name, title, description, inputSchema: { type: 'object', properties: props, required, additionalProperties: false }, annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }, run });
const pick = (l, a) => side(l, a.color).filter(g => !a.result || g.res === { won: 1, drew: .5, lost: 0 }[a.result]);
const result = S('Only games with this result', { enum: ['won', 'drew', 'lost'] });
const note = (d, l) => ({ sample: span(l), older_games_exist: !d.complete });

export const TOOLS = [
  tool('openings_report', 'Openings report', "How a player scores with each opening, as White and as Black. Use for questions such as which openings suit me, or what should I stop playing.", { ...who, ...scope, color, min_games: N('Leave out openings played fewer times than this', 1, 100, 5), detail: { type: 'boolean', description: 'Split each opening into its variations', default: false } }, ['username'],
    async a => { const d = await load(a); return { ...note(d, d.games), ...openings(d.games, a) }; }),
  tool('compare_openings', 'Compare two openings', 'Compares results with two openings, allowing for opponent strength, and says whether the difference is real or could be luck. Use when someone asks if they do better with X or Y.', { ...who, ...scope, first: S('Opening name, such as Caro-Kann'), second: S('Opening name, such as Pirc'), color }, ['username', 'first', 'second'],
    async a => {
      const d = await load({ max_games: 1000, ...a }), out = { ...note(d, d.games) };
      for (const c of a.color ? [a.color] : ['white', 'black']) {
        const l = side(d.games, c), [x, y] = [a.first, a.second].map(n => matching(l, n)); if (!x.length && !y.length) continue;
        const show = (n, g) => ({ opening: n, ...(g.length ? record(g) : { games: 0 }), recent_losses: g.filter(v => v.res === 0).slice(0, 3).map(line), recent_wins: g.filter(v => v.res === 1).slice(0, 2).map(line) });
        out['as_' + c] = { first: show(a.first, x), second: show(a.second, y), verdict: compare(x, y, a.first, a.second) };
      }
      if (!out.as_white && !out.as_black) throw new Told(`Neither opening turned up in these ${d.games.length} games. Openings this player uses: ${[...new Set(d.games.map(g => g.opening.split(':')[0]))].slice(0, 15).join(', ')}.`);
      return out;
    }),
  tool('playing_habits', 'Playing habits', 'Results by colour, time control, opponent strength, time of day, weekday, game length, position in a sitting and after a win or loss, plus how games end and rating by month. Use for questions about tilt, when to play, or whether someone is improving.', { ...who, ...scope, timezone: S('IANA time zone for time of day, such as Europe/Dublin', { default: 'UTC' }) }, ['username'],
    async a => { const d = await load(a); try { return { ...note(d, d.games), ...habits(d.games, a.timezone) }; } catch (e) { if (e instanceof RangeError) throw new Told('That time zone was not recognised. Use a name such as Europe/Dublin.'); throw e; } }),
  tool('list_games', 'List games', 'Lists games with links, newest first. Use it to find a game to review or to show examples.', { ...who, ...scope, color, result, opening: S('Only games whose opening name contains this'), opponent: S('Only games against this player'), limit: N('How many to list', 1, 50, 10) }, ['username'],
    async a => { const d = await load(a); let l = pick(d.games, a); if (a.opening) l = matching(l, a.opening); if (a.opponent) l = l.filter(g => g.vs.toLowerCase() === a.opponent.toLowerCase()); return { ...note(d, d.games), matching: l.length, games: l.slice(0, a.limit ?? 10).map(line) }; }),
  tool('review_game', 'Review one game', 'Has Stockfish check every move of one game: accuracy, mistakes with the better move and the reason, and standout moves. Leave game_url out for the latest game. Can take up to a minute.', { ...who, game_url: S('Link to one of this player\'s games, from list_games'), speed: scope.speed }, ['username'],
    async a => {
      const d = await load({ ...a, include_unrated: true, max_games: a.game_url ? 1000 : 10 }), id = a.game_url?.match(/([A-Za-z0-9]{6,})(?:[/?#].*)?$/)?.[1], g = a.game_url ? d.games.find(x => x.url === a.game_url || (id && x.url.split('/').pop().startsWith(id.slice(0, x.url.includes('lichess') ? 8 : 99)))) : d.games[0];
      if (!g) throw new Told("That game wasn't found among this player's recent games. Use list_games to get a link.");
      return { game: line(g), ...await reviewOne(g) };
    }),
  tool('mistake_patterns', 'Mistake patterns', 'Has Stockfish scan several recent games and counts the kinds of mistake that keep coming back, and in which phase. Use for what should I practise. Takes up to a minute, so ask for few games.', { ...who, speed: scope.speed, color, result, opening: S('Only games whose opening name contains this'), games: N('How many games to scan', 1, 15, 8) }, ['username'],
    async a => { const d = await load({ ...a, max_games: 300 }); let l = pick(d.games, a); if (a.opening) l = matching(l, a.opening); l = l.slice(0, a.games ?? 8); if (!l.length) throw new Told('No games match those filters.'); return patterns(l); }),
];
export const INSTRUCTIONS = `Chess coaching facts from a player's own public games on Chess.com or Lichess. If you don't know the username and site, ask once.
Every number comes from these tools: never estimate a win rate, evaluation or best move yourself.
score_pct counts a win as 1 and a draw as half. vs_expected_pct is how far that is above or below what the ratings predict, so it is the fairest way to compare. margin_pct is the 95% margin on it: if the margin is bigger than the difference, say it could be luck.
Always give the number of games behind a claim, and say plainly when there are too few. Looking at many groups at once will always turn up some that look good or bad by chance.
For what to work on, use openings_report and playing_habits first, then mistake_patterns, then review_game on one telling game. Finish with one or two things to practise, and link the games you mention.`;
export async function call(name, args = {}) {
  const t = TOOLS.find(t => t.name === name); if (!t) return null;
  const bad = m => ({ isError: true, content: [{ type: 'text', text: m }] }), p = t.inputSchema.properties;
  for (const k of t.inputSchema.required) if (!args[k]) return bad(`Please give ${k}.`);
  for (const [k, v] of Object.entries(args)) { const s = p[k]; if (!s) return bad(`${name} has no setting called ${k}.`); if (v == null) { delete args[k]; continue; } if (s.enum && !s.enum.includes(v)) return bad(`${k} must be one of: ${s.enum.join(', ')}.`); if (s.type === 'integer') { if (!Number.isFinite(+v)) return bad(`${k} must be a number.`); args[k] = Math.max(s.minimum, Math.min(s.maximum, Math.round(+v))); } if (s.type === 'string' && (typeof v !== 'string' || v.length > 200)) return bad(`${k} must be short text.`); }
  try { return { content: [{ type: 'text', text: JSON.stringify(await t.run(args)) }] }; }
  catch (e) { if (e instanceof Told) return bad(e.message); console.error(name, e); return bad('Something went wrong working that out. Try again, or with fewer games.'); }
}
