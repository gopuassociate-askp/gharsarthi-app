// Saathi Games online rooms server.
// Does what the games used Supabase Realtime for: phones join a room by its code, see who else is
// in the room (presence), and pass messages (dice, moves, chat) to the other phones in that room.
// The room creator's phone runs the game; this server only relays. Nothing is stored on disk.
//
// Run:   PORT=8787 node saathi-server.js      (listens on 127.0.0.1; nginx adds https/wss in front)
// Check: curl http://127.0.0.1:8787/health   ->  ok

'use strict';
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = +process.env.PORT || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_PLAYERS_PER_ROOM = 8;       // 4 seats, plus a little room for reconnects
const MAX_ROOMS = 5000;
const MAX_MESSAGE_BYTES = 64 * 1024;  // a full game state fits easily
const MAX_META_BYTES = 1024;          // name, avatar, coins
const RATE_PER_SECOND = 40;           // messages a phone may send each second
const ROOM_NAME = /^saathi-[a-z]{2,12}-\d{4}$/;   // e.g. saathi-ludo-1234, saathi-biz-5678
const KEY_NAME = /^[A-Za-z0-9_-]{4,64}$/;

const rooms = new Map();   // room name -> { clients: Set<ws>, meta: Map<key, meta> }

function send(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function presence(room) {
  const r = rooms.get(room); if (!r) return;
  const state = {}; for (const [k, m] of r.meta) state[k] = m;
  for (const c of r.clients) send(c, { t: 'presence', state });
}
function leave(ws) {
  const room = ws.room; if (!room) return;
  const r = rooms.get(room); ws.room = null; if (!r) return;
  r.clients.delete(ws);
  // forget this player unless the same player is still connected another way
  if (ws.key && ![...r.clients].some(c => c.key === ws.key)) r.meta.delete(ws.key);
  if (!r.clients.size) rooms.delete(room); else presence(room);
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
  res.writeHead(200, { 'content-type': 'text/plain' }); res.end('Saathi Games server');
});
const wss = new WebSocketServer({ server, maxPayload: MAX_MESSAGE_BYTES });

wss.on('connection', ws => {
  ws.alive = true; ws.room = null; ws.key = null; ws.tokens = RATE_PER_SECOND; ws.last = Date.now();
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (data, isBinary) => {
    // simple rate limit: a token bucket of RATE_PER_SECOND messages
    const now = Date.now(); ws.tokens = Math.min(RATE_PER_SECOND, ws.tokens + (now - ws.last) / 1000 * RATE_PER_SECOND); ws.last = now;
    if (ws.tokens < 1) return; ws.tokens -= 1;
    if (isBinary) return;
    let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join') {
      if (typeof m.room !== 'string' || !ROOM_NAME.test(m.room) || typeof m.key !== 'string' || !KEY_NAME.test(m.key)) { send(ws, { t: 'error', why: 'bad room' }); return; }
      leave(ws);
      let r = rooms.get(m.room);
      if (!r) { if (rooms.size >= MAX_ROOMS) { send(ws, { t: 'error', why: 'busy' }); return; } r = { clients: new Set(), meta: new Map() }; rooms.set(m.room, r); }
      if (r.clients.size >= MAX_PLAYERS_PER_ROOM) { send(ws, { t: 'error', why: 'full' }); return; }
      ws.room = m.room; ws.key = m.key; r.clients.add(ws);
      send(ws, { t: 'joined' }); presence(m.room);
      return;
    }
    if (!ws.room) return;
    const r = rooms.get(ws.room); if (!r) return;
    if (m.t === 'track') {
      const meta = m.meta && typeof m.meta === 'object' ? m.meta : null;
      if (!meta || JSON.stringify(meta).length > MAX_META_BYTES) return;
      r.meta.set(ws.key, meta); presence(ws.room);
    } else if (m.t === 'untrack') {
      r.meta.delete(ws.key); presence(ws.room);
    } else if (m.t === 'bc') {
      if (typeof m.event !== 'string' || m.event.length > 32) return;
      const out = JSON.stringify({ t: 'bc', event: m.event, payload: m.payload });
      for (const c of r.clients) if (c !== ws && c.readyState === 1) c.send(out);   // not back to the sender
    } else if (m.t === 'leave') {
      leave(ws);
    }
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => leave(ws));
});

// drop phones that went away without saying goodbye (no answer to a ping in 30 seconds)
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) { leave(ws); ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch (e) {} }
}, 30000).unref();

server.listen(PORT, HOST, () => console.log(`Saathi Games server on http://${HOST}:${PORT}`));
