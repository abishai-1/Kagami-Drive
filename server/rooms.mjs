// Two-player rooms over WebSocket, written against Node only so the server needs no packages.
// The server never runs the game: it pairs two players by code, passes messages on and keeps a shared clock.
import { createHash, randomInt } from 'node:crypto';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX_BYTES = 16384, MAX_RATE = 90, MAX_CLIENTS = 400, KEEP = 60000;
const cleanName = (s) => String(s ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) || 'Driver';

function frame(op, data) {
  const n = data.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : null;
  if (!head) throw new Error('message too long');
  return Buffer.concat([head, data]);
}

// One browser connection. Calls onText for each complete message and onClose once.
class Peer {
  constructor(socket, onText, onClose) {
    Object.assign(this, { socket, onText, onClose, buf: Buffer.alloc(0), parts: [], size: 0, alive: true, closed: false, count: 0, misses: 0 });
    socket.setNoDelay(true); socket.setTimeout(0);
    socket.on('data', (d) => { try { this.read(d); } catch { this.close(1002); } });
    socket.on('error', () => this.gone()); socket.on('close', () => this.gone()); socket.on('end', () => this.gone());
  }
  read(d) {
    this.alive = true; this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    while (!this.closed && this.buf.length >= 2) {
      const b = this.buf, fin = b[0] & 0x80, op = b[0] & 15; let n = b[1] & 127, at = 2;
      if (b[0] & 0x70 || !(b[1] & 0x80) || n === 127) return this.close(1002);
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; }
      if (n + this.size > MAX_BYTES || (op >= 8 && (n > 125 || !fin))) return this.close(1009);
      if (b.length < at + 4 + n) return;
      const mask = b.subarray(at, at + 4), data = Buffer.from(b.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(at + 4 + n);
      if (op === 8) return this.close(1000);
      if (op === 9) { this.socket.write(frame(10, data)); continue; }
      if (op === 10) continue;
      if (op !== (this.parts.length ? 0 : 1)) return this.close(1003);
      this.parts.push(data); this.size += n;
      if (!fin) { if (this.parts.length > 64) return this.close(1009); continue; }
      const text = Buffer.concat(this.parts).toString('utf8'); this.parts = []; this.size = 0;
      if (++this.count > MAX_RATE * 2) return this.close(1008);
      this.onText(text);
    }
  }
  // Old positions are useless, so skip sending when a slow connection has a backlog.
  send(o, droppable = false) { if (this.closed || (droppable && this.socket.writableLength > 65536)) return; this.socket.write(frame(1, Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)))); }
  close(code) { if (this.closed) return; try { this.socket.end(frame(8, Buffer.from([code >> 8, code & 255]))); } catch { /* already gone */ } this.gone(); setTimeout(() => this.socket.destroy(), 1000).unref(); }
  gone() { if (this.closed) return; this.closed = true; this.onClose(); }
}

// Adds online play to any Node http server.
export function attachRooms(server, { path = '/play' } = {}) {
  const rooms = new Map(), peers = new Set();
  const newCode = () => { let c; do c = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(c)); return c; };

  const leave = (p) => {
    const room = p.room; if (!room) return; p.room = null; room.players = room.players.filter((q) => q !== p); room.emptyAt = Date.now();
    for (const q of room.players) q.send({ t: 'peer', name: null, host: true });
  };
  const enter = (p, room) => {
    room.players.push(p); p.room = room; const other = room.players.find((q) => q !== p);
    p.send({ t: 'room', code: room.code, host: room.players[0] === p, peer: other?.name ?? null });
    other?.send({ t: 'peer', name: p.name, host: room.players[0] === other });
  };
  const handle = (p, text) => {
    let m; try { m = JSON.parse(text); } catch { return p.close(1007); }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'msg') { const other = p.room?.players.find((q) => q !== p); if (other && m.d && typeof m.d === 'object') other.send({ t: 'msg', d: m.d }, m.d.k === 's'); }
    else if (m.t === 'ping') p.send({ t: 'pong', c: Number(m.c) || 0, s: Date.now() });
    else if (m.t === 'create') { leave(p); p.name = cleanName(m.name); const room = { code: newCode(), players: [], emptyAt: 0 }; rooms.set(room.code, room); enter(p, room); }
    else if (m.t === 'join') {
      if (++p.tries > 12) return p.close(1008); // no guessing codes
      const room = rooms.get(String(m.code ?? '').toUpperCase()); p.name = cleanName(m.name);
      if (!room) p.send({ t: 'error', text: 'No room has that code. Check it with your friend.' });
      else if (room !== p.room && room.players.length >= 2) p.send({ t: 'error', text: 'That room already has two players.' });
      else if (room !== p.room) { leave(p); enter(p, room); }
    } else if (m.t === 'leave') leave(p);
  };

  server.on('upgrade', (req, socket) => {
    if ((req.url ?? '').split('?')[0] !== path) return; // the dev server has its own connections
    const key = req.headers['sec-websocket-key'], hosts = [req.headers.host, req.headers['x-forwarded-host']]; let from = null; try { from = req.headers.origin ? new URL(req.headers.origin).host : null; } catch { from = 'bad'; }
    const refuse = (why) => { socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`); };
    if (!key || req.headers['sec-websocket-version'] !== '13') return refuse('400 Bad Request');
    if (from && !hosts.includes(from)) return refuse('403 Forbidden'); // only pages from this site
    if (peers.size >= MAX_CLIENTS) return refuse('503 Service Unavailable');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
    const p = new Peer(socket, (text) => handle(p, text), () => { leave(p); peers.delete(p); }); p.tries = 0; peers.add(p);
  });
  const second = setInterval(() => { for (const p of peers) p.count = Math.max(0, p.count - MAX_RATE); }, 1000);
  const beat = setInterval(() => {
    for (const p of peers) { if (!p.alive) { p.close(1001); p.socket.destroy(); continue; } p.alive = false; p.socket.write(frame(9, Buffer.alloc(0))); }
    for (const [code, r] of rooms) if (!r.players.length && Date.now() - r.emptyAt > KEEP) rooms.delete(code);
  }, 15000);
  second.unref(); beat.unref();
  return { rooms, peers, close() { clearInterval(second); clearInterval(beat); for (const p of [...peers]) { p.close(1001); p.socket.destroy(); } } };
}
