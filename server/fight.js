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
    iceUntil: 0,
    punchStarts: [],
    score: 0,
  });
  return {
    id,
    a: a.id,
    b: b.id,
    startedAt: g,
    endsAt: g + FIGHT.durationMs,
    orbs: [],
    nextOrb: 0,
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
    if (press.kick || press.punch) f.buffer = { kind: press.kick ? 'kick' : 'punch', mx: input.mx, my: input.my, at: g };
    if (f.buffer && g - f.buffer.at > FIGHT.bufferMs) f.buffer = null;
    if (g >= f.stunUntil && !f.act && !f.block && f.buffer) {
      f.punchStarts = f.punchStarts.filter((at) => g - at <= FIGHT.comboWindowMs);
      const kind = chooseMove(f, grounded);
      if (kind === 'punch') f.punchStarts.push(g);
      else f.punchStarts = [];
      f.act = { kind, t0: g, hit: false };
      if (kind === 'tackle') f.vx = f.facing * FIGHT.tackleSpeed;
      if (kind === 'backstep') f.vx = -f.facing * FIGHT.backstepSpeed;
      if (kind === 'whirl') f.vx = f.facing * FIGHT.whirlSpeed;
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
    if (f.act.kind === 'orb') {
      f.act.hit = true;
      fight.orbs.push({ id: ++fight.nextOrb, owner: me, target: foe, x: f.x + f.facing * 0.4, dir: f.facing });
      continue;
    }
    const reach = (t.x - f.x) * f.facing;
    if (reach < 0 || reach > m.range) continue;
    // Punches fly over a crouching bear; low attacks pass under a jumping bear.
    if (f.act.kind === 'punch' && t.crouch) continue;
    if (['kick', 'tackle', 'ice'].includes(f.act.kind) && t.y > FIGHT.airDodge) continue;
    f.act.hit = true;
    out.push(landHit(fight, me, foe, f.act.kind, f.facing, g, rand));
  }

  fight.orbs = fight.orbs.filter((orb) => {
    const target = fight.f[orb.target];
    const nextX = orb.x + orb.dir * FIGHT.orb.speed * s;
    const { radius, dodgeHeight } = FIGHT.orb;
    if (target.y <= dodgeHeight && target.x >= Math.min(orb.x, nextX) - radius && target.x <= Math.max(orb.x, nextX) + radius) {
      out.push(landHit(fight, orb.owner, orb.target, 'orb', orb.dir, g, rand));
      return false;
    }
    orb.x = nextX;
    return Math.abs(nextX) <= FIGHT.arena + radius;
  });
  return out;
}

function landHit(fight, me, foe, kind, direction, g, rand) {
  const attacker = fight.f[me];
  const target = fight.f[foe];
  const move = MOVES[kind];
  if (target.block) {
    target.vx = direction * FIGHT.blockPush;
    target.stunUntil = g + FIGHT.blockedStunMs;
    return { kind: 'blocked', by: foe, to: me, move: kind };
  }

  const crit = kind !== 'ice' && rand() < FIGHT.critChance;
  target.vx = direction * move.knockback * (crit ? 1.6 : 1);
  if (move.launch) target.vy = move.launch;
  if (kind === 'ice') target.iceUntil = g + move.hitstun;
  target.stunUntil = Math.max(target.iceUntil, g + move.hitstun);
  target.act = null;
  target.chain = [];
  target.punchStarts = [];
  // Three punches landed in a row make the third a flurry.
  attacker.chain = attacker.chain.filter((hit) => g - hit.at <= FIGHT.comboWindowMs);
  const flurry = kind === 'punch' && attacker.chain.length >= 2 && attacker.chain.slice(-2).every((hit) => hit.kind === 'punch');
  attacker.chain.push({ kind, at: g });
  const combo = COMBO_NAMES[kind] ?? (flurry ? 'Лапки-тарахтелки' : null);
  if (flurry) attacker.chain = [];
  const points = combo ? 2 : 1;
  attacker.score += points;
  return { kind: 'hit', by: me, to: foe, move: kind, points, crit, combo };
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
function chooseMove(f, grounded) {
  const { kind: press, mx, my } = f.buffer;
  const backward = mx * f.facing < -0.7;
  if (press === 'punch') {
    if (!grounded) return 'flop';
    if (my > FIGHT.stickThreshold) return 'uppercut';
    if (backward) return 'ice';
    return 'punch';
  }
  if (!grounded) return 'airkick';
  if (my > FIGHT.stickThreshold) return 'orb';
  if (backward) return 'backstep';
  if (f.punchStarts.length >= 2) {
    f.chain = [];
    return 'whirl';
  }
  if (mx * f.facing > 0.7) return 'tackle';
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
      ice: g < f.iceUntil,
      score: f.score,
      act: f.act?.kind ?? null,
      at: f.act ? g - f.act.t0 : 0,
    };
  }
  const orbs = fight.orbs.map(({ id, x, dir }) => [id, round(x), dir]);
  return { id: fight.id, a: fight.a, b: fight.b, left: Math.max(0, fight.endsAt - g), orbs, s };
}

function round(n) {
  return Math.round(n * 100) / 100;
}
