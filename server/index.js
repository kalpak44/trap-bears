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

wss.on('connection', (ws) => {
  let hello = null;
  let room = null;
  let playerId = null;

  const bind = (target) => {
    const res = target.join(hello.token, hello.name);
    if (res.error) {
      ws.send(JSON.stringify({ t: 'error', msg: res.error }));
      return;
    }
    room = target;
    playerId = res.player.id;
    const old = sockets.get(playerId);
    if (old && old !== ws) old.close();
    sockets.set(playerId, ws);
    room.resync(playerId);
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
      hello = { token: msg.token, name: msg.name };
      return;
    }
    if (!hello) return;
    if (msg.t === 'create' && !room) {
      bind(rooms.create());
    } else if (msg.t === 'join' && !room) {
      const target = rooms.get(msg.code);
      if (target) bind(target);
      else ws.send(JSON.stringify({ t: 'error', msg: 'Комната не найдена' }));
    } else if (msg.t === 'leave' && room) {
      room.leave(playerId);
      sockets.delete(playerId);
      room = null;
      playerId = null;
    } else if (room) {
      room.handle(playerId, msg);
    }
  });

  ws.on('close', () => {
    if (room && sockets.get(playerId) === ws) {
      sockets.delete(playerId);
      room.leave(playerId);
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
