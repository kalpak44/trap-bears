import { QUADRANT, TILE, PHASE } from './constants.js';
import { createRng } from './rng.js';

// Zones are numbered by quadrant: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right.
// One quadrant is generated and mirrored into the other three, so every zone has the same
// paths, the same distance to the exit and the same items at the same spots.

const BRAID_CHANCE = 0.18;

export function mapSize(q = QUADRANT) {
  return 2 * q - 1;
}

export function mirror(x, y, zone, size) {
  return {
    x: zone & 1 ? size - 1 - x : x,
    y: zone & 2 ? size - 1 - y : y,
  };
}

function carveQuadrant(q, rng) {
  const grid = Array.from({ length: q }, () => new Array(q).fill(TILE.WALL));
  const stack = [[1, 1]];
  grid[1][1] = TILE.FLOOR;
  const dirs = [
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ];
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const open = rng
      .shuffle(dirs)
      .map(([dx, dy]) => [x + dx, y + dy, dx, dy])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < q - 1 && ny < q - 1 && grid[ny][nx] === TILE.WALL);
    if (!open.length) {
      stack.pop();
      continue;
    }
    const [nx, ny, dx, dy] = open[0];
    grid[y + dy / 2][x + dx / 2] = TILE.FLOOR;
    grid[ny][nx] = TILE.FLOOR;
    stack.push([nx, ny]);
  }
  // Loops give a chased bear a way round a trap instead of a single dead-end corridor.
  for (let y = 1; y < q - 1; y++) {
    for (let x = 1; x < q - 1; x++) {
      const between = (x % 2 === 1) !== (y % 2 === 1);
      if (between && grid[y][x] === TILE.WALL && rng.next() < BRAID_CHANCE) grid[y][x] = TILE.FLOOR;
    }
  }
  return grid;
}

export function generateMaze(seed, q = QUADRANT) {
  const rng = createRng(seed);
  const size = mapSize(q);
  const mid = q - 1;
  const quad = carveQuadrant(q, rng);
  const tiles = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const qx = x < q ? x : 2 * q - 2 - x;
      const qy = y < q ? y : 2 * q - 2 - y;
      tiles[y * size + x] = quad[qy][qx];
    }
  }
  const set = (x, y, t) => (tiles[y * size + x] = t);

  // One gate on each of the four divider segments, on an odd row so a cell sits either side.
  const g = 2 * Math.floor((q - 1) / 4) + 1;
  const gates = [
    { x: mid, y: g },
    { x: mid, y: size - 1 - g },
    { x: g, y: mid },
    { x: size - 1 - g, y: mid },
  ];
  for (const p of gates) set(p.x, p.y, TILE.GATE);

  const exit = { x: mid, y: mid };
  set(exit.x, exit.y, TILE.EXIT);
  const centerGates = [
    { x: mid, y: mid - 1 },
    { x: mid, y: mid + 1 },
    { x: mid - 1, y: mid },
    { x: mid + 1, y: mid },
  ];
  for (const p of centerGates) set(p.x, p.y, TILE.CENTER_GATE);

  const spawns = [0, 1, 2, 3].map((z) => mirror(1, 1, z, size));

  // Item spots: cells in the generated quadrant, away from the spawn and the exit corner.
  const cells = [];
  for (let y = 1; y < q - 1; y += 2) {
    for (let x = 1; x < q - 1; x += 2) {
      if (x + y <= 4) continue;
      if (x === q - 2 && y === q - 2) continue;
      cells.push({ x, y });
    }
  }
  const itemSpots = rng.shuffle(cells);
  // Respawns go next to the dividers, the same walk from every spawn.
  const respawnSpots = cells.filter((c) => c.x === q - 2 || c.y === q - 2);

  return { seed, q, size, tiles, gates, centerGates, exit, spawns, itemSpots, respawnSpots };
}

export function tileAt(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.size || y >= maze.size) return TILE.WALL;
  return maze.tiles[y * maze.size + x];
}

export function isPassable(tile, phase) {
  switch (tile) {
    case TILE.FLOOR:
      return true;
    case TILE.GATE:
      return phase === PHASE.HUNT || phase === PHASE.ESCAPE;
    case TILE.CENTER_GATE:
    case TILE.EXIT:
      return phase === PHASE.ESCAPE;
    default:
      return false;
  }
}

// -1 on a divider line, which belongs to nobody.
export function zoneOf(maze, x, y) {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const mid = maze.q - 1;
  if (tx === mid || ty === mid) return -1;
  return (tx > mid ? 1 : 0) + (ty > mid ? 2 : 0);
}

// Compact form for the wire: one digit per tile.
export function encodeTiles(tiles) {
  return Array.from(tiles).join('');
}

export function decodeTiles(text) {
  return Uint8Array.from(text, (c) => c.charCodeAt(0) - 48);
}
