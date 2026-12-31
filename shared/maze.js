import { QUADRANT, TILE, PHASE } from './constants.js';
import { createRng } from './rng.js';

// Zones are numbered by quadrant: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right.
// One quadrant is generated as a house of 3×3 rooms and mirrored into the other three, so
// every zone has the same rooms, the same furniture and the same walk to the exit.

const ROOM = 3;
const ROOMS = 3;
const STEP = ROOM + 1;
const EXTRA_DOOR_CHANCE = 0.35;

// Room themes: the floor they get, the furniture that can be searched and the decor that
// only furnishes. The hallway is the spawn room and always comes first.
export const THEMES = {
  hall: { label: 'Прихожая', furniture: ['coatrack'], decor: ['rug'] },
  kitchen: { label: 'Кухня', furniture: ['fridge', 'cupboard'], decor: ['table'] },
  bedroom: { label: 'Спальня', furniture: ['bed', 'painting'], decor: ['rug'] },
  library: { label: 'Библиотека', furniture: ['bookcase', 'painting'], decor: ['armchair'] },
  garden: { label: 'Пасека', furniture: ['hive', 'hay'], decor: ['flowers'] },
  storage: { label: 'Кладовка', furniture: ['chest', 'coatrack'], decor: ['crates'] },
};
const ROOM_THEMES = ['kitchen', 'bedroom', 'library', 'garden', 'storage', 'kitchen', 'bedroom', 'library'];

export function mapSize(q = QUADRANT) {
  return 2 * q - 1;
}

export function mirror(x, y, zone, size) {
  return {
    x: zone & 1 ? size - 1 - x : x,
    y: zone & 2 ? size - 1 - y : y,
  };
}

function buildHouse(q, rng) {
  const grid = Array.from({ length: q }, () => new Array(q).fill(TILE.WALL));
  const rooms = [];
  for (let ry = 0; ry < ROOMS; ry++) {
    for (let rx = 0; rx < ROOMS; rx++) {
      const x0 = 1 + rx * STEP;
      const y0 = 1 + ry * STEP;
      for (let y = y0; y < y0 + ROOM; y++) for (let x = x0; x < x0 + ROOM; x++) grid[y][x] = TILE.FLOOR;
      rooms.push({ rx, ry, x0, y0, x1: x0 + ROOM - 1, y1: y0 + ROOM - 1 });
    }
  }
  const at = (rx, ry) => rooms[ry * ROOMS + rx];
  const doors = new Set();
  // A door sits somewhere along the shared wall, not always in the middle.
  const open = (a, b) => {
    const key = [a, b].map((r) => `${r.rx},${r.ry}`).join('|');
    if (doors.has(key)) return;
    doors.add(key);
    const along = rng.int(ROOM);
    if (a.ry === b.ry) grid[a.y0 + along][Math.max(a.x1, b.x1) - ROOM] = TILE.FLOOR;
    else grid[Math.max(a.y1, b.y1) - ROOM][a.x0 + along] = TILE.FLOOR;
  };
  const neighbours = (r) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dx, dy]) => [r.rx + dx, r.ry + dy])
      .filter(([x, y]) => x >= 0 && y >= 0 && x < ROOMS && y < ROOMS)
      .map(([x, y]) => at(x, y));

  // Every room reachable, then a few extra doors so a chased bear has a way round.
  const seen = new Set([rooms[0]]);
  const stack = [rooms[0]];
  while (stack.length) {
    const r = stack[stack.length - 1];
    const next = rng.shuffle(neighbours(r)).find((n) => !seen.has(n));
    if (!next) {
      stack.pop();
      continue;
    }
    open(r, next);
    seen.add(next);
    stack.push(next);
  }
  for (const r of rooms) for (const n of neighbours(r)) if (rng.next() < EXTRA_DOOR_CHANCE) open(r, n);

  const themes = ['hall', ...rng.shuffle(ROOM_THEMES)];
  rooms.forEach((r, i) => (r.theme = themes[i]));
  return { grid, rooms };
}

// Searchable pieces stand on room tiles backed by a wall, never in front of a doorway.
function placeFurniture(grid, rooms, rng) {
  const spots = [];
  const used = new Set();
  for (const r of rooms) {
    const edge = [];
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        for (const [dx, dy] of [
          [0, -1],
          [-1, 0],
          [1, 0],
          [0, 1],
        ]) {
          const wx = x + dx;
          const wy = y + dy;
          const outside = wx < r.x0 || wx > r.x1 || wy < r.y0 || wy > r.y1;
          if (outside && grid[wy]?.[wx] === TILE.WALL && !nearDoor(grid, r, x, y)) edge.push({ x, y, wall: { x: dx, y: dy } });
        }
      }
    }
    const kinds = THEMES[r.theme].furniture;
    for (const kind of kinds) {
      const free = rng.shuffle(edge).find((e) => !used.has(`${e.x},${e.y}`));
      if (!free) continue;
      used.add(`${free.x},${free.y}`);
      const searchable = r.theme !== 'hall';
      spots.push({ x: free.x, y: free.y, kind, wall: free.wall, room: `${r.rx},${r.ry}`, searchable });
    }
  }
  return spots;
}

function nearDoor(grid, r, x, y) {
  for (const [dx, dy] of [
    [0, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ]) {
    const nx = x + dx;
    const ny = y + dy;
    const outside = nx < r.x0 || nx > r.x1 || ny < r.y0 || ny > r.y1;
    if (outside && grid[ny]?.[nx] !== undefined && grid[ny][nx] !== TILE.WALL) return true;
  }
  return false;
}

export function generateMaze(seed, q = QUADRANT) {
  const rng = createRng(seed);
  const size = mapSize(q);
  const mid = q - 1;
  const { grid, rooms } = buildHouse(q, rng);
  // Gates go into the plan before the furniture, so nothing stands in front of one.
  const g = 1 + STEP + 1;
  grid[g][mid] = TILE.GATE;
  grid[mid][g] = TILE.GATE;
  grid[mid - 1][mid] = TILE.CENTER_GATE;
  grid[mid][mid - 1] = TILE.CENTER_GATE;
  const placed = placeFurniture(grid, rooms, rng);
  const furnitureSpots = placed.filter((f) => f.searchable);
  const decorSpots = placed.filter((f) => !f.searchable);
  const tiles = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const qx = x < q ? x : 2 * q - 2 - x;
      const qy = y < q ? y : 2 * q - 2 - y;
      tiles[y * size + x] = grid[qy][qx];
    }
  }
  const set = (x, y, t) => (tiles[y * size + x] = t);

  // One gate on each of the four divider segments, into the middle room on that side.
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

  // Room centres: where the vacuum appears, and respawns in rooms next to the dividers,
  // the same walk from every spawn.
  const centres = rooms.filter((r) => r.theme !== 'hall').map((r) => ({ x: r.x0 + 1, y: r.y0 + 1 }));
  const respawnSpots = rooms.filter((r) => r.rx === ROOMS - 1 || r.ry === ROOMS - 1).map((r) => ({ x: r.x0 + 1, y: r.y0 + 1 }));
  const huntSpots = rng.shuffle(centres);

  // Every doorway between two rooms gets a door; `across` says which way the wall runs.
  const doors = [];
  for (let y = 1; y < q - 1; y++) {
    for (let x = 1; x < q - 1; x++) {
      if (grid[y][x] !== TILE.FLOOR || (x % STEP !== 0 && y % STEP !== 0)) continue;
      for (let zone = 0; zone < 4; zone++) {
        const m = mirror(x, y, zone, size);
        doors.push({ x: m.x, y: m.y, across: x % STEP === 0 ? 'y' : 'x' });
      }
    }
  }

  return { seed, q, size, tiles, gates, centerGates, exit, spawns, rooms, furnitureSpots, huntSpots, respawnSpots, doors, decorSpots };
}

// Which room of which zone a point is in, for the room-name label on the client.
export function roomAt(maze, x, y) {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const mid = maze.q - 1;
  if (tx === mid || ty === mid) return null;
  const qx = tx < maze.q ? tx : 2 * maze.q - 2 - tx;
  const qy = ty < maze.q ? ty : 2 * maze.q - 2 - ty;
  return maze.rooms.find((r) => qx >= r.x0 && qx <= r.x1 && qy >= r.y0 && qy <= r.y1) ?? null;
}

export function nearestDoor(maze, at, reach) {
  let nearest = null;
  let best = reach;
  for (const door of maze.doors) {
    const distance = Math.hypot(door.x + 0.5 - at.x, door.y + 0.5 - at.y);
    if (distance <= reach && (nearest === null || distance < best)) {
      nearest = door;
      best = distance;
    }
  }
  return nearest;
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
