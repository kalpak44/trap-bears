import {
  PHASE,
  PHASE_MS,
  PLAYER,
  TRAP,
  HONEY_TRAP,
  DOOR_SHOCK,
  BED_SPRING,
  FIGHT,
  PICKUP,
  TILE,
  MIN_PLAYERS,
  MAX_PLAYERS,
  CUTSCENE_MS,
  SAVE_CUTSCENE_MS,
  FURNITURE_RULES,
  KO_CUTSCENE_MS,
  KO,
  DOOR_CUTSCENE_MS,
  DISCONNECT_GRACE_MS,
} from '../shared/constants.js';
import { generateMaze, mirror, nearestDoor, tileAt, zoneOf } from '../shared/maze.js';
import { move, clampInput } from '../shared/physics.js';
import { ITEMS, COUNTERS, KEYS_NEEDED } from '../shared/items.js';
import { defaultLook, sanitizeLook } from '../shared/looks.js';
import { LINES, caption } from './lines.js';
import { createFight, stepFight, fightView } from './fight.js';

// Two players face each other across a neutral zone; three or four fill zones in order.
const SLOT_ORDER = { 2: [0, 3], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const HIDEOUT_BONUSES = { hintGlasses: 2, honeyBonus: 4, doorBattery: 4, bedSpring: 6 };
const REWARDS = {
  honeyBonus: { scene: 'honeyFound', label: 'ведро мёда' },
  doorBattery: { scene: 'batteryFound', label: 'батарейку с кабелем' },
  bedSpring: { scene: 'springFound', label: 'пружину' },
};

// Shortens every phase for local testing; production leaves it unset.
const PHASE_SCALE = Number(process.env.PHASE_SCALE ?? 1) || 1;
const phaseMs = (name) => PHASE_MS[name] * PHASE_SCALE;

// A single long stall (GC, a busy node) must not teleport bears through walls.
const MAX_STEP_MS = 100;

const center = (t) => t + 0.5;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class Room {
  constructor({ code, send, rand = Math.random, now = () => Date.now(), dev = false }) {
    this.code = code;
    this.dev = dev;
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
    this.honeyPuddles = new Map();
    this.doorRigs = new Map();
    this.furniture = new Map();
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
      p = this.addPlayer(token, name);
      if (this.phase === PHASE.COUNTDOWN) this.phase = PHASE.LOBBY;
    }
    this.emptySince = null;
    this.broadcastLobby();
    return { player: p };
  }

  addPlayer(token, name, bot = false) {
    const index = this.players.size;
    const p = {
      id: `${bot ? 'bot' : 'p'}${this.nextId++}`,
      token,
      bot,
      name: cleanName(name, `Мишка ${index + 1}`),
      look: defaultLook(index),
      ready: bot,
      connected: true,
      disconnectedAt: null,
      slot: -1,
      input: { mx: 0, my: 0, a: 0, b: 0, s: 0, bh: false, gd: false },
    };
    this.players.set(p.id, p);
    return p;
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
    if (this.isEmpty()) this.emptySince = this.now();
    this.broadcastLobby();
  }

  isEmpty() {
    return ![...this.players.values()].some((x) => x.connected && !x.bot);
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
    const allReady = list.length >= (this.dev ? 1 : MIN_PLAYERS) && list.every((p) => p.ready && p.connected);
    if (allReady && this.phase === PHASE.LOBBY) {
      this.phase = PHASE.COUNTDOWN;
      this.phaseEndsAt = this.g + phaseMs('countdown');
    } else if (!allReady && this.phase === PHASE.COUNTDOWN) {
      this.phase = PHASE.LOBBY;
    }
  }

  backToLobby() {
    for (const [id, p] of this.players) {
      if (!p.connected || p.bot) this.players.delete(id);
      else p.ready = false;
    }
    this.phase = PHASE.LOBBY;
    this.maze = null;
    this.items.clear();
    this.honeyPuddles.clear();
    this.doorRigs.clear();
    this.furniture.clear();
    this.fights.clear();
    this.cutscene = null;
    this.cutsceneQueue = [];
    this.winner = null;
    this.broadcastLobby();
  }

  broadcastLobby() {
    const msg = {
      t: 'lobby',
      dev: this.dev,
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
    for (const p of this.players.values()) if (!p.bot) this.sendTo(p.id, msg);
  }

  inGame() {
    return this.phase === PHASE.GATHER || this.phase === PHASE.HUNT || this.phase === PHASE.ESCAPE;
  }

  // --- Game setup --------------------------------------------------------------------

  startGame() {
    const seed = Math.floor(this.rand() * 2 ** 31);
    this.maze = generateMaze(seed);
    if (this.dev && this.players.size === 1) this.addPlayer(null, 'Тестовый мишка', true);
    const list = [...this.players.values()];
    const slots = SLOT_ORDER[list.length];
    list.forEach((p, i) => {
      const s = this.maze.spawns[slots[i]];
      Object.assign(p, {
        slot: slots[i],
        x: center(s.x),
        y: center(s.y),
        dir: 0,
        alive: true,
        state: 'free',
        stateUntil: 0,
        slowUntil: 0,
        speedUntil: 0,
        blindUntil: 0,
        confusedUntil: 0,
        wetUntil: 0,
        stinkUntil: 0,
        stickyUntil: 0,
        shockUntil: 0,
        skate: null,
        flight: null,
        immuneUntil: 0,
        slide: null,
        inv: [],
        sel: 0,
        keys: 0,
        hintTargets: [],
        searching: null,
        keyWarnAt: 0,
        lastA: p.input.a,
        lastB: p.input.b,
        lastS: p.input.s,
        fight: null,
      });
    });
    this.items.clear();
    this.honeyPuddles.clear();
    this.doorRigs.clear();
    this.fights.clear();
    this.placeFurniture();
    // One open phase from the first second, with no clock: the round ends only when a bear
    // carries all four keys out of the exit.
    this.phase = PHASE.HUNT;
    this.phaseEndsAt = Infinity;
    for (const p of list) if (!p.bot) this.sendStart(p);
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

  // Draw a different hideout from the shared layout for each house.
  placeFurniture() {
    this.furniture.clear();
    const spots = this.maze.furnitureSpots;
    const keySpots = [...spots];
    for (let zone = 0; zone < 4; zone++) {
      const [keySpot] = keySpots.splice(Math.floor(this.rand() * keySpots.length), 1);
      for (const spot of spots) {
        const m = mirror(spot.x, spot.y, zone, this.maze.size);
        const id = `f${this.nextId++}`;
        const wall = { x: zone & 1 ? -spot.wall.x : spot.wall.x, y: zone & 2 ? -spot.wall.y : spot.wall.y };
        const items = spot === keySpot ? [{ type: 'key' }] : [];
        this.furniture.set(id, { id, kind: spot.kind, x: center(m.x), y: center(m.y), wall, zone, items, rig: null, searched: false });
      }
    }

    const empty = [...this.furniture.values()].filter((piece) => piece.items.length === 0);
    for (const [type, count] of Object.entries(HIDEOUT_BONUSES)) {
      for (let i = 0; i < count; i++) {
        const [piece] = empty.splice(Math.floor(this.rand() * empty.length), 1);
        piece.items.push({ type });
      }
    }
  }

  nearFurniture(p, kind) {
    let best = null;
    for (const f of this.furniture.values()) {
      if (kind && f.kind !== kind) continue;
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
    if (f.rig) {
      const trap = { ...f.rig, x: f.x, y: f.y };
      f.rig = null;
      if (trap.type === 'bedSpring') {
        f.searched = true;
        this.launchFromBed(p, f);
      } else {
        this.applyTrap(p, trap);
      }
      return;
    }
    const found = [];
    f.items = f.items.filter((it) => {
      const def = ITEMS[it.type];
      if (def.kind === 'key') {
        this.gainKey(p);
      } else if (it.type === 'hintGlasses') {
        this.revealKey(p);
      } else if (def.kind === 'instant') {
        if (it.type === 'carrot') p.speedUntil = this.g + PICKUP.speedMs;
      } else if (p.inv.length < PLAYER.inventory) {
        p.inv.push({ type: it.type, uses: def.uses ?? 1 });
        const reward = REWARDS[it.type];
        if (reward) {
          this.queueScene({
            kind: reward.scene,
            victim: p.id,
            at: { x: p.x, y: p.y },
            caption: `${p.name} нашёл ${reward.label}!`,
            line: 'Ура, у меня всё есть!',
            ms: 1750,
          });
        }
      } else {
        return true;
      }
      found.push(it.type);
      return false;
    });
    f.searched = true;
    this.event({ kind: 'searched', id: p.id, f: f.id, found, private: p.id });
  }

  revealKey(p) {
    const keys = [...this.keyLocations().keys()];
    const unmarked = keys.filter((id) => !p.hintTargets.includes(id));
    const target = pick(unmarked.length ? unmarked : keys, this.rand);
    if (target && !p.hintTargets.includes(target)) p.hintTargets.push(target);
    this.queueScene({
      kind: target ? 'glassesFound' : 'glassesEmpty',
      victim: p.id,
      at: { x: p.x, y: p.y },
      caption: target ? `${p.name} нашёл очки! Ключ отмечен.` : `${p.name} сердится: карта пуста!`,
      line: target ? 'Ура, у меня всё есть!' : 'Нечестно!',
      ms: target ? 2000 : 2100,
    });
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

    for (const p of this.players.values()) {
      if (!p.connected && p.alive && real - p.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.endFightOf(p);
        p.alive = false;
        p.state = 'ko';
        this.dropKit(p);
        this.spill(p);
        this.event({ kind: 'left', id: p.id });
      }
    }

    for (const p of this.players.values()) if (p.alive) this.stepPlayer(p, dt);
    this.detectFights();
    for (const f of [...this.fights.values()]) this.stepFight(f, dt);
    this.checkWin();
    this.flush();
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
        const owner = this.players.get(p.skate.owner);
        this.capture('soap', p, owner, CUTSCENE_MS, { wall: { x: Math.sign(p.skate.x), y: Math.sign(p.skate.y) } });
        p.skate = null;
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
      if (p.state === 'ko') p.immuneUntil = g + KO.graceMs;
      if (p.state === 'frozen') p.immuneUntil = g + FIGHT.immunityMs;
      p.state = 'free';
      this.event({ kind: 'free', id: p.id });
    }
    if (p.state !== 'free') return;

    let speed = PLAYER.speed;
    if (g < p.speedUntil) speed *= PICKUP.speedFactor;
    if (g < p.slowUntil) speed *= TRAP.magnet.slowFactor;
    // The potion swaps the stick round: up runs down, left runs right.
    const flip = g < p.confusedUntil ? -1 : 1;
    const mx = p.input.mx * flip;
    const my = p.input.my * flip;
    const from = { x: p.x, y: p.y };
    if (mx || my) {
      const step = (speed * dt) / 1000;
      const r = move(this.maze, p, mx * step, my * step, PLAYER.radius, this.phase);
      p.x = r.x;
      p.y = r.y;
      p.dir = Math.atan2(my, mx);
    }

    if (this.stepIntoShock(p, from) || this.stepInHoney(p)) return;

    // B (or the keyboard search shortcut) searches the nearest hideout.
    if (sPressed || bPressed) {
      this.startSearch(p);
      if (p.state === 'search') return;
    }
    if (aPressed) {
      this.useItem(p);
      if (p.state === 'pourHoney' || p.state === 'rigDoor') return;
    }
    this.pickUp(p);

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
    if (!held) return;
    if (held.type === 'bedSpring') {
      this.rigBed(p);
      return;
    }
    if (held.type === 'doorBattery') {
      this.rigDoor(p);
      return;
    }
    if (held.type === 'honeyBonus') {
      this.pourHoney(p, p.sel);
      return;
    }
    const def = ITEMS[held.type];
    if (def.kind !== 'trap') {
      this.event({ kind: 'hint', id: p.id, item: held.type, private: p.id });
      return;
    }
    const piece = this.nearFurniture(p);
    if (!piece) {
      this.event({ kind: 'needfurniture', private: p.id });
      return;
    }
    if (piece.rig) {
      this.event({ kind: 'occupied', private: p.id });
      return;
    }
    piece.rig = { type: held.type === 'shovel' ? 'pit' : held.type, owner: p.id };
    this.consume(p, p.sel);
    this.event({ kind: 'placed', id: p.id, item: held.type, x: piece.x, y: piece.y, furniture: true });
  }

  rigBed(p) {
    const bed = this.nearFurniture(p, 'bed');
    if (!bed) {
      this.event({ kind: 'needbed', private: p.id });
      return;
    }
    if (bed.rig || bed.items.length) {
      this.event({ kind: 'bedOccupied', private: p.id });
      return;
    }

    bed.rig = { type: 'bedSpring', owner: p.id };
    this.consume(p, p.sel);
    this.event({ kind: 'placed', id: p.id, item: 'bedSpring', x: bed.x, y: bed.y, furniture: true, private: p.id });
  }

  launchFromBed(p, bed) {
    p.state = 'frozen';
    p.stateUntil = this.g + BED_SPRING.freezeMs;
    this.queueScene({
      kind: 'bedSpringFlight',
      victim: p.id,
      at: { x: p.x, y: p.y },
      bed: { x: bed.x + bed.wall.x * 0.26, y: bed.y + bed.wall.y * 0.26 },
      caption: `${p.name} взлетел с кровати!`,
      line: 'Я лечу-у-у!',
      ms: BED_SPRING.flightMs,
    });
  }

  rigDoor(p) {
    const door = nearestDoor(this.maze, p, DOOR_SHOCK.reach);
    if (!door) {
      this.event({ kind: 'needdoor', private: p.id });
      return;
    }
    const key = `${door.x},${door.y}`;
    if (this.doorRigs.has(key)) {
      this.event({ kind: 'occupied', private: p.id });
      return;
    }

    p.state = 'rigDoor';
    p.stateUntil = this.g + DOOR_SHOCK.installMs;
    this.doorRigs.set(key, { door, owner: p.id, armedAt: p.stateUntil });
    this.consume(p, p.sel);
    this.event({
      kind: 'cutscene',
      scene: 'batteryPlace',
      victim: p.id,
      private: p.id,
      at: { x: p.x, y: p.y },
      door: { x: center(door.x), y: center(door.y), across: door.across },
      caption: 'Ловушка на двери!',
      ms: DOOR_SHOCK.installMs,
    });
  }

  stepIntoShock(p, from) {
    for (const other of this.players.values()) {
      if (other !== p && other.alive && other.shockUntil > this.g && dist(p, other) <= PLAYER.radius * 2) {
        this.shockBear(p, other.shockUntil, other);
        return true;
      }
    }
    for (const [key, { door, armedAt }] of this.doorRigs) {
      if (armedAt > this.g) continue;
      const axis = door.across === 'x' ? 'y' : 'x';
      const delta = p[axis] - from[axis];
      if (!delta) continue;
      const crossing = (center(door[axis]) - from[axis]) / delta;
      if (crossing < 0 || crossing > 1) continue;
      const across = door.across;
      const offset = from[across] + (p[across] - from[across]) * crossing - center(door[across]);
      if (Math.abs(offset) > 0.5) continue;

      this.doorRigs.delete(key);
      this.shockBear(p, this.g + DOOR_SHOCK.freezeMs);
      return true;
    }
    return false;
  }

  shockBear(p, until, source) {
    p.state = 'frozen';
    p.stateUntil = until;
    p.shockUntil = until;
    this.queueScene({
      kind: 'batteryShock',
      victim: p.id,
      at: { x: p.x, y: p.y },
      caption: source ? `${p.name} коснулся скелета!` : `${p.name} попал под разряд!`,
      line: 'Ай, щекотно!',
      ms: 1750,
    });
  }

  pourHoney(p, bucket) {
    const { radius, reach, pourMs } = HONEY_TRAP;
    const floor = move(this.maze, p, Math.cos(p.dir) * reach, Math.sin(p.dir) * reach, PLAYER.radius, this.phase);
    for (const puddle of this.honeyPuddles.values()) {
      if (dist(floor, puddle) < radius * 2) {
        this.event({ kind: 'occupied', private: p.id });
        return;
      }
    }

    const id = `h${this.nextId++}`;
    const at = { x: p.x, y: p.y };
    const pool = { x: floor.x, y: floor.y };
    p.state = 'pourHoney';
    p.stateUntil = this.g + pourMs;
    this.honeyPuddles.set(id, {
      ...pool,
      armedAt: p.stateUntil,
      ownerToClear: dist(at, pool) <= radius ? p.id : null,
    });
    this.consume(p, bucket);
    this.event({
      kind: 'cutscene',
      scene: 'honeyPour',
      victim: p.id,
      private: p.id,
      at,
      pool,
      dir: p.dir,
      caption: 'Ловушка из мёда!',
      line: 'Хи-хи-хи!',
      ms: pourMs,
    });
  }

  stepInHoney(p) {
    const { radius, slowMs } = HONEY_TRAP;
    for (const [id, puddle] of this.honeyPuddles) {
      if (this.g < puddle.armedAt) continue;
      const inside = dist(p, puddle) <= radius;
      if (puddle.ownerToClear === p.id) {
        if (!inside) puddle.ownerToClear = null;
        continue;
      }
      if (!inside) continue;
      this.honeyPuddles.delete(id);
      p.stickyUntil = this.g + slowMs;
      p.slowUntil = Math.max(p.slowUntil, p.stickyUntil);
      this.queueScene({
        kind: 'honeyStepped',
        victim: p.id,
        at: { x: p.x, y: p.y },
        pool: { x: puddle.x, y: puddle.y },
        caption: `${p.name} вляпался в мёд!`,
        line: 'Нечестно!',
        ms: 1750,
      });
      return true;
    }
    return false;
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

  // One trap going off on the bear that opened its hideout.
  applyTrap(p, t) {
    const g = this.g;
    const owner = this.players.get(t.owner);
    const counter = COUNTERS[t.type];
    const held = counter ? p.inv.findIndex((i) => i.type === counter) : -1;
    if (held >= 0) {
      this.consume(p, held);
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
    this.capture(t.type, p, owner, CUTSCENE_MS, { furniture: true });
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
    const free = this.alivePlayers().filter((p) => p.state === 'free' && this.g >= p.immuneUntil);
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
    for (const event of landed) this.event(event);
    const aScore = fight.f[a.id].score;
    const bScore = fight.f[b.id].score;
    if (Math.max(aScore, bScore) >= FIGHT.pointsToWin || this.g >= fight.endsAt) {
      this.endFight(fight, aScore === bScore ? null : aScore < bScore ? a : b);
    }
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
      p.state = p === loser ? 'frozen' : 'free';
      p.stateUntil = p === loser ? this.g + FIGHT.freezeMs : 0;
    }
    const scores = { [a.id]: fight.f[a.id].score, [b.id]: fight.f[b.id].score };
    // The winner steals every key the loser carried; the bag stays with the loser.
    const winner = loser && (loser === a ? b : a);
    const stolen = winner?.alive && loser.alive ? loser.keys : 0;
    this.event({ kind: 'fightEnd', a: a.id, b: b.id, loser: loser?.id ?? null, scores, keys: stolen });
    if (stolen > 0) {
      loser.keys = 0;
      for (let i = 0; i < stolen; i++) this.gainKey(winner);
      this.event({ kind: 'keysTaken', from: loser.id, to: winner.id, n: stolen });
    }
  }

  endFightOf(p) {
    if (p.fight && this.fights.has(p.fight)) this.endFight(this.fights.get(p.fight), p);
  }

  // --- Outcomes ----------------------------------------------------------------------

  // Out cold for a while with stars overhead: the bag spills on the floor, and whoever did
  // it takes every key. With nobody to take them, the keys fall on the floor too.
  knockOut(p, by) {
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

  // Rigged furniture looks like any other; only its owner, or a bear who is out, sees the rig.
  furnitureFor(me) {
    const spectator = !me.alive || this.phase === PHASE.OVER;
    return [...this.furniture.values()].map((f) => [
      f.id,
      f.kind,
      f.x,
      f.y,
      f.searched && f.items.length === 0 && !f.rig,
      Boolean(f.rig && (spectator || f.rig.owner === me.id)),
      f.wall.x,
      f.wall.y,
    ]);
  }

  keyLocations() {
    const locations = new Map();
    for (const piece of this.furniture.values()) {
      if (piece.items.some((item) => item.type === 'key')) locations.set(piece.id, [piece.x, piece.y]);
    }
    for (const item of this.items.values()) {
      if (item.type === 'key') locations.set(item.id, [round(item.x), round(item.y)]);
    }
    return locations;
  }

  flush() {
    const events = this.events;
    this.events = [];
    if (!this.maze || this.phase === PHASE.LOBBY || this.phase === PHASE.COUNTDOWN) {
      if (events.length) for (const p of this.players.values()) if (!p.bot) this.sendTo(p.id, { t: 'ev', list: events });
      return;
    }
    const g = this.g;
    const players = [...this.players.values()].map((p) => ({
      id: p.id,
      x: round(p.x),
      y: round(p.y),
      dir: round(p.dir),
      alive: p.alive,
      state: p.state,
      left: Math.max(0, p.stateUntil - g),
      slow: g < p.slowUntil,
      fast: g < p.speedUntil,
      blind: Math.max(0, p.blindUntil - g),
      conf: g < p.confusedUntil,
      wet: g < p.wetUntil,
      stink: g < p.stinkUntil,
      sticky: g < p.stickyUntil,
      electrified: g < p.shockUntil,
      hop: p.state === 'spring' ? Math.min(1, (g - p.flight.t0) / TRAP.spring.flightMs) : 0,
      keys: p.keys,
      conn: p.connected,
      zone: zoneOf(this.maze, p.x, p.y),
    }));
    const items = [...this.items.values()].map((i) => [i.id, i.type, i.x, i.y]);
    const honeyPuddles = [];
    for (const [id, puddle] of this.honeyPuddles) {
      if (g >= puddle.armedAt) honeyPuddles.push([id, round(puddle.x), round(puddle.y)]);
    }
    const fights = [...this.fights.values()].map((f) => fightView(f, g));
    const base = {
      t: 'state',
      phase: this.phase,
      left: Number.isFinite(this.phaseEndsAt) ? Math.max(0, this.phaseEndsAt - g) : null,
      frozen: Boolean(this.cutscene),
      players,
      items,
      honeyPuddles,
      fights,
      winner: this.winner,
    };
    let keyLocations;
    for (const p of this.players.values()) {
      if (p.bot) continue;
      this.sendTo(p.id, {
        ...base,
        doorRigs: [...this.doorRigs.values()]
          .filter((rig) => rig.armedAt <= g && rig.owner === p.id)
          .map(({ door }) => [door.x, door.y, 'doorBattery']),
        furniture: this.furnitureFor(p),
        keyHints:
          p.hintTargets.length && p.alive && this.inGame()
            ? p.hintTargets.map((id) => (keyLocations ??= this.keyLocations()).get(id)).filter(Boolean)
            : undefined,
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
