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
  hunt: 210_000,
  // Once a bear has all four keys, at least this long remains to reach the exit.
  escape: 60_000,
};

// Long enough to clear one tile at running speed, too short to clear a row of patches.
export const JUMP = { ms: 600, cooldownMs: 1_500, height: 0.6 };

export const PLAYER = {
  radius: 0.28,
  speed: 3.4,
  maxHp: 100,
  inventory: 6,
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
  shocker: { damage: 12, holdMs: 2_500 },
  spring: { damage: 5, flightMs: 1_100, stunMs: 800, minHop: 2, maxHop: 4 },
  pie: { damage: 0, blindMs: 4_000 },
  potion: { damage: 0, confuseMs: 7_000 },
  bucket: { damage: 0, wetMs: 5_000 },
  tickler: { damage: 0, holdMs: 3_000 },
  stink: { damage: 0, stinkMs: 12_000 },
  bubble: { damage: 0, holdMs: 3_000 },
  honeybucket: { damage: 0, holdMs: 3_000, stickyMs: 6_000 },
  // Slides at this multiple of running speed until it hits a wall, or gives up.
  soap: { damage: 8, slideSpeed: 2.4, maxSlideMs: 3_000, stunMs: 1_600 },
  // Eliminates outright; a helmet is destroyed instead and the bear lands back at spawn.
  vacuum: { damage: 0 },
};

// The whole world freezes while a capture cutscene plays, so nobody gains from watching it.
export const CUTSCENE_MS = 2_400;
export const KO_CUTSCENE_MS = 3_000;
// Nobody is ever out: a knocked-out bear sees stars this long, then gets up with full health
// and a moment in which nobody can start a fight with it.
export const KO = { dizzyMs: 6_000, graceMs: 3_000 };
export const GATES_CUTSCENE_MS = 2_600;
// The escape phase opens with everyone watching the exit doors swing open.
export const DOOR_CUTSCENE_MS = 4_200;
// A counter defusing a trap still gets its moment, but a shorter one.
export const SAVE_CUTSCENE_MS = 1_800;

export const FURNITURE_RULES = { reach: 0.8, searchMs: 1_100 };

// A side-view duel: joystick walks, jumps and crouches; A punches, B kicks, Блок guards.
export const FIGHT = {
  startDistance: 0.7,
  durationMs: 60_000,
  arena: 4,
  startGap: 3,
  minGap: 0.6,
  walkSpeed: 2.6,
  jumpSpeed: 7,
  gravity: 22,
  stickThreshold: 0.5,
  // A bear this high is over a ground kick.
  airDodge: 0.5,
  blockPush: 1.5,
  bufferMs: 250,
  blockedStunMs: 180,
  critChance: 0.1,
  clubBonus: 3,
  moves: {
    punch: { startup: 110, active: 100, recovery: 190, range: 1.0, damage: 5, hitstun: 320, knockback: 2.5 },
    kick: { startup: 210, active: 120, recovery: 330, range: 1.3, damage: 8, hitstun: 430, knockback: 3.5 },
    airkick: { startup: 90, active: 260, recovery: 120, range: 1.2, damage: 9, hitstun: 450, knockback: 4 },
    // Combos: ↓+A, A in the air, B while running at the foe, and A A B after two landed punches.
    uppercut: { startup: 120, active: 120, recovery: 300, range: 1.0, damage: 9, hitstun: 600, knockback: 1.5, launch: 7 },
    flop: { startup: 60, active: 600, recovery: 250, range: 1.1, damage: 10, hitstun: 650, knockback: 2.5 },
    tackle: { startup: 80, active: 300, recovery: 300, range: 1.0, damage: 7, hitstun: 450, knockback: 4.5 },
    whirl: { startup: 150, active: 300, recovery: 350, range: 1.4, damage: 14, hitstun: 700, knockback: 6, launch: 4 },
  },
  comboWindowMs: 1_200,
  flurryBonus: 5,
  tackleSpeed: 6,
  flopSpeed: 10,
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
