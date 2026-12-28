// Connection to the room server: create or join by code, talk to the friend, share a clock, reconnect after a drop.
export class Online {
  // on: { status(), message(data), error(text), peer(name or null) }
  constructor(url, on) { Object.assign(this, { url, on, ws: null, code: null, host: false, peer: null, name: 'Driver', offset: 0, rtt: Infinity, tries: 0, wanted: null }); }

  get connected() { return !!this.code && this.ws?.readyState === 1; }
  get together() { return this.connected && !!this.peer; }
  now() { return performance.now() + this.offset; }

  create(name) { this.name = name; this.open({ t: 'create', name }); }
  join(code, name) { this.name = name; this.open({ t: 'join', code, name }); }
  leave() { this.wanted = null; const ws = this.ws; this.ws = null; this.drop(); if (ws) { ws.onclose = ws.onmessage = null; ws.close(); } this.on.status(); }
  send(d) { if (this.together) this.ws.send(JSON.stringify({ t: 'msg', d })); }

  open(first) {
    if (this.ws) { this.ws.onclose = this.ws.onmessage = null; this.ws.close(); }
    this.drop(); this.wanted = first; this.rtt = Infinity; this.busy = true; this.on.status();
    const ws = (this.ws = new WebSocket(this.url));
    ws.onopen = () => { ws.send(JSON.stringify(first)); this.ping(); };
    ws.onmessage = (e) => { if (ws === this.ws) this.receive(e.data); };
    ws.onclose = () => {
      if (ws !== this.ws) return; const code = this.code ?? this.lastCode; this.ws = null; this.drop();
      if (code && this.wanted && this.tries++ < 6) { this.busy = true; this.again = true; this.lastCode = code; setTimeout(() => { if (!this.ws && this.wanted) this.open({ t: 'join', code, name: this.name }); }, 600 * this.tries); }
      else { this.busy = false; this.wanted = null; this.lastCode = null; this.tries = 0; this.on.error(code ? 'The connection was lost.' : 'Could not reach the game server.'); }
      this.on.status();
    };
  }
  drop() { clearTimeout(this.timer); const had = this.peer; this.code = this.peer = null; this.host = false; this.busy = false; if (had) this.on.peer(null, had); }
  ping() { clearTimeout(this.timer); if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'ping', c: performance.now() })); this.timer = setTimeout(() => this.ping(), this.rtt === Infinity ? 200 : 1500); }

  receive(text) {
    let m; try { m = JSON.parse(text); } catch { return; }
    if (m.t === 'msg') this.on.message(m.d);
    else if (m.t === 'pong') {
      // The quickest round trip gives the best estimate of the server clock; age it so slow drift is followed.
      const t = performance.now(), rtt = t - m.c; this.lag = rtt; this.rtt = this.rtt === Infinity ? Infinity : this.rtt + 0.5;
      if (rtt <= this.rtt) { this.rtt = rtt; this.offset = m.s + rtt / 2 - t; }
    } else if (m.t === 'room') { this.code = this.lastCode = m.code; this.host = m.host; this.peer = m.peer; this.busy = this.again = false; this.tries = 0; this.on.status(); if (m.peer) this.on.peer(m.peer); }
    else if (m.t === 'peer') { const had = this.peer; this.peer = m.name; this.host = m.host; this.on.status(); this.on.peer(m.name, had); }
    else if (m.t === 'error') { this.busy = false; this.wanted = this.lastCode = null; const ws = this.ws; this.ws = null; ws.onclose = null; ws.close(); clearTimeout(this.timer); this.on.error(m.text); this.on.status(); }
  }
}
