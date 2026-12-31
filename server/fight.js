import { FIGHT } from '../shared/constants.js';

// A side-view duel on a one-dimensional floor. Positions are arena units, time is game ms.
// Room owns who fights whom and what happens afterwards; this owns the duel itself.

const MOVES = FIGHT.moves;

export function createFight(id, a, b, g) {
  const fighter = (x, facing) => ({
    x,
    y: 0,
    vx: 0,
    vy: 0,
    facing,
    crouch: false,
    block: false,
    act: null,
    buffer: null,
    chain: [],
    stunUntil: 0,
    score: 0,
  });
  return {
    id,
    a: a.id,
    b: b.id,
    startedAt: g,
    endsAt: g + FIGHT.durationMs,
    f: { [a.id]: fighter(-FIGHT.startGap / 2, 1), [b.id]: fighter(FIGHT.startGap / 2, -1) },
  };
}

// presses: { [playerId]: { punch, kick } } collected since the last tick.
// Returns the hits and blocks that landed, for Room to apply and announce.
export function stepFight(fight, players, presses, g, dt, rand) {
  const s = dt / 1000;
  const out = [];
  const ids = [fight.a, fight.b];
  for (const id of ids) {
    const f = fight.f[id];
    const player = players.get(id);
    const foe = fight.f[id === fight.a ? fight.b : fight.a];
    const { input, press } = player.bot ? botControls(f, foe, g) : { input: player.input, press: presses[id] ?? {} };
    const grounded = f.y <= 0;
    if (f.act && g - f.act.t0 >= totalMs(f.act.kind)) f.act = null;
    if (f.act?.kind === 'flop' && grounded && g - f.act.t0 > MOVES.flop.startup + 120) f.act = null;
    const free = g >= f.stunUntil && !f.act;

    f.crouch = free && grounded && input.my > FIGHT.stickThreshold;
    f.block = g >= f.stunUntil && grounded && Boolean(input.gd) && !f.act;
    if (free && !f.block && !f.crouch) f.x += input.mx * FIGHT.walkSpeed * s;
    if (free && grounded && !f.block && input.my < -FIGHT.stickThreshold) f.vy = FIGHT.jumpSpeed;
    // A press during recovery or hitstun is held briefly, so mashing never drops a hit.
    if (press.kick) f.buffer = { kind: 'kick', at: g };
    else if (press.punch) f.buffer = { kind: 'punch', at: g };
    if (f.buffer && g - f.buffer.at > FIGHT.bufferMs) f.buffer = null;
    if (g >= f.stunUntil && !f.act && !f.block && f.buffer) {
      const kind = chooseMove(f, input, grounded, g);
      f.act = { kind, t0: g, hit: false };
      if (kind === 'tackle') f.vx = f.facing * FIGHT.tackleSpeed;
      if (kind === 'backstep') f.vx = -f.facing * FIGHT.backstepSpeed;
      if (kind === 'flop') f.vy = -FIGHT.flopSpeed;
      f.buffer = null;
    }

    f.x += f.vx * s;
    f.vx *= Math.pow(0.02, s);
    f.vy -= FIGHT.gravity * s;
    f.y = Math.max(0, f.y + f.vy * s);
    if (f.y === 0) f.vy = Math.max(0, f.vy);
    f.x = Math.max(-FIGHT.arena, Math.min(FIGHT.arena, f.x));
  }

  // Bears cannot walk through each other; overlap is split evenly.
  const [fa, fb] = ids.map((id) => fight.f[id]);
  const gap = fb.x - fa.x;
  if (Math.abs(gap) < FIGHT.minGap) {
    const push = (FIGHT.minGap - Math.abs(gap)) / 2;
    const dir = gap >= 0 ? 1 : -1;
    fa.x -= push * dir;
    fb.x += push * dir;
  }
  fa.facing = fb.x >= fa.x ? 1 : -1;
  fb.facing = -fa.facing;

  for (const [me, foe] of [
    [fight.a, fight.b],
    [fight.b, fight.a],
  ]) {
    const f = fight.f[me];
    const t = fight.f[foe];
    if (!f.act || f.act.hit || f.act.kind === 'backstep') continue;
    const m = MOVES[f.act.kind];
    const since = g - f.act.t0;
    if (since < m.startup || since > m.startup + m.active) continue;
    const reach = (t.x - f.x) * f.facing;
    if (reach < 0 || reach > m.range) continue;
    // Punches fly over a crouching bear; ground kicks pass under one in the air.
    if (f.act.kind === 'punch' && t.crouch) continue;
    if ((f.act.kind === 'kick' || f.act.kind === 'tackle') && t.y > FIGHT.airDodge) continue;
    f.act.hit = true;
    if (t.block) {
      t.vx = f.facing * FIGHT.blockPush;
      f.stunUntil = g + FIGHT.blockedStunMs;
      out.push({ kind: 'blocked', by: foe, to: me });
      continue;
    }
    const crit = rand() < FIGHT.critChance;
    t.vx = f.facing * m.knockback * (crit ? 1.6 : 1);
    if (m.launch) t.vy = m.launch;
    t.stunUntil = g + m.hitstun;
    t.act = null;
    t.chain = [];
    // Three punches landed in a row make the third a flurry.
    f.chain = f.chain.filter((c) => g - c.at <= FIGHT.comboWindowMs);
    const flurry = f.act.kind === 'punch' && f.chain.length >= 2 && f.chain.slice(-2).every((c) => c.kind === 'punch');
    f.chain.push({ kind: f.act.kind, at: g });
    const combo = COMBO_NAMES[f.act.kind] ?? (flurry ? 'Лапки-тарахтелки' : null);
    if (flurry) f.chain = [];
    const points = combo ? 2 : 1;
    f.score += points;
    out.push({ kind: 'hit', by: me, to: foe, move: f.act.kind, points, crit, combo });
  }
  return out;
}

function botControls(fighter, foe, g) {
  const gap = foe.x - fighter.x;
  const distance = Math.abs(gap);
  const direction = Math.sign(gap);
  const ready = !fighter.act && g >= fighter.stunUntil && g >= (fighter.nextMoveAt ?? 0);
  const attackingFoe = foe.act && g - foe.act.t0 < MOVES[foe.act.kind].startup;
  const retreat = ready && attackingFoe && distance < 1.4 && Math.abs(fighter.x - direction) < FIGHT.arena;
  const inRange = distance <= MOVES.kick.range - 0.1;
  const punch = ready && !retreat && distance <= MOVES.punch.range - 0.05 && !foe.crouch;
  const kick = ready && (retreat || (inRange && !punch));
  if (punch || kick) fighter.nextMoveAt = g + 720;
  return { input: { mx: retreat ? -direction : inRange ? 0 : direction, my: 0, gd: false }, press: { punch, kick } };
}

const COMBO_NAMES = { uppercut: 'Апперкот', flop: 'Плюх', tackle: 'Таран', whirl: 'Медвежий вихрь' };

// Which move a press becomes depends on what the bear is doing when it fires.
function chooseMove(f, input, grounded, g) {
  const press = f.buffer.kind;
  if (press === 'punch') {
    if (!grounded) return 'flop';
    if (input.my > FIGHT.stickThreshold) return 'uppercut';
    return 'punch';
  }
  if (!grounded) return 'airkick';
  if (input.mx * f.facing < -0.7) return 'backstep';
  const recent = f.chain.filter((c) => g - c.at <= FIGHT.comboWindowMs);
  if (recent.length >= 2 && recent.slice(-2).every((c) => c.kind === 'punch')) {
    f.chain = [];
    return 'whirl';
  }
  if (Math.abs(input.mx) > 0.7 && Math.sign(input.mx) === f.facing) return 'tackle';
  return 'kick';
}

function totalMs(kind) {
  const m = MOVES[kind];
  return m.startup + m.active + m.recovery;
}

// What clients need to draw the duel; `at` lets them time the attack animation.
export function fightView(fight, g) {
  const s = {};
  for (const [id, f] of Object.entries(fight.f)) {
    s[id] = {
      x: round(f.x),
      y: round(f.y),
      face: f.facing,
      cr: f.crouch,
      bl: f.block,
      st: g < f.stunUntil,
      score: f.score,
      act: f.act?.kind ?? null,
      at: f.act ? g - f.act.t0 : 0,
    };
  }
  return { id: fight.id, a: fight.a, b: fight.b, left: Math.max(0, fight.endsAt - g), s };
}

function round(n) {
  return Math.round(n * 100) / 100;
}
