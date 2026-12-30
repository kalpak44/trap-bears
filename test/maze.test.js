import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMaze, tileAt, isPassable, zoneOf, mirror, encodeTiles, decodeTiles, roomAt } from '../shared/maze.js';
import { TILE, PHASE } from '../shared/constants.js';
import { collides, move, clampInput } from '../shared/physics.js';

function reachable(maze, from, phase) {
  const seen = new Set([`${from.x},${from.y}`]);
  const queue = [from];
  while (queue.length) {
    const { x, y } = queue.shift();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const n = { x: x + dx, y: y + dy };
      const key = `${n.x},${n.y}`;
      if (seen.has(key) || !isPassable(tileAt(maze, n.x, n.y), phase)) continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return seen;
}

test('every quadrant is a mirror image of the first', () => {
  for (const seed of [1, 42, 9999, 123456]) {
    const m = generateMaze(seed);
    for (let y = 0; y < m.size; y++) {
      for (let x = 0; x < m.size; x++) {
        assert.equal(tileAt(m, x, y), tileAt(m, m.size - 1 - x, y));
        assert.equal(tileAt(m, x, y), tileAt(m, x, m.size - 1 - y));
      }
    }
  }
});

test('the same seed always builds the same maze', () => {
  assert.equal(encodeTiles(generateMaze(7).tiles), encodeTiles(generateMaze(7).tiles));
  assert.notEqual(encodeTiles(generateMaze(7).tiles), encodeTiles(generateMaze(8).tiles));
});

test('zones are sealed while gathering and connected while hunting', () => {
  const m = generateMaze(5);
  const gather = reachable(m, m.spawns[0], PHASE.GATHER);
  for (const key of gather) {
    const [x, y] = key.split(',').map(Number);
    assert.equal(zoneOf(m, x + 0.5, y + 0.5), 0);
  }
  const hunt = reachable(m, m.spawns[0], PHASE.HUNT);
  for (const s of m.spawns) assert.ok(hunt.has(`${s.x},${s.y}`));
  assert.ok(!hunt.has(`${m.exit.x},${m.exit.y}`));
  const escape = reachable(m, m.spawns[0], PHASE.ESCAPE);
  assert.ok(escape.has(`${m.exit.x},${m.exit.y}`));
});

test('every spawn is the same walk from the exit', () => {
  const m = generateMaze(77);
  const distance = (from) => {
    const d = new Map([[`${from.x},${from.y}`, 0]]);
    const queue = [from];
    while (queue.length) {
      const c = queue.shift();
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = { x: c.x + dx, y: c.y + dy };
        const key = `${n.x},${n.y}`;
        if (d.has(key) || !isPassable(tileAt(m, n.x, n.y), PHASE.ESCAPE)) continue;
        d.set(key, d.get(`${c.x},${c.y}`) + 1);
        queue.push(n);
      }
    }
    return d;
  };
  const fromExit = distance(m.exit);
  const walks = m.spawns.map((s) => fromExit.get(`${s.x},${s.y}`));
  assert.ok(walks.every((w) => w === walks[0] && w > 0));
});

test('tiles survive the wire encoding and mirror() maps between zones', () => {
  const m = generateMaze(3);
  assert.deepEqual(decodeTiles(encodeTiles(m.tiles)), m.tiles);
  assert.deepEqual(mirror(1, 1, 3, m.size), { x: m.size - 2, y: m.size - 2 });
  assert.equal(tileAt(m, -1, 0), TILE.WALL);
  assert.equal(zoneOf(m, m.q - 1 + 0.5, 3), -1);
});

test('bears slide along walls and never enter them', () => {
  const m = generateMaze(11);
  const start = { x: 1.5, y: 1.5 };
  assert.equal(collides(m, 0.5, 1.5, 0.28, PHASE.GATHER), true);
  const r = move(m, start, -5, 0, 0.28, PHASE.GATHER);
  assert.ok(r.blocked);
  assert.ok(r.x >= 1.28 - 1e-9);
  assert.deepEqual(move(m, start, 0, 0, 0.28, PHASE.GATHER), { x: 1.5, y: 1.5, blocked: false });
  assert.deepEqual(clampInput(3, 4), { x: 0.6, y: 0.8 });
  assert.deepEqual(clampInput(NaN, 0.5), { x: 0, y: 0.5 });
});

test('every zone is a house of themed rooms, and roomAt finds them through the mirror', () => {
  const m = generateMaze(9);
  assert.equal(m.rooms.length, 9);
  assert.equal(roomAt(m, 1.5, 1.5).theme, 'hall');
  assert.equal(roomAt(m, m.size - 1.5, m.size - 1.5).theme, 'hall');
  assert.equal(roomAt(m, m.q - 0.5, 3.5), null);
  assert.ok(m.furnitureSpots.length >= 8);
  for (const f of m.furnitureSpots) assert.equal(tileAt(m, f.x + f.wall.x, f.y + f.wall.y), TILE.WALL);
});
