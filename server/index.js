import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Rooms } from './rooms.js';

const PORT = Number(process.env.PORT ?? 8080);
const STATIC_DIR = path.resolve(process.env.STATIC_DIR ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

// A malicious or buggy client must not be able to make the server buffer megabytes.
const MAX_MESSAGE_BYTES = 4096;

const sockets = new Map();
const rooms = new Rooms({
  dev: process.argv.includes('--dev'),
  send(playerId, msg) {
    const ws = sockets.get(playerId);
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  },
}).start();

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
    return;
  }
  const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(STATIC_DIR, rel);
  if (!file.startsWith(STATIC_DIR)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
  } catch {
    file = path.join(STATIC_DIR, 'index.html');
  }
  try {
    const body = await readFile(file);
    const ext = path.extname(file);
    // Vite fingerprints everything under assets/, so those can be cached for good.
    const cache = rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': cache });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}

const server = http.createServer((req, res) => {
  serveStatic(req, res).catch(() => res.writeHead(500).end());
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });

const send = (ws, msg) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(msg));

// Sockets on the home screen get the room list pushed whenever it changes, never polled,
// so the list only redraws when something about it really changed.
let lastList = '';
function pushRooms(force) {
  const list = JSON.stringify(rooms.list());
  if (list === lastList && !force) return;
  lastList = list;
  for (const ws of wss.clients) if (!ws.state?.room) ws.readyState === ws.OPEN && ws.send(`{"t":"rooms","list":${list}}`);
}
setInterval(pushRooms, 500);

wss.on('connection', (ws) => {
  const st = { hello: null, room: null, playerId: null };
  ws.state = st;
  send(ws, { t: 'rooms', list: rooms.list() });

  const bind = (target) => {
    const res = target.join(st.hello.token, st.hello.name);
    if (res.error) {
      send(ws, { t: 'error', msg: res.error });
      return;
    }
    st.room = target;
    st.playerId = res.player.id;
    const old = sockets.get(st.playerId);
    if (old && old !== ws) old.close();
    sockets.set(st.playerId, ws);
    target.resync(st.playerId);
    pushRooms();
  };

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') {
      if (typeof msg.token !== 'string' || msg.token.length < 8 || msg.token.length > 64) return;
      st.hello = { token: msg.token, name: msg.name };
      return;
    }
    if (msg.t === 'delete') {
      for (const id of rooms.remove(msg.code)) {
        const other = sockets.get(id);
        sockets.delete(id);
        if (!other) continue;
        other.state.room = null;
        other.state.playerId = null;
        send(other, { t: 'kicked', msg: 'Комнату удалили' });
      }
      pushRooms(true);
      return;
    }
    if (!st.hello) return;
    if (msg.t === 'create' && !st.room) {
      bind(rooms.create());
    } else if (msg.t === 'join' && !st.room) {
      const target = rooms.get(msg.code);
      if (target) bind(target);
      else send(ws, { t: 'error', msg: 'Комната не найдена' });
    } else if (msg.t === 'leave' && st.room) {
      st.room.leave(st.playerId);
      sockets.delete(st.playerId);
      st.room = null;
      st.playerId = null;
      pushRooms(true);
    } else if (st.room) {
      st.room.handle(st.playerId, msg);
    }
  });

  ws.on('close', () => {
    if (st.room && sockets.get(st.playerId) === ws) {
      sockets.delete(st.playerId);
      st.room.leave(st.playerId);
    }
  });
});

server.listen(PORT, () => console.log(`trap-bears listening on :${PORT}`));

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    rooms.stop();
    wss.close();
    server.close(() => process.exit(0));
  });
}
