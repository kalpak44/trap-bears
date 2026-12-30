import { tileAt, isPassable } from './maze.js';

const STEP = 0.1;

export function collides(maze, x, y, r, phase) {
  for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++) {
    for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) {
      if (isPassable(tileAt(maze, tx, ty), phase)) continue;
      const cx = Math.max(tx, Math.min(x, tx + 1));
      const cy = Math.max(ty, Math.min(y, ty + 1));
      if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) return true;
    }
  }
  return false;
}

// Moves in small steps, each axis on its own, so a bear slides along a wall
// instead of stopping dead when it runs into it at an angle.
export function move(maze, pos, dx, dy, r, phase) {
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return { x: pos.x, y: pos.y, blocked: false };
  const steps = Math.ceil(dist / STEP);
  let { x, y } = pos;
  let blocked = false;
  for (let i = 0; i < steps; i++) {
    const nx = x + dx / steps;
    if (collides(maze, nx, y, r, phase)) blocked = true;
    else x = nx;
    const ny = y + dy / steps;
    if (collides(maze, x, ny, r, phase)) blocked = true;
    else y = ny;
  }
  return { x, y, blocked };
}

// Joystick input is clamped to the unit circle so diagonals are not faster.
export function clampInput(mx, my) {
  const x = Number.isFinite(mx) ? mx : 0;
  const y = Number.isFinite(my) ? my : 0;
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}
