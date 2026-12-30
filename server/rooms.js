import { Room } from './room.js';
import { TICK_MS, EMPTY_ROOM_MS } from '../shared/constants.js';

// No 0/O or 1/I, so a code read aloud across the room is typed correctly.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export class Rooms {
  constructor({ send, now = () => Date.now(), rand = Math.random }) {
    this.send = send;
    this.now = now;
    this.rand = rand;
    this.rooms = new Map();
  }

  create() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => ALPHABET[Math.floor(this.rand() * ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room({ code, send: this.send, now: this.now, rand: this.rand });
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    return typeof code === 'string' ? this.rooms.get(code.toUpperCase()) : undefined;
  }

  tick() {
    const now = this.now();
    for (const [code, room] of this.rooms) {
      if (room.isEmpty() && room.emptySince != null && now - room.emptySince > EMPTY_ROOM_MS) {
        this.rooms.delete(code);
        continue;
      }
      room.tick();
    }
  }

  start() {
    this.timer = setInterval(() => this.tick(), TICK_MS);
    return this;
  }

  stop() {
    clearInterval(this.timer);
  }
}
