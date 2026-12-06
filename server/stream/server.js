'use strict';
// SadaSneha: Sneha's reply as it is written (runs next to n8n on our server; reached at https://<domain>/stream/talk).
// 1. n8n prepares the turn exactly as always (who it is, what was heard, her instructions) and hands back
//    the request for Claude – only to this service, over the server's inside network.
// 2. Claude writes her reply word by word; as soon as her first sentence is complete, n8n cleans it with the
//    same rules as every reply and voices it, and the phone starts playing it while Claude is still writing.
// 3. The whole reply then goes through n8n as before (every check, the talk log, memory, notes to the family),
//    and the phone plays what is left. If anything here fails, n8n answers the usual way.
// Nothing is written to disk or logged here: no words, no codes. The Claude key comes from the server's .env.
const http = require('http');
const { firstCut } = require('./cut.js');
const INSIDE = process.env.N8N_INSIDE || 'http://n8n:5678/webhook/app-talk-inside';
const CLAUDE = process.env.CLAUDE_URL || 'https://api.anthropic.com/v1/messages';
const KEY = process.env.ANTHROPIC_API_KEY || '';
const PORT = Number(process.env.PORT || 8080);
const MAX_BODY = 15 * 1024 * 1024;

async function inside(body, ms) {
  const r = await fetch(INSIDE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms || 30000) });
  return r.json();
}
// Claude's server-sent events, one JSON object at a time
async function* events(res) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      buf = buf.slice(i + 2);
      if (data) { try { yield JSON.parse(data); } catch (e) { /* not JSON: skip */ } }
    }
  }
}
async function talk(body, send) {
  // the phone never sets the inside steps itself
  const { stage, pre_reply, spoken_raw, first_ctx, ...b } = body || {};
  const prep = await inside({ ...b, stage: 'prep' });
  if (!prep || !prep.prep) { send({ type: 'final', ...(prep || { ok: false }) }); return; }
  const rest = { ...b, audio: undefined, mime: undefined, text: prep.heard, stage: 'finish' };
  if (!KEY) { send({ type: 'final', ...(await inside(rest)) }); return; }
  let raw = '', stop = null, usage = {}, cut = '', first = Promise.resolve(''), ok = false;
  try {
    const res = await fetch(CLAUDE, { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ ...prep.claude, stream: true }), signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('claude ' + res.status);
    for await (const e of events(res)) {
      if (e.type === 'message_start') usage = { ...((e.message || {}).usage || {}) };
      else if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') {
        raw += e.delta.text;
        if (!cut && (cut = firstCut(raw))) {
          first = inside({ stage: 'first', text: cut, ctx: prep.ctx }, 15000)
            .then((r) => { if (r && r.text && r.audio) { send({ type: 'first', text: r.text, audio: r.audio, mime: 'audio/mpeg' }); return r.text; } return ''; })
            .catch(() => '');
        }
      } else if (e.type === 'message_delta') { stop = (e.delta || {}).stop_reason || stop; usage = { ...usage, ...(e.usage || {}) }; }
      else if (e.type === 'error') throw new Error('claude stream');
    }
    ok = stop !== null;
  } catch (err) { ok = false; }
  // the whole reply through n8n (in parallel with voicing the first sentence); without a finished reply, n8n thinks itself
  const fin = inside({ ...rest, pre_reply: ok ? { content: [{ type: 'text', text: raw }], stop_reason: stop, usage } : undefined, spoken_raw: cut || undefined }, 40000)
    .catch(() => ({ ok: false, why: 'stream' }));
  const spoken = await first;
  const j = await fin;
  send({ type: 'final', ...j, first_sent: !!spoken });
}
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  const url = String(req.url || '').split('?')[0];
  if (req.method === 'GET' && url === '/stream/health') { res.writeHead(200, { ...CORS, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, key: !!KEY })); return; }
  if (req.method !== 'POST' || url !== '/stream/talk') { res.writeHead(404, CORS); res.end(); return; }
  const parts = []; let size = 0, big = false;
  req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { big = true; req.destroy(); } else parts.push(c); });
  req.on('end', async () => {
    if (big) return;
    let body; try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch (e) { res.writeHead(400, CORS); res.end(); return; }
    res.writeHead(200, { ...CORS, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const send = (o) => { try { res.write(JSON.stringify(o) + '\n'); } catch (e) { /* the phone went away */ } };
    try { await talk(body, send); } catch (e) { send({ type: 'final', ok: false, why: 'stream' }); }
    res.end();
  });
});
if (require.main === module) server.listen(PORT, () => console.log('stream: listening on ' + PORT + (KEY ? '' : ' (no Claude key: n8n thinks as before)')));
module.exports = { server, talk };
