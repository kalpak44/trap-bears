// Every tuning number lives here so balance changes never touch game logic.

export const TICK_HZ = 20;
export const TICK_MS = 1000 / TICK_HZ;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

// Quadrant edge in tiles; odd so cells sit on odd coordinates. The full map is 2Q-1.
export const QUADRANT = 13;

export const TILE = {
  FLOOR: 0,
  WALL: 1,
  // Between two zones; open from the hunt phase on.
  GATE: 2,
  // Around the exit; open only in the escape phase.
  CENTER_GATE: 3,
  EXIT: 4,
};

export const PHASE = {
  LOBBY: 'lobby',
  COUNTDOWN: 'countdown',
  GATHER: 'gather',
  HUNT: 'hunt',
  ESCAPE: 'escape',
  OVER: 'over',
};

export const PHASE_MS = {
  countdown: 3500,
  gather: 75_000,
  hunt: 150_000,
  escape: 90_000,
};

// Long enough to clear one tile at running speed, too short to clear a row of patches.
export const JUMP = { ms: 600, cooldownMs: 1_500, height: 0.6 };

export const PLAYER = {
  radius: 0.28,
  speed: 3.4,
  maxHp: 100,
  inventory: 5,
};

export const TRAP = {
  // Owners never trigger their own traps; others trigger within this distance of the centre.
  triggerRadius: 0.42,
  pit: { damage: 10, holdMs: 12_000, ladderMs: 1_500 },
  banana: { damage: 5, slideMs: 800, slideSpeed: 2.6, stunMs: 1_500 },
  honey: { damage: 0, holdMs: 3_000 },
  net: { damage: 0, holdMs: 4_000 },
  swatter: { damage: 15, holdMs: 2_000 },
  magnet: { damage: 0, slowMs: 8_000, slowFactor: 0.55 },
  // Eliminates outright; a helmet is destroyed instead and the bear lands back at spawn.
  vacuum: { damage: 0 },
};

// The whole world freezes while a capture cutscene plays, so nobody gains from watching it.
export const CUTSCENE_MS = 2_400;
export const KO_CUTSCENE_MS = 3_000;
export const GATES_CUTSCENE_MS = 2_600;
// The escape phase opens with everyone watching the exit doors swing open.
export const DOOR_CUTSCENE_MS = 4_200;

export const FIGHT = {
  startDistance: 0.7,
  durationMs: 6_000,
  attackCooldownMs: 550,
  windupMs: 300,
  damage: 8,
  clubBonus: 6,
  critChance: 0.15,
  blockedStunMs: 400,
  maxBlockMs: 1_500,
  guardBreakMs: 1_000,
  // Both bears are pushed apart and cannot fight again for this long.
  immunityMs: 3_500,
  loserStunMs: 2_000,
};

export const PICKUP = {
  radius: 0.5,
  healAmount: 30,
  speedMs: 6_000,
  speedFactor: 1.5,
  // A fresh mirrored set of health and speed spawns this often after the gather phase.
  respawnMs: 30_000,
};

export const DISCONNECT_GRACE_MS = 20_000;
export const EMPTY_ROOM_MS = 60_000;
