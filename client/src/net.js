// One WebSocket, reopened with backoff. After a drop it rejoins the same room with the
// same token, so a phone that sleeps for a moment returns to its own bear.
export class Net {
  constructor(token, onMessage, onStatus) {
    this.token = token;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.queue = [];
    this.room = null;
    this.name = '';
    this.retry = 0;
    this.open();
  }

  open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.raw({ t: 'hello', token: this.token, name: this.name });
      if (this.room) this.raw({ t: 'join', code: this.room });
      for (const m of this.queue.splice(0)) this.raw(m);
      this.onStatus(true);
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(e.data));
      } catch {
        /* ignore a malformed frame */
      }
    };
    ws.onclose = () => {
      this.onStatus(false);
      const wait = Math.min(5000, 300 * 2 ** this.retry++);
      setTimeout(() => this.open(), wait);
    };
  }

  raw(m) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  send(m) {
    if (this.ws.readyState === WebSocket.OPEN) this.raw(m);
    else if (m.t !== 'input') this.queue.push(m);
  }

  hello(name) {
    this.name = name;
    this.send({ t: 'hello', token: this.token, name });
  }
}
