// The numbers behind the answers. Everything is counted from the games: nothing here is estimated by an AI.
export const r1 = x => x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10;
const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
export const expected = g => g.me && g.opp ? 1 / (1 + 10 ** ((g.opp - g.me) / 400)) : null;
const over = g => { const e = expected(g); return e == null ? null : g.res - e; };
const margin = l => { if (l.length < 2) return null; const m = mean(l), v = l.reduce((a, b) => a + (b - m) ** 2, 0) / (l.length - 1); return 1.96 * Math.sqrt(v / l.length); };
export function record(l) {
  const n = v => l.filter(g => g.res === v).length, o = l.map(over).filter(x => x != null), acc = l.map(g => g.acc).filter(x => x != null);
  return {
    games: l.length, won: n(1), drawn: n(.5), lost: n(0), score_pct: r1(100 * mean(l.map(g => g.res))),
    vs_expected_pct: o.length ? r1(100 * mean(o)) : null, margin_pct: o.length > 1 ? r1(100 * margin(o)) : null,
    average_opponent: Math.round(mean(l.map(g => g.opp).filter(Boolean))) || null, ...(acc.length ? { site_accuracy: r1(mean(acc)), games_with_accuracy: acc.length } : {}),
    confidence: l.length < 10 ? 'too few games to judge' : l.length < 30 ? 'a hint, not proof' : 'reasonable sample',
  };
}
export const group = (l, f) => { const m = new Map(); for (const g of l) { const k = f(g); if (k != null) (m.get(k) || m.set(k, []).get(k)).push(g); } return m; };
export const family = g => g.opening.split(':')[0];
const table = (m, order) => Object.fromEntries((order ? order.filter(k => m.has(k)).map(k => [k, m.get(k)]) : [...m]).map(([k, l]) => [k, record(l)]));
const len = g => Math.ceil(g.sans.length / 2);
export const line = g => ({ url: g.url, date: new Date(g.end * 1000).toISOString().slice(0, 10), color: g.c === 'w' ? 'white' : 'black', result: g.res === 1 ? 'won' : g.res === 0 ? 'lost' : 'drew', ended_by: g.how, opponent: `${g.vs} (${g.opp ?? '?'})`, speed: g.speed, opening: g.opening, moves: len(g) });
export const span = l => ({ games: l.length, from: line(l.at(-1)).date, to: line(l[0]).date });

export function openings(l, { color, min_games = 5, detail = false }) {
  const by = c => [...group(l.filter(g => g.c === c), detail ? g => g.opening : family)].filter(([, x]) => x.length >= min_games).sort((a, b) => b[1].length - a[1].length).slice(0, 25).map(([opening, x]) => ({ opening, ...record(x), typical_loss_move: mid(x.filter(g => g.res === 0).map(len)) }));
  return { ...(color !== 'black' ? { as_white: by('w') } : {}), ...(color !== 'white' ? { as_black: by('b') } : {}) };
}
const mid = l => l.length ? l.sort((a, b) => a - b)[l.length >> 1] : null;
const plain = s => String(s).toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, '').replace(/\b(defen[cs]e|opening|game|the)\b/g, '').replace(/\s+/g, ' ').trim();
export function matching(l, name) { const q = plain(name); return q ? l.filter(g => plain(g.opening).includes(q)) : []; }
export function compare(a, b, first, second) {
  if (a.length < 10 || b.length < 10) return 'Not enough games to say. At least 10 with each are needed, and 30 is better.';
  const x = a.map(over).filter(v => v != null), y = b.map(over).filter(v => v != null); if (x.length < 10 || y.length < 10) return 'Ratings are missing for too many of these games to compare fairly.';
  const d = 100 * (mean(x) - mean(y)), z = Math.abs(d) / (100 * Math.hypot(margin(x) / 1.96, margin(y) / 1.96) || 1), who = d > 0 ? first : second;
  return z >= 1.96 ? `A real difference: the ${who} games go better by about ${r1(Math.abs(d))} points per 100 games, after allowing for opponent strength.` : z >= 1.28 ? `Leaning towards ${who} by about ${r1(Math.abs(d))} points per 100 games, after allowing for opponent strength, but it could still be luck.` : `No clear difference. The gap of ${r1(Math.abs(d))} points per 100 games is small enough to be luck.`;
}
export function habits(l, tz = 'UTC') {
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', weekday: 'short', timeZone: tz }), part = g => Object.fromEntries(fmt.formatToParts(g.end * 1000).map(p => [p.type, p.value]));
  const live = l.filter(g => g.speed !== 'daily'), old = [...live].reverse(), after = new Map(), nth = new Map(), put = (m, k, g) => (m.get(k) || m.set(k, []).get(k)).push(g); let run = 0, k = 0, prev = null;
  for (const g of old) { // a sitting is a run of games less than an hour apart
    if (!prev || g.end - prev.end > 3600) { run = 0; k = 0; } else put(after, prev.res === 1 ? 'after a win' : prev.res === 0 ? (run >= 2 ? 'after 2 or more losses in a row' : 'after one loss') : 'after a draw', g);
    k++; put(nth, k <= 3 ? 'games 1 to 3' : k <= 6 ? 'games 4 to 6' : 'game 7 onwards', g); run = g.res === 0 ? run + 1 : 0; prev = g;
  }
  const gap = g => g.me && g.opp ? (g.opp - g.me > 100 ? 'over 100 higher' : g.opp - g.me > 25 ? '26 to 100 higher' : g.opp - g.me >= -25 ? 'about equal' : g.opp - g.me >= -100 ? '26 to 100 lower' : 'over 100 lower') : null;
  const lost = l.filter(g => g.res === 0), won = l.filter(g => g.res === 1), count = x => Object.fromEntries([...group(x, g => g.how)].map(([a, b]) => [a, b.length]).sort((a, b) => b[1] - a[1]));
  return {
    overall: record(l), by_color: table(group(l, g => g.c === 'w' ? 'white' : 'black')), by_speed: table(group(l, g => g.speed)),
    by_opponent_rating: table(group(l, gap), ['over 100 higher', '26 to 100 higher', 'about equal', '26 to 100 lower', 'over 100 lower']),
    by_game_length: table(group(l, g => len(g) <= 20 ? '20 moves or fewer' : len(g) <= 40 ? '21 to 40 moves' : 'over 40 moves'), ['20 moves or fewer', '21 to 40 moves', 'over 40 moves']),
    how_losses_end: count(lost), how_wins_end: count(won),
    ...(live.length ? { live_games_only: { by_time_of_day: table(group(live, g => { const h = +part(g).hour; return h < 6 ? 'night (0 to 6)' : h < 12 ? 'morning (6 to 12)' : h < 18 ? 'afternoon (12 to 18)' : 'evening (18 to 24)'; })), by_weekday: table(group(live, g => part(g).weekday), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']), timezone: tz, by_previous_result_in_same_sitting: table(after), by_position_in_sitting: table(nth, ['games 1 to 3', 'games 4 to 6', 'game 7 onwards']) } } : {}),
    rating_by_month: Object.fromEntries([...group(l.filter(g => g.me), g => g.speed)].map(([s, x]) => [s, Object.fromEntries([...group(x, g => line(g).date.slice(0, 7))].slice(0, 12).reverse().map(([m, y]) => [m, { last_rating: y[0].me, games: y.length, score_pct: r1(100 * mean(y.map(g => g.res))) }]))])),
  };
}
