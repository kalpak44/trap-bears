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
  inventory: 6,
};

export const TRAP = {
  pit: { holdMs: 12_000, ladderMs: 1_500 },
  banana: { slideMs: 800, slideSpeed: 2.6, stunMs: 1_500 },
  honey: { holdMs: 3_000 },
  net: { holdMs: 4_000 },
  swatter: { holdMs: 2_000 },
  magnet: { slowMs: 8_000, slowFactor: 0.55 },
  shocker: { holdMs: 2_500 },
  spring: { flightMs: 1_100, stunMs: 800, minHop: 2, maxHop: 4 },
  pie: { blindMs: 4_000 },
  potion: { confuseMs: 7_000 },
  bucket: { wetMs: 5_000 },
  tickler: { holdMs: 3_000 },
  stink: { stinkMs: 12_000 },
  bubble: { holdMs: 3_000 },
  honeybucket: { holdMs: 3_000, stickyMs: 6_000 },
  // Slides at this multiple of running speed until it hits a wall, or gives up.
  soap: { slideSpeed: 2.4, maxSlideMs: 3_000, stunMs: 1_600 },
};

export const HONEY_TRAP = { radius: 0.4, reach: 0.76, pourMs: 2_200, slowMs: 30_000 };
export const DOOR_SHOCK = { reach: 0.9, installMs: 2000, freezeMs: 60_000 };
export const BED_SPRING = { flightMs: 2600, freezeMs: 15_000, height: 3.25 };

// The whole world freezes while a capture cutscene plays, so nobody gains from watching it.
export const CUTSCENE_MS = 2_400;
export const KO_CUTSCENE_MS = 3_000;
// A knocked-out bear sees stars, then gets a grace period before its next fight.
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
  durationMs: 45_000,
  arena: 4,
  startGap: 3,
  minGap: 0.6,
  walkSpeed: 3.2,
  jumpSpeed: 7,
  gravity: 22,
  stickThreshold: 0.5,
  // A bear this high is over a ground kick.
  airDodge: 0.5,
  blockPush: 1.5,
  bufferMs: 250,
  blockedStunMs: 180,
  critChance: 0.1,
  backstepSpeed: 6.5,
  whirlSpeed: 2.8,
  orb: { speed: 5.3, height: 0.78, radius: 0.27, dodgeHeight: 0.64 },
  moves: {
    backstep: { startup: 0, active: 150, recovery: 140 },
    punch: { startup: 110, active: 100, recovery: 160, range: 1.0, hitstun: 320, knockback: 2.5 },
    kick: { startup: 170, active: 120, recovery: 255, range: 1.3, hitstun: 430, knockback: 3.5 },
    airkick: { startup: 90, active: 260, recovery: 120, range: 1.2, hitstun: 450, knockback: 4 },
    // Directional attacks and the A A B spin kick.
    uppercut: { startup: 120, active: 120, recovery: 300, range: 1.0, hitstun: 600, knockback: 1.5, launch: 7 },
    flop: { startup: 60, active: 600, recovery: 250, range: 1.1, hitstun: 650, knockback: 2.5 },
    tackle: { startup: 80, active: 265, recovery: 235, range: 1.0, hitstun: 450, knockback: 4.5 },
    whirl: { startup: 150, active: 300, recovery: 350, range: 1.4, hitstun: 700, knockback: 6, launch: 4 },
    orb: { startup: 270, active: 100, recovery: 380, hitstun: 450, knockback: 2.9 },
    ice: { startup: 220, active: 110, recovery: 440, range: 1.5, hitstun: 1350, knockback: 0 },
  },
  comboWindowMs: 1_200,
  tackleSpeed: 6,
  flopSpeed: 10,
  // Both bears are pushed apart and cannot fight again for this long.
  immunityMs: 3_500,
  freezeMs: 30_000,
  pointsToWin: 5,
};

export const PICKUP = {
  radius: 0.5,
  speedMs: 6_000,
  speedFactor: 1.5,
};

export const DISCONNECT_GRACE_MS = 20_000;
export const EMPTY_ROOM_MS = 60_000;
