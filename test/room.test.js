import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../server/room.js';
import { Rooms } from '../server/rooms.js';
import {
  PHASE,
  PHASE_MS,
  TRAP,
  CUTSCENE_MS,
  KO,
  FURNITURE_RULES,
  JUMP,
  DOOR_CUTSCENE_MS,
  FIGHT,
  PLAYER,
  DISCONNECT_GRACE_MS,
} from '../shared/constants.js';
import { sanitizeLook, randomLook, defaultLook } from '../shared/looks.js';
import { KEYS_NEEDED } from '../shared/items.js';
import { caption } from '../server/lines.js';

function setup(count = 2) {
  let clock = 0;
  const sent = [];
  const room = new Room({ code: 'TEST', send: (id, msg) => sent.push({ id, msg }), now: () => clock, rand: () => 0.5 });
  const ids = [];
  for (let i = 0; i < count; i++) {
    const { player } = room.join(`token-${i}-xxxx`, `Bear${i}`);
    ids.push(player.id);
  }
  const advance = (ms) => {
    for (let t = 0; t < ms; t += 50) {
      clock += 50;
      room.tick();
    }
  };
  const start = () => {
    for (const id of ids) room.handle(id, { t: 'ready', ready: true });
    advance(PHASE_MS.countdown + 100);
  };
  // The round opens straight into the hunt now; kept as a name the tests read well with.
  const toHunt = start;
  return { room, ids, sent, advance, start, toHunt, p: (i) => room.players.get(ids[i]), skipCutscenes: () => advance(CUTSCENE_MS * 3) };
}

test('the game needs two ready bears and starts after a countdown', () => {
  const { room, ids, advance } = setup(1);
  room.handle(ids[0], { t: 'ready', ready: true });
  assert.equal(room.phase, PHASE.LOBBY);
  const { player } = room.join('token-late-xxxx', 'Late');
  room.handle(player.id, { t: 'ready', ready: true });
  assert.equal(room.phase, PHASE.COUNTDOWN);
  room.handle(player.id, { t: 'ready', ready: false });
  assert.equal(room.phase, PHASE.LOBBY);
  room.handle(player.id, { t: 'ready', ready: true });
  advance(PHASE_MS.countdown + 100);
  assert.equal(room.phase, PHASE.HUNT);
  assert.equal(room.phaseEndsAt, Infinity);
  assert.equal(room.furniture.size, 4 * room.maze.furnitureSpots.length);
  assert.equal(room.join('token-new-xxxxx', 'Nope').error, 'Игра уже идёт');
});

test('two bears start in opposite zones, and every zone hides the same things in the same furniture', () => {
  const { room, start, p } = setup(2);
  start();
  assert.deepEqual([p(0).slot, p(1).slot], [0, 3]);
  const byZone = [0, 1, 2, 3].map((z) =>
    [...room.furniture.values()]
      .filter((f) => f.zone === z)
      .map((f) => `${f.kind}:${f.items.map((i) => i.type).join('+')}`)
      .join('|'),
  );
  assert.ok(byZone.every((z) => z === byZone[0]));
  assert.ok(byZone[0].includes('key'));
  // Some pieces are left empty on purpose.
  assert.ok([...room.furniture.values()].some((f) => f.items.length === 0));
});

test('looks are cosmetic and sanitised', () => {
  const { room, ids, p } = setup(2);
  room.handle(ids[0], { t: 'look', look: { fur: 'mint', hat: 'rocket', eyes: 'star' } });
  assert.equal(p(0).look.fur, 'mint');
  assert.equal(p(0).look.hat, 'none');
  assert.equal(p(0).look.eyes, 'star');
  assert.deepEqual(sanitizeLook(null), defaultLook());
  const r = randomLook(() => 0);
  assert.equal(r.fur, 'cocoa');
  room.handle(ids[0], { t: 'name', name: '<b>Супер мишка длинное имя</b>' });
  assert.equal(p(0).name.length <= 14, true);
});

function furnitureOf(room, zone, pred = () => true) {
  return [...room.furniture.values()].find((f) => f.zone === zone && pred(f));
}

test('searching furniture fills the bag and finds keys', () => {
  const { room, ids, start, advance, p } = setup(2);
  start();
  const bear = p(0);
  const piece = furnitureOf(room, 0, (f) => f.items.some((i) => i.type === 'key'));
  bear.x = piece.x;
  bear.y = piece.y;
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 0, b: 0, s: 1 });
  advance(50);
  assert.equal(bear.state, 'search');
  advance(FURNITURE_RULES.searchMs + 50);
  assert.equal(bear.state, 'free');
  assert.equal(bear.keys, 1);
  assert.ok(!piece.items.some((i) => i.type === 'key'));
});

test('traps can be set while gathering, on the floor or hidden in furniture', () => {
  const { room, ids, start, advance, p, sent } = setup(2);
  start();
  const bear = p(0);
  bear.inv = [
    { type: 'shovel', uses: 1 },
    { type: 'swatter', uses: 1 },
  ];
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(50);
  assert.equal([...room.traps.values()].filter((t) => t.type === 'pit').length, 1);

  const piece = furnitureOf(room, 3);
  bear.x = piece.x;
  bear.y = piece.y;
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 2, b: 0 });
  advance(50);
  assert.deepEqual(piece.rig, { type: 'swatter', owner: bear.id });
  assert.equal(bear.inv.length, 0);
  assert.equal(room.furnitureFor(bear).find((f) => f[0] === piece.id)[5], true);
  assert.equal(room.furnitureFor(p(1)).find((f) => f[0] === piece.id)[5], false);

  // The next bear to open it gets the surprise.
  const victim = p(1);
  victim.x = piece.x;
  victim.y = piece.y;
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 0, s: 1 });
  advance(FURNITURE_RULES.searchMs + 100);
  assert.equal(victim.state, 'swatter');
  assert.equal(piece.rig, null);
  const scene = sent
    .filter((x) => x.msg.t === 'state')
    .flatMap((x) => x.msg.ev)
    .find((e) => e.kind === 'cutscene' && e.scene === 'swatter');
  assert.match(scene.caption, /^Сюрприз!/);
});

test('the new traps: spring, pie, potion, bucket, tickler, stink and bubble', () => {
  const { room, ids, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const v = p(1);
  v.immuneUntil = Infinity;
  const owner = p(0).id;
  let n = 0;
  const hit = (type) => {
    room.traps.set(`n${++n}`, { id: `n${n}`, type, x: v.x, y: v.y, owner, group: `g${n}`, occupant: null });
    advance(50);
    // Through this trap's own cutscene only: the world is frozen while it plays.
    advance(CUTSCENE_MS + 100);
  };

  const from = { x: v.x, y: v.y };
  room.traps.set('sp', { id: 'sp', type: 'spring', x: v.x, y: v.y, owner, group: 'sp', occupant: null });
  advance(50);
  assert.equal(v.state, 'spring');
  skipCutscenes();
  advance(TRAP.spring.flightMs + 100);
  assert.ok(Math.hypot(v.x - from.x, v.y - from.y) >= TRAP.spring.minHop - 0.01);
  advance(TRAP.spring.stunMs + 100);
  assert.equal(v.state, 'free');

  hit('pie');
  assert.ok(v.blindUntil > room.g);

  hit('potion');
  const x0 = v.x;
  room.handle(ids[1], { t: 'input', mx: 1, my: 0, a: 0, b: 0 });
  advance(200);
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 0 });
  assert.ok(v.x <= x0);

  hit('bucket');
  assert.ok(v.slowUntil > room.g && v.wetUntil > room.g);

  v.inv = [{ type: 'club', uses: 5 }];
  hit('tickler');
  assert.equal(v.inv.length, 0);
  assert.ok([...room.items.values()].some((i) => i.type === 'club'));

  advance(TRAP.tickler.holdMs);
  hit('stink');
  assert.ok(v.stinkUntil > room.g);

  hit('bubble');
  assert.equal(v.state, 'bubble');
  advance(TRAP.bubble.holdMs + 100);
  assert.equal(v.state, 'free');
});

test('a trap over a door falls on whoever walks through, jumping or not', () => {
  const { room, ids, toHunt, advance, p, sent } = setup(2);
  toHunt();
  const [owner, v] = [p(0), p(1)];
  const door = [...room.doors.values()][0];
  owner.x = door.x + 0.5;
  owner.y = door.y + 0.5;
  owner.inv = [{ type: 'honeybucket', uses: 1 }];
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(50);
  assert.deepEqual(door.rig, { type: 'honeybucket', owner: owner.id });
  owner.x = owner.y = 1.5;

  v.immuneUntil = Infinity;
  v.x = door.x + 0.5;
  v.y = door.y + 0.5;
  v.jumpUntil = room.g + 10_000;
  advance(50);
  assert.equal(v.state, 'honeybucket');
  assert.ok(v.stickyUntil > room.g);
  assert.equal(door.rig, null);
  const scene = sent
    .filter((x) => x.msg.t === 'state')
    .flatMap((x) => x.msg.ev)
    .find((e) => e.kind === 'cutscene' && e.scene === 'honeybucket');
  assert.match(scene.caption, /^Сюрприз над дверью!/);
});

test('a slippery floor slides the bear until it smacks into a wall', () => {
  const { room, ids, toHunt, advance, p, sent } = setup(2);
  toHunt();
  const v = p(1);
  v.immuneUntil = Infinity;
  room.handle(ids[1], { t: 'input', mx: -1, my: 0, a: 0, b: 0 });
  room.traps.set('soap', { id: 'soap', type: 'soap', x: v.x, y: v.y, owner: p(0).id, group: 's', occupant: null });
  advance(50);
  assert.equal(v.state, 'skate');
  assert.equal(room.cutscene, null);
  advance(TRAP.soap.maxSlideMs);
  assert.equal(v.state, 'stun');
  assert.equal(v.hp, PLAYER.maxHp - TRAP.soap.damage);
  const scenes = sent
    .filter((x) => x.msg.t === 'state' && x.id === ids[0])
    .flatMap((x) => x.msg.ev)
    .filter((e) => e.kind === 'cutscene' && e.scene === 'soap');
  assert.equal(scenes.length, 1);
});

test('a counter defuses its trap and is used up', () => {
  const { room, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const v = p(1);
  v.immuneUntil = Infinity;
  v.inv = [{ type: 'umbrella', uses: 1 }];
  room.traps.set('s', { id: 's', type: 'swatter', x: v.x, y: v.y, owner: p(0).id, group: 'x', occupant: null });
  advance(50);
  assert.equal(v.state, 'free');
  assert.equal(v.hp, PLAYER.maxHp);
  assert.equal(v.inv.length, 0);
  assert.equal(room.cutscene.kind, 'saved');
  assert.match(room.cutscene.caption, /☂️/);
  skipCutscenes();
  room.traps.set('s2', { id: 's2', type: 'swatter', x: v.x, y: v.y, owner: p(0).id, group: 'y', occupant: null });
  advance(50);
  assert.equal(v.state, 'swatter');
});

test('keys are picked up, dropped on a knockout and stolen in a fight', () => {
  const { room, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const [a, b] = [p(0), p(1)];
  a.immuneUntil = b.immuneUntil = Infinity;
  room.items.set('k1', { id: 'k1', type: 'key', x: a.x, y: a.y });
  advance(50);
  assert.equal(a.keys, 1);

  // A knockout by another bear hands that bear every key, and spills the bag.
  a.inv = [{ type: 'club', uses: 5 }];
  room.knockOut(a, b);
  assert.equal(a.keys, 0);
  assert.equal(b.keys, 1);
  assert.equal(a.state, 'ko');
  assert.equal(a.alive, true);
  assert.equal(a.inv.length, 0);
  assert.ok([...room.items.values()].some((i) => i.type === 'club'));
  skipCutscenes();
  advance(KO.dizzyMs);
  assert.equal(a.state, 'free');
  assert.equal(a.hp, PLAYER.maxHp);

  // A knockout by a trap with nobody behind it drops the keys on the floor.
  a.keys = 1;
  room.knockOut(a, null);
  assert.equal([...room.items.values()].filter((i) => i.type === 'key').length, 1);
  skipCutscenes();
  advance(KO.dizzyMs);

  b.keys = 0;
  const fight = { id: 'f', a: b.id, b: p(0).id };
  a.keys = 2;
  room.fights.set('f', fight);
  room.endFight(fight, a);
  assert.equal(b.keys, 1);
  assert.equal(a.keys, 1);
});

test('a pit hides among identical patches and freezes the world when someone falls in', () => {
  const { room, ids, toHunt, advance, p, sent } = setup(2);
  toHunt();
  assert.equal(room.phase, PHASE.HUNT);
  const owner = p(0);
  const victim = p(1);
  owner.inv = [{ type: 'shovel', uses: 1 }];
  owner.sel = 0;
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(50);
  const placed = [...room.traps.values()];
  assert.equal(placed.length, 3);
  assert.equal(placed.filter((t) => t.type === 'pit').length, 1);
  assert.equal(new Set(placed.map((t) => `${t.x},${t.y}`)).size, 3);

  const seen = room.viewFor(victim);
  assert.deepEqual(
    seen.map((t) => t.type),
    ['mask', 'mask', 'mask'],
  );
  assert.equal(room.viewFor(owner).filter((t) => t.type === 'pit' && t.mine).length, 1);

  const pit = placed.find((t) => t.type === 'pit');
  const decoy = placed.find((t) => t.type === 'mask');
  owner.x = 1.5;
  owner.y = 3.5;
  victim.immuneUntil = Infinity;
  victim.x = decoy.x;
  victim.y = decoy.y;
  advance(50);
  assert.equal(room.traps.has(decoy.id), false);
  assert.equal(victim.state, 'free');

  victim.x = pit.x;
  victim.y = pit.y;
  const hp = victim.hp;
  advance(50);
  assert.equal(victim.state, 'pit');
  assert.equal(victim.hp, hp - TRAP.pit.damage);
  assert.equal([...room.traps.values()].filter((t) => t.type === 'mask').length, 0);
  assert.ok(room.cutscene);
  const g = room.g;
  advance(CUTSCENE_MS - 200);
  assert.equal(room.g, g);
  advance(400);
  assert.equal(room.cutscene, null);
  advance(TRAP.pit.holdMs + 100);
  assert.equal(victim.state, 'free');
  assert.equal(room.traps.size, 0);
  const caps = sent
    .filter((s) => s.msg.t === 'state')
    .flatMap((s) => s.msg.ev)
    .filter((e) => e.kind === 'cutscene' && e.scene === 'pit');
  assert.match(caps[0].caption, /Мишка Bear1 упал в яму игрока Bear0/);
});

test('leaves place three empty patches, and a jump clears any patch', () => {
  const { room, ids, toHunt, advance, p } = setup(2);
  toHunt();
  p(0).inv = [{ type: 'leaves', uses: 1 }];
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(50);
  assert.equal([...room.traps.values()].filter((t) => t.type === 'mask').length, 3);

  const v = p(1);
  v.immuneUntil = Infinity;
  room.traps.set('n', { id: 'n', type: 'net', x: v.x, y: v.y, owner: p(0).id, group: 'x', occupant: null });
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 1 });
  advance(50);
  assert.equal(v.state, 'free');
  assert.ok(room.traps.has('n'));
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 2 });
  advance(JUMP.ms + 100);
  assert.equal(v.state, 'net');
});

test('a ladder shortens the pit and is used up', () => {
  const { room, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const victim = p(1);
  victim.inv = [{ type: 'ladder', uses: 1 }];
  room.traps.set('t1', { id: 't1', type: 'pit', x: 5.5, y: 5.5, owner: p(0).id, covered: false, occupant: null });
  victim.x = 5.5;
  victim.y = 5.5;
  advance(50);
  assert.equal(victim.state, 'pit');
  assert.equal(victim.inv.length, 0);
  skipCutscenes();
  advance(TRAP.pit.ladderMs + 100);
  assert.equal(victim.state, 'free');
});

test('banana, honey, net and decoy leaves each do their own thing', () => {
  const { room, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const v = p(1);
  const owner = p(0).id;
  v.immuneUntil = Infinity;
  const place = (type) => {
    room.traps.set(type, { id: type, type, x: v.x, y: v.y, owner, covered: false, occupant: null });
    advance(50);
  };
  place('magnet');
  assert.ok(v.slowUntil > room.g);
  skipCutscenes();
  place('honey');
  assert.equal(v.state, 'honey');
  skipCutscenes();
  advance(TRAP.honey.holdMs + 100);
  place('swatter');
  assert.equal(v.state, 'swatter');
  assert.equal(v.hp, PLAYER.maxHp - TRAP.swatter.damage);
  skipCutscenes();
  advance(TRAP.swatter.holdMs + 100);
  place('net');
  assert.equal(v.state, 'net');
  skipCutscenes();
  advance(TRAP.net.holdMs + 100);
  assert.equal(v.state, 'free');
  place('mask');
  assert.equal(room.traps.has('mask'), false);
  assert.equal(room.cutscene, null);
  place('banana');
  assert.equal(v.state, 'slide');
  skipCutscenes();
  advance(TRAP.banana.slideMs + TRAP.banana.stunMs + 200);
  assert.equal(v.state, 'free');
});

test('the vacuum appears with the hunt and blows a bear out unless a helmet saves it', () => {
  const { room, toHunt, advance, p, skipCutscenes } = setup(3);
  toHunt();
  assert.equal([...room.items.values()].filter((i) => i.type === 'vacuum').length, 4);
  const [owner, saved, gone] = [p(0), p(1), p(2)];
  for (const v of [saved, gone]) v.immuneUntil = Infinity;
  saved.inv = [{ type: 'helmet', uses: 3 }];
  room.traps.set('v1', { id: 'v1', type: 'vacuum', x: saved.x + 2, y: saved.y, owner: owner.id, covered: false, occupant: null });
  const spawn = { x: saved.x, y: saved.y };
  saved.x += 2;
  advance(50);
  assert.equal(saved.alive, true);
  assert.equal(saved.inv.length, 0);
  assert.deepEqual({ x: saved.x, y: saved.y }, spawn);
  skipCutscenes();
  // Without a helmet the bear is blown home and sees stars, but stays in the game.
  gone.keys = 1;
  const home = { x: gone.x, y: gone.y };
  gone.x += 2;
  room.traps.set('v2', { id: 'v2', type: 'vacuum', x: gone.x, y: gone.y, owner: owner.id, covered: false, occupant: null });
  advance(50);
  assert.equal(gone.alive, true);
  assert.equal(gone.state, 'ko');
  assert.deepEqual({ x: gone.x, y: gone.y }, home);
  assert.equal(owner.keys, 1);
});

test('bears that meet fight a side-view duel: punches, crouches, blocks and kicks', () => {
  const { room, ids, toHunt, advance, p, sent } = setup(2);
  toHunt();
  const a = p(0);
  const b = p(1);
  b.x = a.x + 0.3;
  b.y = a.y;
  advance(50);
  assert.equal(a.state, 'fight');
  const fight = [...room.fights.values()][0];
  assert.equal(fight.endsAt - fight.startedAt, FIGHT.durationMs);
  const fa = fight.f[a.id];
  const fb = fight.f[b.id];

  // Walk in until in punch range.
  room.handle(ids[0], { t: 'input', mx: 1, my: 0, a: 0, b: 0 });
  advance(900);
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 0, b: 0 });
  advance(50);
  assert.ok(fb.x - fa.x <= FIGHT.moves.punch.range);

  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(400);
  assert.equal(b.hp, PLAYER.maxHp - FIGHT.moves.punch.damage);

  // A crouching bear ducks under the punch.
  advance(600);
  fa.x = fb.x - 0.8;
  room.handle(ids[1], { t: 'input', mx: 0, my: 1, a: 0, b: 0 });
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 2, b: 0 });
  advance(400);
  assert.equal(b.hp, PLAYER.maxHp - FIGHT.moves.punch.damage);

  // A blocking bear takes nothing and pushes the attacker into a short stun.
  fa.x = fb.x - 0.8;
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 0, gd: true });
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 2, b: 1 });
  advance(500);
  assert.equal(b.hp, PLAYER.maxHp - FIGHT.moves.punch.damage);
  const evs = sent.filter((x) => x.msg.t === 'state').flatMap((x) => x.msg.ev);
  assert.ok(evs.some((e) => e.kind === 'blocked'));

  // A kick in the air is a flying kick, and a club adds to it.
  advance(600);
  room.handle(ids[1], { t: 'input', mx: 0, my: 0, a: 0, b: 0, gd: false });
  fa.x = fb.x - 0.9;
  a.inv = [{ type: 'club', uses: 1 }];
  room.handle(ids[0], { t: 'input', mx: 0, my: -1, a: 2, b: 1 });
  advance(100);
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 2, b: 2 });
  advance(500);
  assert.equal(b.hp, PLAYER.maxHp - FIGHT.moves.punch.damage - FIGHT.moves.airkick.damage - FIGHT.clubBonus);
  assert.equal(a.inv.length, 0);

  const view = sent.filter((x) => x.msg.t === 'state').at(-1).msg.fights[0];
  assert.equal(view.s[a.id].face, 1);

  // On time, the bear with less health loses and is left dizzy.
  fight.endsAt = room.g + 50;
  advance(100);
  assert.equal(b.state, 'stun');
  assert.equal(room.fights.size, 0);
  const ended = sent
    .filter((x) => x.msg.t === 'state')
    .flatMap((x) => x.msg.ev)
    .find((e) => e.kind === 'fightEnd');
  assert.equal(ended.loser, b.id);
  assert.ok(a.immuneUntil > room.g);
});

test('a knockout in a fight takes the keys but never ends the game', () => {
  const { room, ids, toHunt, advance, p, skipCutscenes } = setup(2);
  toHunt();
  const a = p(0);
  const b = p(1);
  b.hp = 3;
  b.keys = 2;
  b.x = a.x + 0.3;
  b.y = a.y;
  advance(50);
  const fight = [...room.fights.values()][0];
  fight.f[a.id].x = fight.f[b.id].x - 0.8;
  room.handle(ids[0], { t: 'input', mx: 0, my: 0, a: 1, b: 0 });
  advance(400);
  assert.equal(b.state, 'ko');
  assert.equal(a.keys, 2);
  skipCutscenes();
  assert.equal(room.phase, PHASE.HUNT);
});

test('the fourth key opens the exit, and its holder wins by reaching it', () => {
  const { room, toHunt, advance, p } = setup(3);
  toHunt();
  const runner = p(2);
  runner.x = 5.5;
  runner.y = 5.5;
  runner.keys = KEYS_NEEDED - 1;
  room.items.set('k', { id: 'k', type: 'key', x: runner.x, y: runner.y });
  advance(50);
  assert.equal(room.phase, PHASE.ESCAPE);
  assert.equal(room.cutscene.kind, 'door');
  assert.match(room.cutscene.caption, /нашёл все 4 ключа/);
  advance(DOOR_CUTSCENE_MS + 100);

  // Standing on the exit without the keys wins nothing.
  const other = p(1);
  other.x = room.maze.exit.x + 0.5;
  other.y = room.maze.exit.y + 0.5;
  advance(100);
  assert.equal(room.phase, PHASE.ESCAPE);
  other.x = other.y = 1.5;

  runner.x = room.maze.exit.x + 0.5;
  runner.y = room.maze.exit.y - 0.5;
  room.handle(runner.id, { t: 'input', mx: 0, my: 1, a: 0, b: 0 });
  advance(600);
  assert.equal(room.phase, PHASE.OVER);
  assert.equal(room.winner, runner.id);
});

test('a bear that disconnects mid-game can return, or is eliminated after the grace period', () => {
  const { room, ids, toHunt, advance, p } = setup(3);
  toHunt();
  room.leave(ids[2]);
  assert.equal(p(2).connected, false);
  room.join('token-2-xxxx', null);
  assert.equal(p(2).connected, true);
  room.leave(ids[2]);
  advance(DISCONNECT_GRACE_MS + 200);
  assert.equal(p(2).alive, false);
  room.leave(ids[0]);
  room.leave(ids[1]);
  assert.equal(room.isEmpty(), true);
});

test('the registry hands out codes and drops rooms left empty', () => {
  let clock = 0;
  const rooms = new Rooms({ send: () => {}, now: () => clock });
  const room = rooms.create();
  assert.equal(rooms.get(room.code.toLowerCase()), room);
  assert.equal(rooms.get(42), undefined);
  clock = 61_000;
  rooms.tick();
  assert.equal(rooms.get(room.code), undefined);
});

test('captions keep names in the nominative', () => {
  assert.equal(caption('pit', 'Маша', 'Петя'), 'Мишка Маша упал в яму игрока Петя!');
  assert.equal(caption('ko', 'Маша', null), 'Мишка Маша видит звёздочки!');
});
