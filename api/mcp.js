// The connector's address: /mcp. Speaks the Model Context Protocol over plain HTTP, and keeps nothing between requests.
import { TOOLS, INSTRUCTIONS, call } from '../server/tools.js';

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'], CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const reply = (body, status = 200) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { ...CORS, ...(body == null ? {} : { 'content-type': 'application/json' }) } });
async function answer(m) {
  if (m?.jsonrpc !== '2.0' || typeof m.method !== 'string') return m && 'id' in m && ('result' in m || 'error' in m) ? null : { jsonrpc: '2.0', id: m?.id ?? null, error: { code: -32600, message: 'Not a valid request' } };
  if (m.id === undefined) return null; // a notification needs no answer
  const ok = result => ({ jsonrpc: '2.0', id: m.id, result }), no = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
  if (m.method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'chess-review', title: 'Chess Review', version: '1.0.0' }, instructions: INSTRUCTIONS });
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
  if (m.method === 'tools/call') { const r = await call(m.params?.name, { ...m.params?.arguments }); return r ? ok(r) : no(-32602, 'There is no such tool'); }
  return no(-32601, 'Method not found');
}
export async function POST(req) {
  let m; try { m = JSON.parse(await req.text()); } catch { return reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That was not valid JSON' } }, 400); }
  if (Array.isArray(m)) { if (!m.length || m.length > 10) return reply({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send 1 to 10 requests at a time' } }, 400); const l = (await Promise.all(m.map(answer))).filter(Boolean); return l.length ? reply(l) : reply(null, 202); }
  const r = await answer(m); return r ? reply(r) : reply(null, 202);
}
export const OPTIONS = () => reply(null, 204);
export const GET = () => new Response('This is the address of the Chess Review connector. Add it to your AI app as a custom connector.', { status: 405, headers: { ...CORS, allow: 'POST, OPTIONS', 'content-type': 'text/plain' } });
export const DELETE = () => reply(null, 405);
