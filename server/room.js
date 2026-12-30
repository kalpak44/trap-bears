import {
  PHASE,
  PHASE_MS,
  PLAYER,
  TRAP,
  FIGHT,
  PICKUP,
  TILE,
  MIN_PLAYERS,
  MAX_PLAYERS,
  CUTSCENE_MS,
  SAVE_CUTSCENE_MS,
  FURNITURE_RULES,
  JUMP,
  KO_CUTSCENE_MS,
  KO,
  DOOR_CUTSCENE_MS,
  DISCONNECT_GRACE_MS,
} from '../shared/constants.js';
import { generateMaze, mirror, tileAt, zoneOf } from '../shared/maze.js';
import { move, clampInput } from '../shared/physics.js';
import { ITEMS, ZONE_LOADOUT, HUNT_LOADOUT, RESPAWN_LOADOUT, COUNTERS, KEYS_NEEDED, EMPTY_SHARE } from '../shared/items.js';
import { defaultLook, sanitizeLook } from '../shared/looks.js';
import { LINES, caption } from './lines.js';
import { createFight, stepFight, fightView } from './fight.js';

// Two players face each other across a neutral zone; three or four fill zones in order.
const SLOT_ORDER = { 2: [0, 3], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

// Every placed trap hides among identical disguise patches; leaves place patches alone.
const MASKS_PER_TRAP = 2;
const MASKS_PER_BLUFF = 3;
const MASK_REACH = 3;

// Shortens every phase for local testing; production leaves it unset.
const PHASE_SCALE = Number(process.env.PHASE_SCALE ?? 1) || 1;
const phaseMs = (name) => PHASE_MS[name] * PHASE_SCALE;

// A single long stall (GC, a busy node) must not teleport bears through walls.
const MAX_STEP_MS = 100;

const center = (t) => t + 0.5;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Room {
  constructor({ code, send, rand = Math.random, now = () => Date.now() }) {
    this.code = code;
    this.sendTo = send;
    this.rand = rand;
    this.now = now;
    this.players = new Map();
    this.phase = PHASE.LOBBY;
    this.phaseEndsAt = 0;
    this.g = 0;
    this.lastReal = now();
    this.maze = null;
    this.items = new Map();
    this.furniture = new Map();
    this.doors = new Map();
    this.traps = new Map();
    this.fights = new Map();
    this.cutscene = null;
    this.cutsceneQueue = [];
    this.events = [];
    this.nextId = 1;
    this.emptySince = now();
    this.winner = null;
  }

  // --- Membership --------------------------------------------------------------------

  join(token, name) {
    let p = [...this.players.values()].find((x) => x.token === token);
    if (p) {
      p.connected = true;
      p.disconnectedAt = null;
      if (name) p.name = cleanName(name, p.name);
    } else {
      if (this.phase !== PHASE.LOBBY && this.phase !== PHASE.COUNTDOWN) return { error: 'Игра уже идёт' };
      if (this.players.size >= MAX_PLAYERS) return { error: 'Комната полная' };
      const index = this.players.size;
      p = {
        id: `p${this.nextId++}`,
        token,
        name: cleanName(name, `Мишка ${index + 1}`),
        look: defaultLook(index),
        ready: false,
        connected: true,
        disconnectedAt: null,
        slot: -1,
        input: { mx: 0, my: 0, a: 0, b: 0, s: 0, bh: false, gd: false },
      };
      this.players.set(p.id, p);
      if (this.phase === PHASE.COUNTDOWN) this.phase = PHASE.LOBBY;
    }
    this.emptySince = null;
    this.broadcastLobby();
    return { player: p };
  }

  // Sent once the caller has registered the player's socket, so a reconnecting bear
  // lands back in the running game.
  resync(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.sendTo(p.id, { t: 'joined', code: this.code, you: p.id });
    if (this.inGame() || this.phase === PHASE.OVER) this.sendStart(p);
    this.broadcastLobby();
  }

  leave(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.phase === PHASE.LOBBY || this.phase === PHASE.COUNTDOWN || this.phase === PHASE.OVER) {
      this.players.delete(id);
      if (this.phase === PHASE.COUNTDOWN) this.phase = PHASE.LOBBY;
    } else {
      p.connected = false;
      p.disconnectedAt = this.now();
      p.input = { ...p.input, mx: 0, my: 0, bh: false };
    }
    if (![...this.players.values()].some((x) => x.connected)) this.emptySince = this.now();
    this.broadcastLobby();
  }

  isEmpty() {
    return ![...this.players.values()].some((x) => x.connected);
  }

  // --- Client messages ---------------------------------------------------------------

  handle(id, msg) {
    const p = this.players.get(id);
    if (!p || !msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'look':
        if (this.phase === PHASE.LOBBY || this.phase === PHASE.COUNTDOWN) {
          p.look = sanitizeLook(msg.look, p.look);
          this.broadcastLobby();
        }
        break;
      case 'name':
        if (this.phase === PHASE.LOBBY) {
          p.name = cleanName(msg.name, p.name);
          this.broadcastLobby();
        }
        break;
      case 'ready':
        if (this.phase === PHASE.LOBBY || this.phase === PHASE.COUNTDOWN) {
          p.ready = Boolean(msg.ready);
          this.checkStart();
          this.broadcastLobby();
        }
        break;
      case 'input': {
        const { x, y } = clampInput(Number(msg.mx), Number(msg.my));
        p.input.mx = x;
        p.input.my = y;
        if (Number.isInteger(msg.a)) p.input.a = msg.a;
        if (Number.isInteger(msg.b)) p.input.b = msg.b;
        if (Number.isInteger(msg.s)) p.input.s = msg.s;
        p.input.bh = Boolean(msg.bh);
        p.input.gd = Boolean(msg.gd);
        break;
      }
      case 'select':
        if (Number.isInteger(msg.slot) && msg.slot >= 0 && msg.slot < (p.inv?.length ?? 0)) p.sel = msg.slot;
        break;
      case 'again':
        if (this.phase === PHASE.OVER) this.backToLobby();
        break;
      default:
        break;
    }
  }

  // --- Lobby -------------------------------------------------------------------------

  checkStart() {
    const list = [...this.players.values()];
    const allReady = list.length >= MIN_PLAYERS && list.every((p) => p.ready && p.connected);
    if (allReady && this.phase === PHASE.LOBBY) {
      this.phase = PHASE.COUNTDOWN;
      this.phaseEndsAt = this.g + phaseMs('countdown');
    } else if (!allReady && this.phase === PHASE.COUNTDOWN) {
      this.phase = PHASE.LOBBY;
    }
  }

  backToLobby() {
    for (const [id, p] of this.players) {
      if (!p.connected) this.players.delete(id);
      else p.ready = false;
    }
    this.phase = PHASE.LOBBY;
    this.maze = null;
    this.items.clear();
    this.furniture.clear();
    this.traps.clear();
    this.fights.clear();
    this.cutscene = null;
    this.cutsceneQueue = [];
    this.winner = null;
    this.broadcastLobby();
  }

  broadcastLobby() {
    const msg = {
      t: 'lobby',
      code: this.code,
      phase: this.phase,
      g: this.g,
      countdownEndsAt: this.phase === PHASE.COUNTDOWN ? this.phaseEndsAt : null,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        look: p.look,
        ready: p.ready,
        connected: p.connected,
      })),
    };
    for (const p of this.players.values()) this.sendTo(p.id, msg);
  }

  inGame() {
    return this.phase === PHASE.GATHER || this.phase === PHASE.HUNT || this.phase === PHASE.ESCAPE;
  }

  // --- Game setup --------------------------------------------------------------------

  startGame() {
    const seed = Math.floor(this.rand() * 2 ** 31);
    this.maze = generateMaze(seed);
    const list = [...this.players.values()];
    const slots = SLOT_ORDER[list.length];
    list.forEach((p, i) => {
      const s = this.maze.spawns[slots[i]];
      Object.assign(p, {
        slot: slots[i],
        x: center(s.x),
        y: center(s.y),
        dir: 0,
        hp: PLAYER.maxHp,
        alive: true,
        state: 'free',
        stateUntil: 0,
        slowUntil: 0,
        speedUntil: 0,
        jumpUntil: 0,
        jumpReadyAt: 0,
        blindUntil: 0,
        confusedUntil: 0,
        wetUntil: 0,
        stinkUntil: 0,
        stickyUntil: 0,
        skate: null,
        flight: null,
        immuneUntil: 0,
        slide: null,
        inv: [],
        sel: 0,
        keys: 0,
        searching: null,
        keyWarnAt: 0,
        lastA: p.input.a,
        lastB: p.input.b,
        lastS: p.input.s,
        fight: null,
      });
    });
    this.items.clear();
    this.traps.clear();
    this.fights.clear();
    this.placeFurniture();
    this.doors = new Map(this.maze.doors.map((d) => [`${d.x},${d.y}`, { ...d, rig: null }]));
    // One open phase from the first second, with no clock: the round ends only when a bear
    // carries all four keys out of the exit.
    this.phase = PHASE.HUNT;
    this.phaseEndsAt = Infinity;
    HUNT_LOADOUT.forEach((type, i) => this.placeMirrored(type, this.maze.huntSpots[i]));
    this.respawn();
    for (const p of list) this.sendStart(p);
    this.event({ kind: 'phase', phase: this.phase });
  }

  sendStart(p) {
    this.sendTo(p.id, {
      t: 'start',
      seed: this.maze.seed,
      q: this.maze.q,
      you: p.id,
      roster: [...this.players.values()].map((x) => ({ id: x.id, name: x.name, look: x.look, slot: x.slot })),
    });
  }

  // The same furniture in the same spots in every zone, holding the same things.
  placeFurniture() {
    this.furniture.clear();
    const spots = this.maze.furnitureSpots;
    // One layout for every house: some pieces stay empty, others hold one item or several,
    // and the key goes into a random piece, which may also hold other things.
    const order = spots.map((_, i) => i).sort(() => this.rand() - 0.5);
    const filled = order.slice(0, Math.max(1, Math.round(spots.length * (1 - EMPTY_SHARE))));
    const layout = ZONE_LOADOUT.map(() => filled[Math.floor(this.rand() * filled.length)]);
    const keySlot = Math.floor(this.rand() * spots.length);
    for (let zone = 0; zone < 4; zone++) {
      const pieces = spots.map((spot) => {
        const m = mirror(spot.x, spot.y, zone, this.maze.size);
        const id = `f${this.nextId++}`;
        const wall = { x: zone & 1 ? -spot.wall.x : spot.wall.x, y: zone & 2 ? -spot.wall.y : spot.wall.y };
        const piece = { id, kind: spot.kind, x: center(m.x), y: center(m.y), wall, zone, items: [], rig: null };
        this.furniture.set(id, piece);
        return piece;
      });
      layout.forEach((slot, i) => pieces[slot].items.push({ type: ZONE_LOADOUT[i] }));
      pieces[keySlot].items.push({ type: 'key' });
    }
  }

  nearFurniture(p) {
    let best = null;
    for (const f of this.furniture.values()) {
      const d = dist(p, f);
      if (d <= FURNITURE_RULES.reach && (!best || d < dist(p, best))) best = f;
    }
    return best;
  }

  startSearch(p) {
    const f = this.nearFurniture(p);
    if (!f) return;
    p.state = 'search';
    p.stateUntil = this.g + FURNITURE_RULES.searchMs;
    p.searching = f.id;
    this.event({ kind: 'search', id: p.id, f: f.id });
  }

  // Whoever opens rigged furniture gets its trap; otherwise they take what they can carry.
  finishSearch(p) {
    const f = this.furniture.get(p.searching);
    p.searching = null;
    p.state = 'free';
    if (!f) return;
    if (f.rig && f.rig.owner !== p.id) {
      const trap = { ...f.rig, x: f.x, y: f.y };
      f.rig = null;
      this.applyTrap(p, trap, true);
      return;
    }
    const found = [];
    f.items = f.items.filter((it) => {
      const def = ITEMS[it.type];
      if (def.kind === 'key') {
        this.gainKey(p);
      } else if (def.kind === 'instant') {
        if (it.type === 'berries') p.hp = Math.min(PLAYER.maxHp, p.hp + PICKUP.healAmount);
        if (it.type === 'carrot') p.speedUntil = this.g + PICKUP.speedMs;
      } else if (p.inv.length < PLAYER.inventory) {
        p.inv.push({ type: it.type, uses: def.uses ?? 1 });
      } else {
        return true;
      }
      found.push(it.type);
      return false;
    });
    this.event({ kind: 'searched', id: p.id, f: f.id, found, private: p.id });
  }

  // The fourth key opens the exit for everyone, and the race to it begins.
  gainKey(p) {
    p.keys += 1;
    this.event({ kind: 'key', id: p.id, keys: p.keys });
    if (p.keys < KEYS_NEEDED) return;
    this.say(p, 'kit');
    if (this.phase === PHASE.HUNT) {
      this.phase = PHASE.ESCAPE;
      this.queueScene({ kind: 'door', caption: `Мишка ${p.name} нашёл все ${KEYS_NEEDED} ключа! Выход открыт!`, ms: DOOR_CUTSCENE_MS });
      this.event({ kind: 'phase', phase: this.phase });
    }
  }

  dropKit(p) {
    for (let i = 0; i < p.keys; i++) {
      const id = `i${this.nextId++}`;
      const a = (i / Math.max(1, p.keys)) * Math.PI * 2;
      this.items.set(id, { id, type: 'key', x: p.x + Math.cos(a) * 0.2, y: p.y + Math.sin(a) * 0.2 });
    }
    p.keys = 0;
  }

  placeMirrored(type, spot) {
    for (let zone = 0; zone < 4; zone++) {
      const m = mirror(spot.x, spot.y, zone, this.maze.size);
      const x = center(m.x);
      const y = center(m.y);
      if ([...this.items.values()].some((it) => it.x === x && it.y === y)) continue;
      const id = `i${this.nextId++}`;
      this.items.set(id, { id, type, x, y });
    }
  }

  // --- Simulation --------------------------------------------------------------------

  tick() {
    const real = this.now();
    const dt = Math.min(real - this.lastReal, MAX_STEP_MS);
    this.lastReal = real;

    if (this.cutscene) {
      if (real < this.cutscene.untilReal) {
        this.flush();
        return;
      }
      this.cutscene = null;
      this.startNextCutscene(real);
      if (this.cutscene) {
        this.flush();
        return;
      }
    }

    this.g += dt;
    const g = this.g;

    if (this.phase === PHASE.COUNTDOWN && g >= this.phaseEndsAt) this.startGame();
    if (!this.inGame()) {
      this.flush();
      return;
    }

    if (!this.inGame()) {
      this.flush();
      return;
    }
    if (g >= this.nextRespawnAt) this.respawn();

    for (const p of this.players.values()) {
      if (!p.connected && p.alive && real - p.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.endFightOf(p);
        p.alive = false;
        p.state = 'ko';
        this.dropKit(p);
        this.event({ kind: 'left', id: p.id });
      }
    }

    for (const p of this.players.values()) if (p.alive) this.stepPlayer(p, dt);
    this.detectFights();
    for (const f of [...this.fights.values()]) this.stepFight(f, dt);
    this.checkWin();
    this.flush();
  }

  respawn() {
    const spot = this.maze.respawnSpots[Math.floor(this.rand() * this.maze.respawnSpots.length)];
    const type = RESPAWN_LOADOUT[Math.floor(this.rand() * RESPAWN_LOADOUT.length)];
    this.placeMirrored(type, spot);
    this.nextRespawnAt = this.g + PICKUP.respawnMs;
  }

  stepPlayer(p, dt) {
    const g = this.g;
    const aPressed = p.input.a !== p.lastA;
    const bPressed = p.input.b !== p.lastB;
    const sPressed = p.input.s !== p.lastS;
    p.lastA = p.input.a;
    p.lastB = p.input.b;
    p.lastS = p.input.s;

    if (p.state === 'fight') {
      p.press.punch ||= aPressed;
      p.press.kick ||= bPressed;
      return;
    }

    if (p.state === 'slide') {
      const step = (PLAYER.speed * TRAP.banana.slideSpeed * dt) / 1000;
      const r = move(this.maze, p, p.slide.x * step, p.slide.y * step, PLAYER.radius, this.phase);
      p.x = r.x;
      p.y = r.y;
      if (g >= p.stateUntil || r.blocked) {
        p.state = 'stun';
        p.stateUntil = g + TRAP.banana.stunMs;
      }
      return;
    }

    if (p.state === 'search') {
      if (g >= p.stateUntil) this.finishSearch(p);
      return;
    }

    if (p.state === 'skate') {
      const step = (PLAYER.speed * TRAP.soap.slideSpeed * dt) / 1000;
      const r = move(this.maze, p, p.skate.x * step, p.skate.y * step, PLAYER.radius, this.phase);
      p.x = r.x;
      p.y = r.y;
      if (r.blocked) {
        // Smack into the wall: flattened, then dizzy.
        p.state = 'stun';
        p.stateUntil = g + TRAP.soap.stunMs;
        p.hp -= TRAP.soap.damage;
        const owner = this.players.get(p.skate.owner);
        this.capture('soap', p, owner, CUTSCENE_MS, { wall: { x: Math.sign(p.skate.x), y: Math.sign(p.skate.y) } });
        p.skate = null;
        if (p.hp <= 0) this.knockOut(p, owner);
      } else if (g >= p.stateUntil) {
        p.state = 'free';
        p.skate = null;
      }
      return;
    }

    if (p.state === 'spring') {
      const k = Math.min(1, (g - p.flight.t0) / TRAP.spring.flightMs);
      p.x = p.flight.from.x + (p.flight.to.x - p.flight.from.x) * k;
      p.y = p.flight.from.y + (p.flight.to.y - p.flight.from.y) * k;
      if (k >= 1) {
        p.state = 'stun';
        p.stateUntil = g + TRAP.spring.stunMs;
        p.flight = null;
      }
      return;
    }

    if (p.state !== 'free' && g >= p.stateUntil) {
      if (p.state === 'ko') {
        p.hp = PLAYER.maxHp;
        p.immuneUntil = g + KO.graceMs;
      }
      if (p.state === 'pit') {
        for (const [id, t] of this.traps) if (t.occupant === p.id) this.traps.delete(id);
      }
      p.state = 'free';
      this.event({ kind: 'free', id: p.id });
    }
    if (p.state !== 'free') return;

    if (bPressed && g >= p.jumpReadyAt) {
      p.jumpUntil = g + JUMP.ms;
      p.jumpReadyAt = g + JUMP.cooldownMs;
      this.event({ kind: 'jump', id: p.id });
    }

    let speed = PLAYER.speed;
    if (g < p.speedUntil) speed *= PICKUP.speedFactor;
    if (g < p.slowUntil) speed *= TRAP.magnet.slowFactor;
    // The potion swaps the stick round: up runs down, left runs right.
    const flip = g < p.confusedUntil ? -1 : 1;
    const mx = p.input.mx * flip;
    const my = p.input.my * flip;
    if (mx || my) {
      const step = (speed * dt) / 1000;
      const r = move(this.maze, p, mx * step, my * step, PLAYER.radius, this.phase);
      p.x = r.x;
      p.y = r.y;
      p.dir = Math.atan2(my, mx);
    }

    if (sPressed) {
      this.startSearch(p);
      if (p.state === 'search') return;
    }
    if (aPressed) this.useItem(p);
    this.pickUp(p);
    this.triggerTraps(p);

    if (this.phase === PHASE.ESCAPE && tileAt(this.maze, Math.floor(p.x), Math.floor(p.y)) === TILE.EXIT) {
      if (p.keys >= KEYS_NEEDED) this.finish(p, 'exit');
      else if (g >= p.keyWarnAt) {
        p.keyWarnAt = g + 2000;
        this.say(p, 'needkit');
        this.event({ kind: 'needkit', private: p.id });
      }
    }
  }

  useItem(p) {
    const held = p.inv[p.sel];
    if (!held) {
      this.say(p, 'wave');
      return;
    }
    const def = ITEMS[held.type];
    if (def.kind !== 'trap') {
      this.event({ kind: 'hint', id: p.id, item: held.type, private: p.id });
      return;
    }
    // Standing in a doorway, the trap goes over the door and falls on whoever opens it next.
    const door = held.type === 'leaves' ? null : this.doors.get(`${Math.floor(p.x)},${Math.floor(p.y)}`);
    if (door) {
      if (door.rig) {
        this.event({ kind: 'occupied', private: p.id });
        return;
      }
      door.rig = { type: held.type === 'shovel' ? 'pit' : held.type, owner: p.id };
      this.consume(p, p.sel);
      this.event({ kind: 'placed', id: p.id, item: held.type, x: center(door.x), y: center(door.y), door: true });
      return;
    }
    const piece = held.type === 'leaves' ? null : this.nearFurniture(p);
    if (piece) {
      if (piece.rig) {
        this.event({ kind: 'occupied', private: p.id });
        return;
      }
      piece.rig = { type: held.type === 'shovel' ? 'pit' : held.type, owner: p.id };
      this.consume(p, p.sel);
      this.event({ kind: 'placed', id: p.id, item: held.type, x: piece.x, y: piece.y, furniture: true });
      return;
    }
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    if (tileAt(this.maze, tx, ty) !== TILE.FLOOR) return;
    const x = center(tx);
    const y = center(ty);
    if (this.trapAt(x, y)) {
      this.event({ kind: 'occupied', private: p.id });
      return;
    }
    const group = `g${this.nextId++}`;
    const add = (type, at) => {
      const id = `t${this.nextId++}`;
      this.traps.set(id, { id, type, x: at.x, y: at.y, owner: p.id, group, occupant: null });
    };
    if (held.type === 'leaves') {
      add('mask', { x, y });
      for (const at of this.maskSpots(tx, ty, MASKS_PER_BLUFF - 1)) add('mask', at);
    } else {
      // The real trap is any of the patches, so watching where a bear stood gives nothing away.
      const spots = [{ x, y }, ...this.maskSpots(tx, ty, MASKS_PER_TRAP)];
      const real = Math.floor(this.rand() * spots.length);
      spots.forEach((at, i) => add(i === real ? (held.type === 'shovel' ? 'pit' : held.type) : 'mask', at));
    }
    this.consume(p, p.sel);
    this.event({ kind: 'placed', id: p.id, item: held.type, x, y });
  }

  trapAt(x, y) {
    return [...this.traps.values()].some((t) => t.x === x && t.y === y);
  }

  // Free floor tiles a short walk away, so the real trap could be any of the patches.
  maskSpots(tx, ty, count) {
    const seen = new Set([`${tx},${ty}`]);
    const found = [];
    let ring = [{ x: tx, y: ty }];
    for (let depth = 1; depth <= MASK_REACH && found.length < count; depth++) {
      const next = [];
      for (const c of ring) {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const n = { x: c.x + dx, y: c.y + dy };
          const key = `${n.x},${n.y}`;
          if (seen.has(key) || tileAt(this.maze, n.x, n.y) !== TILE.FLOOR) continue;
          seen.add(key);
          next.push(n);
        }
      }
      const free = next.filter((n) => !this.trapAt(center(n.x), center(n.y)));
      for (let i = free.length - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [free[i], free[j]] = [free[j], free[i]];
      }
      for (const n of free.slice(0, count - found.length)) found.push({ x: center(n.x), y: center(n.y) });
      ring = next;
    }
    return found;
  }

  dropGroup(group) {
    for (const [id, t] of this.traps) if (t.group === group && t.type === 'mask') this.traps.delete(id);
  }

  consume(p, index) {
    p.inv.splice(index, 1);
    if (p.sel >= p.inv.length) p.sel = Math.max(0, p.inv.length - 1);
  }

  pickUp(p) {
    for (const [id, it] of this.items) {
      if (dist(p, it) > PICKUP.radius) continue;
      const def = ITEMS[it.type];
      if (def.kind === 'key') {
        this.items.delete(id);
        this.gainKey(p);
        this.event({ kind: 'pickup', id: p.id, item: it.type });
        continue;
      } else if (def.kind === 'instant') {
        if (it.type === 'berries') p.hp = Math.min(PLAYER.maxHp, p.hp + PICKUP.healAmount);
        if (it.type === 'carrot') p.speedUntil = this.g + PICKUP.speedMs;
      } else if (p.inv.length < PLAYER.inventory) {
        p.inv.push({ type: it.type, uses: def.uses ?? 1 });
      } else {
        continue;
      }
      this.items.delete(id);
      this.event({ kind: 'pickup', id: p.id, item: it.type });
    }
  }

  triggerTraps(p) {
    const door = this.doors.get(`${Math.floor(p.x)},${Math.floor(p.y)}`);
    if (door?.rig && door.rig.owner !== p.id) {
      const trap = { ...door.rig, x: center(door.x), y: center(door.y) };
      door.rig = null;
      this.applyTrap(p, trap, 'door');
      return;
    }
    // A bear in the air clears whatever is under it.
    if (this.g < p.jumpUntil) return;
    for (const [id, t] of this.traps) {
      if (t.owner === p.id || t.occupant || dist(p, t) > TRAP.triggerRadius) continue;
      if (t.type === 'mask') {
        this.traps.delete(id);
        this.say(p, 'decoy');
        continue;
      }
      this.dropGroup(t.group);
      if (t.type !== 'pit') this.traps.delete(id);
      this.applyTrap(p, t, false);
      return;
    }
  }

  // One trap going off on one bear, whether it lay on the floor or hid in furniture.
  applyTrap(p, t, fromFurniture) {
    const g = this.g;
    const owner = this.players.get(t.owner);
    const counter = COUNTERS[t.type];
    const held = counter ? p.inv.findIndex((i) => i.type === counter) : -1;
    if (held >= 0) {
      this.consume(p, held);
      if (t.type === 'pit') this.traps.delete(t.id);
      this.capture('saved', p, owner, SAVE_CUTSCENE_MS, { icon: ITEMS[counter].icon, trap: t.type });
      return;
    }
    p.x = t.x;
    p.y = t.y;
    if (t.type === 'pit') {
      const ladder = p.inv.findIndex((i) => i.type === 'ladder');
      if (ladder >= 0) this.consume(p, ladder);
      p.state = 'pit';
      p.stateUntil = g + (ladder >= 0 ? TRAP.pit.ladderMs : TRAP.pit.holdMs);
      if (fromFurniture === false) t.occupant = p.id;
    } else if (t.type === 'banana') {
      const dir = p.input.mx || p.input.my ? Math.atan2(p.input.my, p.input.mx) : p.dir;
      p.state = 'slide';
      p.slide = { x: Math.cos(dir), y: Math.sin(dir) };
      p.stateUntil = g + TRAP.banana.slideMs;
    } else if (t.type === 'magnet') {
      p.slowUntil = g + TRAP.magnet.slowMs;
    } else if (t.type === 'spring') {
      const to = this.landingSpot(p);
      p.state = 'spring';
      p.flight = { from: { x: p.x, y: p.y }, to, t0: g };
      p.stateUntil = g + TRAP.spring.flightMs;
    } else if (t.type === 'pie') {
      p.blindUntil = g + TRAP.pie.blindMs;
    } else if (t.type === 'potion') {
      p.confusedUntil = g + TRAP.potion.confuseMs;
    } else if (t.type === 'bucket') {
      p.wetUntil = g + TRAP.bucket.wetMs;
      p.slowUntil = Math.max(p.slowUntil, p.wetUntil);
    } else if (t.type === 'stink') {
      p.stinkUntil = g + TRAP.stink.stinkMs;
    } else if (t.type === 'honeybucket') {
      p.state = 'honeybucket';
      p.stateUntil = g + TRAP.honeybucket.holdMs;
      p.stickyUntil = g + TRAP.honeybucket.stickyMs;
      p.slowUntil = Math.max(p.slowUntil, p.stickyUntil);
    } else if (t.type === 'soap') {
      // No cutscene yet: the slide plays out live, and the crash into the wall gets one.
      const dir = p.input.mx || p.input.my ? Math.atan2(p.input.my, p.input.mx) : p.dir;
      p.state = 'skate';
      p.skate = { x: Math.cos(dir), y: Math.sin(dir), owner: t.owner };
      p.stateUntil = g + TRAP.soap.maxSlideMs;
      this.say(p, 'skate');
      this.event({ kind: 'skate', id: p.id });
      return;
    } else if (t.type === 'tickler') {
      p.state = 'tickler';
      p.stateUntil = g + TRAP.tickler.holdMs;
      this.dropOne(p);
    } else if (t.type === 'vacuum') {
      this.vacuum(p, owner);
      return;
    } else {
      // honey, net, swatter, shocker and bubble hold the bear in place, each with its own animation.
      p.state = t.type;
      p.stateUntil = g + TRAP[t.type].holdMs;
    }
    p.hp -= TRAP[t.type].damage;
    this.capture(t.type, p, owner, CUTSCENE_MS, { furniture: fromFurniture === true, door: fromFurniture === 'door' });
    if (p.hp <= 0) this.knockOut(p, owner);
  }

  // A random floor tile a few steps away that the bear could walk to, for the spring.
  landingSpot(p) {
    const start = { x: Math.floor(p.x), y: Math.floor(p.y) };
    const dist2 = new Map([[`${start.x},${start.y}`, 0]]);
    const queue = [start];
    const options = [];
    while (queue.length) {
      const c = queue.shift();
      const d = dist2.get(`${c.x},${c.y}`);
      if (d >= TRAP.spring.minHop && tileAt(this.maze, c.x, c.y) === TILE.FLOOR) options.push(c);
      if (d >= TRAP.spring.maxHop) continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = { x: c.x + dx, y: c.y + dy };
        const key = `${n.x},${n.y}`;
        if (dist2.has(key) || tileAt(this.maze, n.x, n.y) !== TILE.FLOOR) continue;
        dist2.set(key, d + 1);
        queue.push(n);
      }
    }
    const to = options[Math.floor(this.rand() * options.length)] ?? start;
    return { x: center(to.x), y: center(to.y) };
  }

  // Laughing so hard something falls out of the bag, for anyone to grab.
  dropOne(p) {
    if (!p.inv.length) return;
    const i = Math.floor(this.rand() * p.inv.length);
    const [it] = p.inv.splice(i, 1);
    if (p.sel >= p.inv.length) p.sel = Math.max(0, p.inv.length - 1);
    const id = `i${this.nextId++}`;
    this.items.set(id, { id, type: it.type, x: p.x + 0.35, y: p.y });
    this.event({ kind: 'dropped', id: p.id, item: it.type });
  }

  vacuum(p, owner) {
    const helmet = p.inv.findIndex((i) => i.type === 'helmet');
    if (helmet < 0) {
      // Sucked up, blown out at home, and seeing stars like any other knockout.
      this.capture('vacuum', p, owner);
      this.knockOut(p, owner);
      const home = this.maze.spawns[p.slot];
      p.x = center(home.x);
      p.y = center(home.y);
      return;
    }
    this.consume(p, helmet);
    const s = this.maze.spawns[p.slot];
    p.x = center(s.x);
    p.y = center(s.y);
    this.capture('saved', p, owner, SAVE_CUTSCENE_MS, { icon: ITEMS.helmet.icon, trap: 'vacuum' });
  }

  // --- Fights ------------------------------------------------------------------------

  detectFights() {
    if (this.phase !== PHASE.HUNT && this.phase !== PHASE.ESCAPE) return;
    const free = this.alivePlayers().filter((p) => p.state === 'free' && this.g >= p.immuneUntil && this.g >= p.jumpUntil);
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        const a = free[i];
        const b = free[j];
        if (a.state !== 'free' || b.state !== 'free') continue;
        if (dist(a, b) > FIGHT.startDistance) continue;
        const id = `f${this.nextId++}`;
        this.fights.set(id, createFight(id, a, b, this.g));
        for (const p of [a, b]) {
          p.state = 'fight';
          p.fight = id;
          p.press = {};
        }
        this.event({ kind: 'fight', a: a.id, b: b.id });
      }
    }
  }

  stepFight(fight, dt) {
    const a = this.players.get(fight.a);
    const b = this.players.get(fight.b);
    const presses = { [a.id]: a.press, [b.id]: b.press };
    const landed = stepFight(fight, this.players, presses, this.g, dt, this.rand);
    a.press = {};
    b.press = {};
    for (const e of landed) {
      if (e.kind === 'blocked') {
        this.event(e);
        continue;
      }
      const me = this.players.get(e.by);
      const foe = this.players.get(e.to);
      let dmg = e.base;
      const club = me.inv.findIndex((i) => i.type === 'club');
      if (club >= 0) {
        dmg += FIGHT.clubBonus;
        if (--me.inv[club].uses <= 0) this.consume(me, club);
      }
      if (e.crit) dmg = Math.round(dmg * 1.5);
      const helmet = foe.inv.findIndex((i) => i.type === 'helmet');
      if (helmet >= 0) {
        dmg = Math.ceil(dmg / 2);
        if (--foe.inv[helmet].uses <= 0) this.consume(foe, helmet);
      }
      foe.hp -= dmg;
      fight.f[me.id].dealt += dmg;
      this.event({ kind: 'hit', by: me.id, to: foe.id, move: e.move, dmg, crit: e.crit, club: club >= 0, combo: e.combo });
      if (foe.hp <= 0) {
        this.endFight(fight, foe);
        this.knockOut(foe, me);
        return;
      }
    }
    // On time, the bear with less health left is the one who goes home dizzy.
    if (this.g >= fight.endsAt) this.endFight(fight, a.hp === b.hp ? null : a.hp < b.hp ? a : b);
  }

  endFight(fight, loser) {
    this.fights.delete(fight.id);
    const a = this.players.get(fight.a);
    const b = this.players.get(fight.b);
    const ang = Math.atan2(b.y - a.y, b.x - a.x) || 0;
    const push = 0.6;
    for (const [p, s] of [
      [a, -1],
      [b, 1],
    ]) {
      p.fight = null;
      p.immuneUntil = this.g + FIGHT.immunityMs;
      if (!p.alive) continue;
      const r = move(this.maze, p, Math.cos(ang) * push * s, Math.sin(ang) * push * s, PLAYER.radius, this.phase);
      p.x = r.x;
      p.y = r.y;
      p.state = p === loser ? 'stun' : 'free';
      p.stateUntil = p === loser ? this.g + FIGHT.loserStunMs : 0;
    }
    // The winner of a fight on points takes one key from the loser.
    const winner = loser ? (loser === a ? b : a) : null;
    let stole = null;
    if (winner?.alive && loser?.alive && loser.keys > 0) {
      stole = 'key';
      loser.keys -= 1;
      this.gainKey(winner);
    }
    this.event({ kind: 'fightEnd', a: a.id, b: b.id, loser: loser?.id ?? null, stole });
  }

  endFightOf(p) {
    if (p.fight && this.fights.has(p.fight)) this.endFight(this.fights.get(p.fight), p);
  }

  // --- Outcomes ----------------------------------------------------------------------

  // Out cold for a while with stars overhead: the bag spills on the floor, and whoever did
  // it takes every key. With nobody to take them, the keys fall on the floor too.
  knockOut(p, by) {
    p.hp = 0;
    p.state = 'ko';
    p.stateUntil = this.g + KO.dizzyMs;
    p.slide = p.skate = p.flight = null;
    this.spill(p);
    const winner = by && by !== p && by.alive ? by : null;
    if (winner && p.keys > 0) {
      const n = p.keys;
      p.keys = 0;
      for (let i = 0; i < n; i++) this.gainKey(winner);
      this.event({ kind: 'keysTaken', from: p.id, to: winner.id, n });
    } else {
      this.dropKit(p);
    }
    for (const [id, t] of this.traps) if (t.occupant === p.id) this.traps.delete(id);
    this.capture('ko', p, by, KO_CUTSCENE_MS);
  }

  spill(p) {
    p.inv.forEach((it, i) => {
      const a = (i / Math.max(1, p.inv.length)) * Math.PI * 2 + 0.4;
      const id = `i${this.nextId++}`;
      this.items.set(id, { id, type: it.type, x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3 });
    });
    p.inv = [];
    p.sel = 0;
  }

  capture(kind, victim, owner, ms = CUTSCENE_MS, extra = {}) {
    const line = pick(LINES[kind], this.rand);
    const scene = {
      kind,
      victim: victim.id,
      owner: owner?.id ?? null,
      line,
      caption: caption(kind, victim.name, owner && owner !== victim ? owner.name : null, extra),
      ms,
      ...extra,
    };
    this.event({ kind: 'say', id: victim.id, text: line });
    this.queueScene(scene);
  }

  queueScene(scene) {
    this.cutsceneQueue.push({ victim: null, owner: null, line: null, ...scene });
    if (!this.cutscene) this.startNextCutscene(this.now());
  }

  startNextCutscene(real) {
    const next = this.cutsceneQueue.shift();
    if (!next) return;
    this.cutscene = { ...next, untilReal: real + next.ms };
    this.event({ ...next, scene: next.kind, kind: 'cutscene' });
  }

  checkWin() {
    if (!this.inGame()) return;
    const alive = this.alivePlayers();
    if (alive.length <= 1) this.finish(alive[0] ?? null, 'last');
  }

  finish(winner, reason) {
    if (this.phase === PHASE.OVER) return;
    this.phase = PHASE.OVER;
    this.winner = winner?.id ?? null;
    this.fights.clear();
    this.event({ kind: 'over', winner: this.winner, reason, name: winner?.name ?? null });
  }

  alivePlayers() {
    return [...this.players.values()].filter((p) => p.alive);
  }

  say(p, kind) {
    this.event({ kind: 'say', id: p.id, text: pick(LINES[kind], this.rand) });
  }

  event(e) {
    this.events.push(e);
  }

  // --- Snapshots ---------------------------------------------------------------------

  viewFor(me) {
    const spectator = !me.alive || this.phase === PHASE.OVER;
    const traps = [];
    for (const t of this.traps.values()) {
      const base = { id: t.id, x: t.x, y: t.y, occupied: Boolean(t.occupant) };
      if (t.owner === me.id || spectator) traps.push({ ...base, type: t.type, mine: t.owner === me.id });
      else traps.push({ ...base, type: t.occupant ? 'pit' : 'mask' });
    }
    return traps;
  }

  // Rigged furniture looks like any other; only its owner, or a bear who is out, sees the rig.
  furnitureFor(me) {
    const spectator = !me.alive || this.phase === PHASE.OVER;
    return [...this.furniture.values()].map((f) => [
      f.id,
      f.kind,
      f.x,
      f.y,
      f.items.length === 0 && !f.rig,
      Boolean(f.rig && (spectator || f.rig.owner === me.id)),
      f.wall.x,
      f.wall.y,
    ]);
  }

  flush() {
    const events = this.events;
    this.events = [];
    if (!this.maze || this.phase === PHASE.LOBBY || this.phase === PHASE.COUNTDOWN) {
      if (events.length) for (const p of this.players.values()) this.sendTo(p.id, { t: 'ev', list: events });
      return;
    }
    const g = this.g;
    const players = [...this.players.values()].map((p) => ({
      id: p.id,
      x: round(p.x),
      y: round(p.y),
      dir: round(p.dir),
      hp: Math.max(0, p.hp),
      alive: p.alive,
      state: p.state,
      left: Math.max(0, p.stateUntil - g),
      slow: g < p.slowUntil,
      fast: g < p.speedUntil,
      air: Math.max(0, p.jumpUntil - g),
      blind: Math.max(0, p.blindUntil - g),
      conf: g < p.confusedUntil,
      wet: g < p.wetUntil,
      stink: g < p.stinkUntil,
      sticky: g < p.stickyUntil,
      hop: p.state === 'spring' ? Math.min(1, (g - p.flight.t0) / TRAP.spring.flightMs) : 0,
      keys: p.keys,
      conn: p.connected,
      zone: zoneOf(this.maze, p.x, p.y),
    }));
    const items = [...this.items.values()].map((i) => [i.id, i.type, i.x, i.y]);
    const fights = [...this.fights.values()].map((f) => fightView(f, g));
    const base = {
      t: 'state',
      phase: this.phase,
      left: Number.isFinite(this.phaseEndsAt) ? Math.max(0, this.phaseEndsAt - g) : null,
      frozen: Boolean(this.cutscene),
      players,
      items,
      fights,
      winner: this.winner,
    };
    for (const p of this.players.values()) {
      this.sendTo(p.id, {
        ...base,
        traps: this.viewFor(p),
        furniture: this.furnitureFor(p),
        doorRigs: [...this.doors.values()].filter((d) => d.rig && (d.rig.owner === p.id || !p.alive)).map((d) => [d.x, d.y, d.rig.type]),
        inv: p.inv,
        sel: p.sel,
        ev: events.filter((e) => !e.private || e.private === p.id),
      });
    }
  }
}

function cleanName(name, fallback) {
  const s =
    typeof name === 'string'
      ? [...name]
          .filter((ch) => ch >= ' ' && ch !== '<' && ch !== '>')
          .join('')
          .trim()
          .slice(0, 14)
      : '';
  return s || fallback;
}

function pick(list, rand) {
  return list[Math.floor(rand() * list.length)];
}

function round(n) {
  return Math.round(n * 100) / 100;
}
