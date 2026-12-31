import * as THREE from 'three';
import { TILE, PHASE, JUMP, HONEY_TRAP, BED_SPRING } from '../../shared/constants.js';
import { tileAt, roomAt, mirror, isPassable } from '../../shared/maze.js';
import { ZONE_COLORS } from '../../shared/looks.js';
import { buildBear, animateBear, mat } from './bear.js';
import {
  buildItem,
  buildFurniture,
  buildDecor,
  stars,
  bees,
  dustCloud,
  netCage,
  swatter,
  vacuum,
  skeleton,
  mole,
  flies,
  honeyPuddle,
} from './props.js';
import { FURNITURE } from '../../shared/items.js';
import { FURNITURE_RULES } from '../../shared/constants.js';

const BEAR_SCALE = 0.42;
// Hedges stay about bear height and the camera rides above them, so a hedge behind the
// bear can never hide it; steeper than a shoulder camera for exactly that reason.
const WALL_H = 1.25;
const CAM_DIST = 1.7;
const CAM_HEIGHT = 3.1;
const CAM_LOOK_Y = 0.45;
const honeyPrintShape = new THREE.CircleGeometry(1, 10);
honeyPrintShape.rotateX(-Math.PI / 2);
const UP = new THREE.Vector3(0, 1, 0);
const REWARD_MODELS = { glassesFound: 'goggles', honeyFound: 'honeyBonus', batteryFound: 'doorBattery', springFound: 'bedSpring' };
const CLOUD_PUFF = new THREE.SphereGeometry(0.24, 9, 6);
const CLOSE = new THREE.Vector3(0, 3.6, 2.7);
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fd3ff');
    // Fog fades the far corridors, so the maze still has to be explored to be known.
    this.scene.fog = new THREE.Fog('#bfe6ff', 6, 16);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
    this.camTarget = new THREE.Vector3();
    this.camYaw = 0;
    this.scene.add(new THREE.HemisphereLight('#e8f4ff', '#5a7a3a', 1.5));
    const sun = new THREE.DirectionalLight('#fff1d6', 1.1);
    sun.position.set(6, 12, 4);
    this.scene.add(sun);
    this.torch = new THREE.PointLight('#ffd08a', 2, 4, 1.4);
    this.scene.add(this.torch);
    this.players = new Map();
    this.furniture = new Map();
    this.pipCam = new THREE.PerspectiveCamera(60, 1.6, 0.05, 60);
    this.pipTarget = null;
    this.items = new Map();
    this.honeyPuddles = new Map();
    this.tags = document.getElementById('tags');
    this.cutscene = null;
    this.fx = [];
  }

  // --- Maze --------------------------------------------------------------------------

  build(maze, roster, me) {
    this.clear();
    this.maze = maze;
    this.me = me;
    this.roster = new Map(roster.map((r) => [r.id, r]));
    const root = new THREE.Group();
    this.root = root;
    this.scene.add(root);

    root.add(this.floor(maze));

    const walls = [];
    for (let y = 0; y < maze.size; y++) for (let x = 0; x < maze.size; x++) if (tileAt(maze, x, y) === TILE.WALL) walls.push([x, y]);
    const sides = new THREE.MeshLambertMaterial({ map: plasterTexture() });
    const top = new THREE.MeshLambertMaterial({ color: '#8a5a2b' });
    const wallMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, WALL_H, 1), [sides, sides, top, sides, sides, sides], walls.length);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    walls.forEach(([x, y], i) => {
      m.makeTranslation(x + 0.5, WALL_H / 2, y + 0.5);
      wallMesh.setMatrixAt(i, m);
      const mid = maze.q - 1;
      const zone = x === mid || y === mid ? -1 : (x > mid ? 1 : 0) + (y > mid ? 2 : 0);
      c.set(zone < 0 ? '#ffffff' : ZONE_COLORS[zone]).lerp(new THREE.Color('#ffffff'), 0.7);
      wallMesh.setColorAt(i, c);
    });
    root.add(wallMesh);
    this.wallMesh = wallMesh;

    this.furnishRooms(maze);
    this.placeDecorFurniture(maze);
    this.buildDoors(maze);
    this.gates = maze.gates.map((p) => this.fence(p, '#a8743a', '#6b4423'));
    this.centerGates = maze.centerGates.map((p) => this.fence(p, '#ff4d5e', '#ffffff'));
    this.exit = this.exitHatch(maze.exit);

    for (const r of roster) this.addPlayer(r);
    // Start looking down the open corridor that leaves your corner.
    const mine = roster.find((r) => r.id === me);
    const spawn = maze.spawns[mine?.slot ?? 0];
    const towards = [
      [Math.sign(maze.size / 2 - spawn.x), 0],
      [0, Math.sign(maze.size / 2 - spawn.y)],
    ];
    const open = towards.find(([dx, dy]) => tileAt(maze, spawn.x + dx, spawn.y + dy) !== TILE.WALL) ?? towards[0];
    this.camYaw = Math.atan2(open[1], open[0]);
  }

  // Joystick is screen-relative: up runs away from the camera, right runs to its right.
  inputToWorld(jx, jy) {
    const fx = Math.cos(this.camYaw);
    const fy = Math.sin(this.camYaw);
    return { x: fx * -jy + -fy * jx, y: fy * -jy + fx * jx };
  }

  // The camera drifts round behind a running bear, but not when it runs back towards it.
  steer(dir, dt) {
    let diff = dir - this.camYaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) < 2.2) this.camYaw += diff * Math.min(1, dt * 1.6);
  }

  rotate(delta) {
    this.camYaw += delta;
  }

  floor(maze) {
    const px = 32;
    const c = document.createElement('canvas');
    c.width = c.height = maze.size * px;
    const g = c.getContext('2d');
    const mid = maze.q - 1;
    for (let y = 0; y < maze.size; y++) {
      for (let x = 0; x < maze.size; x++) {
        const room = x === mid || y === mid ? null : roomAt(maze, x + 0.5, y + 0.5);
        const look = FLOORS[room?.theme] ?? FLOORS.door;
        const base = new THREE.Color(look[0]);
        if (look[1] && (x + y) % 2) base.set(look[1]);
        g.fillStyle = `#${base.getHexString()}`;
        g.fillRect(x * px, y * px, px, px);
        g.strokeStyle = 'rgba(0,0,0,0.22)';
        g.lineWidth = 2;
        g.strokeRect(x * px + 1, y * px + 1, px - 2, px - 2);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(maze.size, maze.size), new THREE.MeshLambertMaterial({ map: tex }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(maze.size / 2, 0, maze.size / 2);
    return plane;
  }

  // Doorway posts where a room wall is open, and each room's decor, mirrored per zone.
  furnishRooms(maze) {
    const post = new THREE.BoxGeometry(0.12, WALL_H + 0.1, 0.12);
    const wood = new THREE.MeshLambertMaterial({ color: '#7a4a22' });
    const q = maze.q;
    for (let y = 1; y < q - 1; y++) {
      for (let x = 1; x < q - 1; x++) {
        if (tileAt(maze, x, y) !== TILE.FLOOR || (x % 4 !== 0 && y % 4 !== 0)) continue;
        const across = x % 4 === 0 ? [0, 1] : [1, 0];
        for (let zone = 0; zone < 4; zone++) {
          const m = mirror(x, y, zone, maze.size);
          for (const s of [-0.44, 0.44]) {
            const p = new THREE.Mesh(post, wood);
            p.position.set(m.x + 0.5 + across[0] * s, (WALL_H + 0.1) / 2, m.y + 0.5 + across[1] * s);
            this.root.add(p);
          }
        }
      }
    }
    for (const r of maze.rooms) {
      for (const kind of THEMES_DECOR[r.theme] ?? []) {
        for (let zone = 0; zone < 4; zone++) {
          const m = mirror(r.x0 + 1, r.y0 + 1, zone, maze.size);
          const d = buildDecor(kind);
          const corner = kind === 'armchair' || kind === 'crates';
          d.position.set(m.x + 0.5 + (corner ? 0.6 : 0), 0, m.y + 0.5 + (corner ? 0.6 : 0));
          this.root.add(d);
        }
      }
    }
  }

  // These pieces are decorative and never enter the room's searchable furniture list.
  placeDecorFurniture(maze) {
    for (const spot of maze.decorSpots) {
      for (let zone = 0; zone < 4; zone++) {
        const m = mirror(spot.x, spot.y, zone, maze.size);
        const wx = zone & 1 ? -spot.wall.x : spot.wall.x;
        const wy = zone & 2 ? -spot.wall.y : spot.wall.y;
        const g = buildFurniture(spot.kind);
        const back = 0.26;
        g.position.set(m.x + 0.5 + wx * back, 0, m.y + 0.5 + wy * back);
        g.rotation.y = Math.atan2(-wx, -wy);
        this.root.add(g);
      }
    }
  }

  // A wooden door in every doorway, closed until a bear walks through, then shut behind it.
  buildDoors(maze) {
    this.doors = new Map();
    const wood = new THREE.MeshLambertMaterial({ color: '#b5763a' });
    const panel = new THREE.MeshLambertMaterial({ color: '#c98a4a' });
    const knob = new THREE.MeshLambertMaterial({ color: '#ffcc22' });
    for (const d of maze.doors) {
      const g = new THREE.Group();
      g.position.set(d.x + 0.5, 0, d.y + 0.5);
      if (d.across === 'x') g.rotation.y = Math.PI / 2;
      const hinge = new THREE.Group();
      hinge.position.z = -0.44;
      const h = WALL_H * 0.95;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, 0.86), wood);
      leaf.position.set(0, h / 2, 0.43);
      hinge.add(leaf);
      const inset = new THREE.Mesh(new THREE.BoxGeometry(0.08, h * 0.6, 0.55), panel);
      inset.position.set(0, h * 0.55, 0.43);
      hinge.add(inset);
      for (const s of [-1, 1]) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), knob);
        k.position.set(s * 0.06, h * 0.45, 0.75);
        hinge.add(k);
      }
      g.add(hinge);
      this.root.add(g);
      this.doors.set(`${d.x},${d.y}`, { ...d, g, hinge, open: 0, wasOpen: false, rig: null });
    }
  }

  // Doors swing open for any bear in the doorway and slam shut once it has passed.
  stepDoors(dt, myId) {
    const me = this.players.get(myId);
    for (const door of this.doors.values()) {
      const cx = door.x + 0.5;
      const cy = door.y + 0.5;
      let near = false;
      for (const p of this.players.values()) {
        if (p.cur && p.s?.alive && Math.hypot(p.cur.x - cx, p.cur.y - cy) < 0.75) near = true;
      }
      const before = door.open;
      door.open = near ? Math.min(1, door.open + dt * 7) : Math.max(0, door.open - dt * 9);
      // A little bounce as it slams.
      const swing = door.open > 0 ? door.open : 0;
      door.hinge.rotation.y = -1.7 * ease(swing);
      const audible = me?.cur && Math.hypot(me.cur.x - cx, me.cur.y - cy) < 4;
      if (audible && before === 0 && door.open > 0) this.onSound?.('creak');
      if (audible && before > 0 && door.open === 0) this.onSound?.('slam');
    }
  }

  // Your own rigged doors carry their trap on top, so you remember which ones.
  syncDoorRigs(list) {
    const keep = new Set();
    for (const [x, y, type] of list ?? []) {
      const key = `${x},${y}`;
      keep.add(key);
      const door = this.doors.get(key);
      if (!door || door.rig?.type === type) continue;
      if (door.rig) door.g.remove(door.rig.mesh);
      const mesh = buildItem(type).userData.model;
      mesh.position.set(0, WALL_H + 0.15, 0);
      mesh.scale.setScalar(0.8);
      door.g.add(mesh);
      door.rig = { type, mesh };
    }
    for (const [key, door] of this.doors) {
      if (door.rig && !keep.has(key)) {
        door.g.remove(door.rig.mesh);
        door.rig = null;
      }
    }
  }

  fence(p, a, b) {
    const g = new THREE.Group();
    g.position.set(p.x + 0.5, 0, p.y + 0.5);
    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, WALL_H, 0.14), new THREE.MeshLambertMaterial({ color: i ? a : b }));
      bar.position.set(i * 0.3, WALL_H / 2, i * 0.3);
      g.add(bar);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.9), new THREE.MeshLambertMaterial({ color: a }));
    cross.position.y = WALL_H * 0.7;
    g.add(cross);
    this.root.add(g);
    return { group: g, open: 0 };
  }

  exitHatch(p) {
    const g = new THREE.Group();
    g.position.set(p.x + 0.5, 0, p.y + 0.5);
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.14, 1),
      new THREE.MeshLambertMaterial({ color: '#ffcc22', emissive: '#553300' }),
    );
    frame.position.y = 0.07;
    g.add(frame);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.02, 0.84), new THREE.MeshBasicMaterial({ color: '#fff6b0' }));
    glow.position.y = 0.13;
    g.add(glow);
    const leaves = [-1, 1].map((s) => {
      const hinge = new THREE.Group();
      hinge.position.set(s * 0.42, 0.16, 0);
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.84), new THREE.MeshLambertMaterial({ color: '#8a4b20' }));
      door.position.x = -s * 0.21;
      hinge.add(door);
      const star = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), new THREE.MeshLambertMaterial({ color: '#ffd23f' }));
      star.position.set(-s * 0.34, 0.03, 0);
      hinge.add(star);
      g.add(hinge);
      return { hinge, s };
    });
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.45, 6, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 3;
    g.add(beam);
    const light = new THREE.PointLight('#ffe680', 0, 7, 1.2);
    light.position.y = 1;
    g.add(light);
    this.root.add(g);
    return { group: g, leaves, beam, light, open: 0 };
  }

  setDoors(phase, dt) {
    const gatesOpen = phase === PHASE.HUNT || phase === PHASE.ESCAPE || phase === PHASE.OVER;
    const doorOpen = phase === PHASE.ESCAPE || phase === PHASE.OVER;
    const scene = this.cutscene?.scene;
    // During their own cutscene the camera watches them move, so they open on its clock.
    if (scene !== 'gates') for (const g of this.gates) g.open = approach(g.open, gatesOpen ? 1 : 0, dt);
    if (scene !== 'door') {
      for (const g of this.centerGates) g.open = approach(g.open, doorOpen ? 1 : 0, dt);
      this.exit.open = approach(this.exit.open, doorOpen ? 1 : 0, dt);
    }
    for (const g of [...this.gates, ...this.centerGates]) g.group.position.y = -WALL_H * 1.05 * ease(g.open);
    const e = this.exit;
    for (const { hinge, s } of e.leaves) hinge.rotation.z = s * -1.9 * ease(e.open);
    e.beam.material.opacity = 0.45 * ease(e.open);
    e.beam.scale.y = Math.max(0.01, ease(e.open));
    e.light.intensity = 8 * ease(e.open);
  }

  // --- Entities ----------------------------------------------------------------------

  addPlayer(r) {
    const bear = buildBear(r.look);
    bear.scale.setScalar(BEAR_SCALE);
    const g = new THREE.Group();
    g.add(bear);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.26, 0.34, 20),
      new THREE.MeshBasicMaterial({ color: ZONE_COLORS[r.slot] ?? '#fff', transparent: true, opacity: 0.8 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    g.add(ring);
    const s = stars();
    s.visible = false;
    s.position.y = 0.95;
    g.add(s);
    const b = bees();
    b.visible = false;
    b.position.y = 0.5;
    g.add(b);
    const net = netCage(0.42);
    net.visible = false;
    net.position.y = 0.35;
    g.add(net);
    const dust = dustCloud();
    dust.visible = false;
    g.add(dust);
    // Effects of the newer traps: a soap bubble, a cream face, spinning question marks and a
    // tickling feather.
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.5, 16, 12),
      new THREE.MeshLambertMaterial({ color: '#bfe6ff', transparent: true, opacity: 0.35, emissive: '#335577' }),
    );
    shell.position.y = 0.4;
    shell.visible = false;
    g.add(shell);
    const cream = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.7, 0.2), new THREE.MeshLambertMaterial({ color: '#fff6e8' }));
    cream.position.set(0, 0, 0.48);
    cream.visible = false;
    bear.userData.head.add(cream);
    const confused = stars();
    confused.children.forEach((m) => (m.material = new THREE.MeshLambertMaterial({ color: '#b07bff', emissive: '#4a1a99' })));
    confused.position.y = 1.0;
    confused.visible = false;
    g.add(confused);
    const feather = buildItem('tickler').userData.model;
    feather.visible = false;
    g.add(feather);
    const buzz = flies();
    buzz.position.y = 0.7;
    buzz.visible = false;
    g.add(buzz);
    this.root.add(g);

    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.textContent = r.name;
    tag.style.background = ZONE_COLORS[r.slot] ?? '#555';
    this.tags.appendChild(tag);

    this.players.set(r.id, {
      r,
      g,
      bear,
      ring,
      shell,
      cream,
      confused,
      feather,
      buzz,
      nextFx: 0,
      stars: s,
      bees: b,
      net,
      dust,
      tag,
      bubble: null,
      cur: null,
      target: null,
      dir: 0,
      speed: 0,
      s: null,
      gone: false,
    });
  }

  // Furniture is built once per round; each snapshot only opens it or marks your rigs.
  syncFurniture(list, zoneColor) {
    for (const [id, kind, x, y, open, rigMine, wx, wy] of list) {
      let f = this.furniture.get(id);
      if (!f) {
        const g = buildFurniture(kind);
        // Backed against its wall and facing into the room; a painting hangs on the wall itself.
        const back = kind === 'painting' ? 0.44 : 0.26;
        g.position.set(x + wx * back, 0, y + wy * back);
        g.rotation.y = Math.atan2(-wx, -wy);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.34, 0.42, 20),
          new THREE.MeshBasicMaterial({ color: zoneColor, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        g.add(ring);
        this.root.add(g);
        f = { g, ring, x, y, kind, open: false, shake: 0, searchUntil: 0, nextBit: 0 };
        this.furniture.set(id, f);
      }
      f.ring.visible = rigMine;
      f.open = open;
    }
  }

  shakeFurniture(id) {
    const f = this.furniture.get(id);
    if (!f) return;
    f.shake = 1;
    f.searchUntil = performance.now() + FURNITURE_RULES.searchMs;
  }

  searchPose(at) {
    const id = this.nearestFurniture(at, FURNITURE_RULES.reach + 0.2);
    const kind = id && this.furniture.get(id).kind;
    return kind === 'bed' ? 'crouch' : kind === 'painting' ? 'peek' : 'dig';
  }

  nearestFurniture(at, reach, kind) {
    let best = null;
    let bestD = reach;
    for (const [id, f] of this.furniture) {
      if (kind && f.kind !== kind) continue;
      const d = Math.hypot(f.x - at.x, f.y - at.y);
      if (d <= reach && (best === null || d < bestD)) ((best = id), (bestD = d));
    }
    return best;
  }

  syncHoneyPuddles(list) {
    const active = new Set();
    for (const [id, x, z] of list) {
      active.add(id);
      if (this.honeyPuddles.has(id)) continue;
      const puddle = honeyPuddle(HONEY_TRAP.radius);
      puddle.position.set(x, 0, z);
      this.honeyPuddles.set(id, puddle);
      this.root.add(puddle);
    }
    for (const [id, puddle] of this.honeyPuddles) {
      if (active.has(id)) continue;
      this.root.remove(puddle);
      this.honeyPuddles.delete(id);
    }
  }

  applyState(state, myId) {
    for (const s of state.players) {
      const p = this.players.get(s.id);
      if (!p) continue;
      p.s = s;
      // Kept on the local clock so the arc is smooth between 20 Hz snapshots.
      if (s.air > 0 && !(p.airEnd > performance.now())) p.airEnd = performance.now() + s.air;
      p.target = { x: s.x, y: s.y };
      if (!p.cur) p.cur = { x: s.x, y: s.y };
      if (s.id !== myId || s.state !== 'free') p.dir = s.dir;
      const label = s.keys ? `${p.r.name} 🔑${s.keys}` : p.r.name;
      const frozen = s.state === 'frozen';
      const text = frozen ? `⭐ ${Math.ceil(s.left / 1000)} с` : label;
      if (p.tag.textContent !== text) p.tag.textContent = text;
      p.tag.classList.toggle('frozen-bear', frozen);
    }
    const seen = new Set();
    for (const [id, type, x, y] of state.items) {
      seen.add(id);
      if (this.items.has(id)) continue;
      const g = buildItem(type);
      g.position.set(x, 0, y);
      this.root.add(g);
      this.items.set(id, g);
    }
    for (const [id, g] of this.items) if (!seen.has(id)) (this.root.remove(g), this.items.delete(id));

    this.syncHoneyPuddles(state.honeyPuddles ?? []);
    this.syncDoorRigs(state.doorRigs);
    if (state.furniture) this.syncFurniture(state.furniture, ZONE_COLORS[this.roster.get(myId)?.slot] ?? '#fff');
    // Fights are a dust cloud for everyone who is not in them.
    for (const p of this.players.values()) p.inFight = null;
    for (const f of state.fights) {
      const a = this.players.get(f.a);
      const b = this.players.get(f.b);
      if (a && b) a.inFight = b.inFight = f;
    }
  }

  predictMe(id, pos) {
    const p = this.players.get(id);
    if (p) p.predicted = pos;
  }

  say(id, text) {
    const p = this.players.get(id);
    if (!p) return;
    p.bubble?.remove();
    const el = document.createElement('div');
    el.className = 'bubble';
    el.textContent = text;
    this.tags.appendChild(el);
    p.bubble = el;
    p.bubbleUntil = performance.now() + 2200;
  }

  // --- Placement fun ----------------------------------------------------------------

  // The bear acts out the placement and the item flies to its tile in a burst of bits.
  placed(id, item, x, y) {
    const p = this.players.get(id);
    const mode = PLACE_MODE[item] ?? 'toss';
    if (p) p.action = { mode, until: performance.now() + 800 };
    const from = p?.cur ?? { x, y };
    const flyer = buildItem(item === 'shovel' ? 'shovel' : item).userData.model;
    flyer.position.set(from.x, 0.6, from.y);
    this.root.add(flyer);
    this.fx.push({
      kind: 'fly',
      mesh: flyer,
      from: { ...from },
      to: { x, y },
      t: 0,
      dur: 0.5,
      spin: item === 'banana' ? 18 : 6,
      then: () => this.burst(x, y, BURST[item] ?? 'puff'),
    });
  }

  burst(x, y, kind, share = 1) {
    const look = BURST_LOOK[kind] ?? BURST_LOOK.puff;
    for (let i = 0; i < Math.ceil(look.count * share); i++) {
      const m = new THREE.Mesh(look.geo, new THREE.MeshLambertMaterial({ color: look.colors[i % look.colors.length], transparent: true }));
      m.position.set(x, 0.15, y);
      const a = Math.random() * Math.PI * 2;
      const sp = look.speed * (0.5 + Math.random() * 0.8);
      this.root.add(m);
      this.fx.push({
        kind: 'bit',
        mesh: m,
        v: new THREE.Vector3(Math.cos(a) * sp, look.up * (0.6 + Math.random() * 0.8), Math.sin(a) * sp),
        life: look.life,
        age: 0,
        gravity: look.gravity,
      });
    }
  }

  honeyFootprint(p, from) {
    const dx = p.cur.x - from.x;
    const dz = p.cur.y - from.y;
    if (Math.hypot(dx, dz) < 0.002) return;
    if (p.honeyPrint && Math.hypot(p.cur.x - p.honeyPrint.x, p.cur.y - p.honeyPrint.y) < 0.23) return;
    p.honeyPrint = { ...p.cur };
    p.honeyFoot = -(p.honeyFoot ?? 1);
    const angle = Math.atan2(dx, dz);
    const footprint = new THREE.Mesh(honeyPrintShape, new THREE.MeshBasicMaterial({ color: '#e69520', transparent: true, opacity: 0.9 }));
    footprint.position.set(p.cur.x + Math.cos(angle) * p.honeyFoot * 0.09, 0.021, p.cur.y - Math.sin(angle) * p.honeyFoot * 0.09);
    footprint.rotation.y = angle;
    footprint.scale.set(0.073, 1, 0.117);
    this.root.add(footprint);
    this.fx.push({ kind: 'honeyPrint', mesh: footprint, age: 0, life: 4.5 });
  }

  stepFx(dt) {
    this.fx = this.fx.filter((f) => {
      if (f.kind === 'fly') {
        f.t += dt / f.dur;
        const k = Math.min(1, f.t);
        f.mesh.position.set(
          f.from.x + (f.to.x - f.from.x) * k,
          0.6 + Math.sin(Math.PI * k) * 0.9 - k * 0.5,
          f.from.y + (f.to.y - f.from.y) * k,
        );
        f.mesh.rotation.y += dt * f.spin;
        f.mesh.rotation.x += dt * f.spin * 0.5;
        if (k < 1) return true;
        this.root.remove(f.mesh);
        f.then();
        return false;
      }
      f.age += dt;
      if (f.kind === 'honeyPrint') {
        f.mesh.material.opacity = Math.min(0.9, Math.max(0, (f.life - f.age) / 1.4));
        if (f.age < f.life) return true;
        this.root.remove(f.mesh);
        f.mesh.material.dispose();
        return false;
      }
      f.v.y -= f.gravity * dt;
      f.mesh.position.addScaledVector(f.v, dt);
      if (f.mesh.position.y < 0.03) {
        f.mesh.position.y = 0.03;
        f.v.multiplyScalar(0.4);
      }
      f.mesh.rotation.x += dt * 6;
      f.mesh.material.opacity = Math.max(0, 1 - f.age / f.life);
      if (f.age < f.life) return true;
      this.root.remove(f.mesh);
      return false;
    });
  }

  // --- Cutscenes ---------------------------------------------------------------------

  startCutscene(c) {
    this.endCutsceneProps();
    const victim = c.victim ? this.players.get(c.victim) : null;
    const at =
      c.at ?? (victim?.cur ? { ...victim.cur } : c.scene === 'door' ? { x: this.maze.exit.x + 0.5, y: this.maze.exit.y + 0.5 } : null);
    const props = new THREE.Group();
    if (at) props.position.set(at.x, 0, at.y);
    this.root.add(props);
    if (c.scene === 'swatter') {
      const s = swatter(3.2);
      s.position.set(0, 0.05, -1.4);
      const pivot = new THREE.Group();
      pivot.position.set(0, 0, 1.2);
      pivot.add(s);
      s.position.set(0, 0, -1.2);
      props.add(pivot);
      props.userData.swing = pivot;
    } else if (c.scene === 'vacuum' || (c.scene === 'saved' && c.trap === 'vacuum')) {
      const v = vacuum(2.2);
      v.position.set(-1.1, 0, 0.2);
      v.rotation.y = Math.PI / 2;
      props.add(v);
      props.userData.vacuum = v;
    } else if (c.scene === 'pit') {
      const m = mole();
      m.position.set(0.55, -0.3, 0.25);
      props.add(m);
      props.userData.mole = m;
    } else if (c.scene === 'banana') {
      const peel = buildItem('banana').userData.model;
      props.add(peel);
      props.userData.peel = peel;
    } else if (c.scene === 'magnet') {
      const m = buildItem('magnet').userData.model;
      m.scale.setScalar(2.4);
      m.position.set(1.1, 0.4, 0);
      props.add(m);
      props.userData.magnet = m;
    } else if (c.scene === 'honeybucket') {
      const bucket = buildItem('bucket').userData.model;
      bucket.scale.setScalar(2.4);
      bucket.position.y = 1.5;
      bucket.children.forEach((m) => m.material && (m.material = m.material.clone()));
      bucket.children[1].material.color.set('#f2a516');
      props.add(bucket);
      const stream = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.14, 1.2, 8),
        new THREE.MeshLambertMaterial({ color: '#f2a516', transparent: true, opacity: 0.9 }),
      );
      stream.position.y = 0.9;
      stream.visible = false;
      props.add(stream);
      props.userData.bucket = bucket;
      props.userData.stream = stream;
    } else if (c.scene === 'pie') {
      const pie = buildItem('pie').userData.model;
      pie.scale.setScalar(2.2);
      props.add(pie);
      props.userData.pie = pie;
    } else if (c.scene === 'bucket') {
      const bucket = buildItem('bucket').userData.model;
      bucket.scale.setScalar(2.5);
      bucket.position.y = 1.4;
      props.add(bucket);
      props.userData.bucket = bucket;
    } else if (c.scene === 'shocker' || c.scene === 'batteryShock') {
      // Lightning bolts crackle round the bear while it flashes and its fur stands on end.
      const bolts = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const bolt = new THREE.Group();
        for (let j = 0; j < 4; j++) {
          const seg = new THREE.Mesh(
            new THREE.BoxGeometry(0.04, 0.22, 0.04),
            new THREE.MeshBasicMaterial({ color: j % 2 ? '#fff6a0' : '#7fe6ff' }),
          );
          seg.position.y = j * 0.18;
          seg.rotation.z = j % 2 ? 0.6 : -0.6;
          bolt.add(seg);
        }
        bolt.position.set(Math.cos(i * 1.26) * 0.35, 0.1, Math.sin(i * 1.26) * 0.35);
        bolts.add(bolt);
      }
      props.add(bolts);
      props.userData.bolts = bolts;
      const bones = skeleton();
      bones.scale.setScalar(BEAR_SCALE);
      bones.visible = false;
      props.add(bones);
      props.userData.bones = bones;
    } else if (c.scene === 'net') {
      const n = netCage(0.5);
      props.add(n);
      props.userData.net = n;
    } else if (c.scene === 'honeyPour' || c.scene === 'honeyStepped') {
      const puddle = honeyPuddle(HONEY_TRAP.radius);
      puddle.position.set(c.pool.x - at.x, 0, c.pool.y - at.y);
      props.add(puddle);
      props.userData.puddle = puddle;
      if (c.scene === 'honeyPour') {
        const bucket = buildItem('honeyBonus').userData.model;
        bucket.scale.setScalar(1.7);
        props.add(bucket);
        const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.047, 1, 9), mat('#eba020', { emissive: '#593408' }));
        stream.visible = false;
        props.add(stream);
        props.userData.bucket = bucket;
        props.userData.stream = stream;
        puddle.scale.set(0.001, 1, 0.001);
      }
    } else if (c.scene === 'batteryPlace') {
      const battery = buildItem('doorBattery').userData.model;
      battery.scale.setScalar(1.7);
      props.add(battery);
      props.userData.battery = battery;
    } else if (c.scene === 'bedSpringFlight') {
      const spring = buildItem('bedSpring').userData.model;
      spring.position.set(c.bed.x - at.x, 0.42, c.bed.y - at.y);
      props.add(spring);
      props.userData.spring = spring;
      const clouds = new THREE.Group();
      for (const [x, y, z] of [
        [-1.0, 2.95, 0.45],
        [-0.62, 3.03, 0.45],
        [0.85, 2.62, -0.5],
        [1.18, 2.74, -0.5],
      ]) {
        const puff = new THREE.Mesh(CLOUD_PUFF, mat('#eafdff'));
        puff.position.set(x, y, z);
        puff.scale.set(1.05, 0.62, 0.8);
        clouds.add(puff);
      }
      clouds.visible = false;
      props.add(clouds);
      props.userData.clouds = clouds;
    } else if (REWARD_MODELS[c.scene]) {
      const item = buildItem(REWARD_MODELS[c.scene]).userData.model;
      item.scale.setScalar(1.7);
      props.add(item);
      props.userData.reward = item;
    } else if (c.scene === 'glassesEmpty') {
      const map = new THREE.Group();
      map.add(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.36, 0.018), mat('#f4e1b0')));
      for (let i = -1; i <= 1; i++) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.012, 0.01), mat('#c4ac75'));
        line.position.set(0, i * 0.1, 0.013);
        map.add(line);
      }
      map.position.set(0.35, 0.6, 0.26);
      map.rotation.x = -0.65;
      props.add(map);
      props.userData.map = map;
    } else if (c.scene === 'door') {
      const confetti = new THREE.Group();
      const colors = ['#ff4d5e', '#ffd23f', '#3b8cff', '#4fd06b', '#ff8fd8'];
      for (let i = 0; i < 60; i++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(0.07, 0.02, 0.05),
          new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }),
        );
        m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 3, (Math.random() - 0.5) * 3);
        confetti.add(m);
      }
      confetti.visible = false;
      props.add(confetti);
      props.userData.confetti = confetti;
    }
    if (c.scene === 'pie' && victim) {
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.3), new THREE.MeshLambertMaterial({ color: '#ff6f9a' }));
      tongue.position.set(0, -0.25, 0.62);
      tongue.visible = false;
      victim.bear.userData.head.add(tongue);
      props.userData.tongue = tongue;
    }
    this.cutscene = { ...c, at, victim, props, start: performance.now(), end: performance.now() + c.ms, popped: new Set() };
    if (c.scene === 'vacuum' && victim) victim.gone = true;
  }

  endCutsceneProps() {
    const c = this.cutscene;
    if (!c) return;
    this.root.remove(c.props);
    c.props.userData.tongue?.removeFromParent();
    if (c.victim) {
      c.victim.override = null;
      c.victim.gone = false;
      if (c.scene === 'shocker' || c.scene === 'potion' || c.scene === 'honeybucket') {
        c.victim.bear.traverse((m) => m.isMesh && m.material?.emissive && m.material.emissive.set('#000000'));
      }
    }
  }

  stepCutscene(now, dt) {
    const c = this.cutscene;
    if (!c) return null;
    const t = (now - c.start) / c.ms;
    if (t >= 1) {
      this.endCutsceneProps();
      this.cutscene = null;
      return null;
    }
    const v = c.victim;
    const time = now / 1000;
    const o = { y: 0, mode: 'panic', spin: 0, scaleY: 1, scale: 1, hide: false };
    switch (c.scene) {
      case 'pit': {
        o.y = -0.55 * ease(t / 0.3);
        const m = c.props.userData.mole;
        m.position.y = t < 0.45 ? -0.3 : Math.min(0.08, -0.3 + (t - 0.45) * 3) + Math.abs(Math.sin(time * 14)) * 0.04;
        m.rotation.z = Math.sin(time * 14) * 0.15;
        break;
      }
      case 'banana': {
        // A backflip off the peel, then flat on the back with the legs in the air.
        const k = Math.min(1, t / 0.35);
        o.flip = k < 1 ? -k * Math.PI * 2 : -Math.PI / 2;
        o.y = k < 1 ? Math.sin(Math.PI * k) * 0.9 : 0.1;
        o.mode = 'panic';
        const peel = c.props.userData.peel;
        peel.position.set(0.3, 0.2 + Math.sin(Math.PI * Math.min(1, t / 0.7)) * 1.8, 0);
        peel.rotation.set(time * 9, time * 7, 0);
        break;
      }
      case 'honey':
        o.mode = t > 0.3 ? 'scratch' : 'wiggle';
        if (v) v.bees.visible = true;
        if (Math.floor(time * 6) % 2 === 0) this.burst(c.at.x, c.at.y, 'honeydrip', 0.4);
        break;
      case 'magnet': {
        // Dragged towards the magnet on its heels, sparks flying.
        o.mode = 'walk';
        o.dx = Math.min(1, t * 1.4) * 0.7;
        o.roll = -0.35;
        if (Math.floor(time * 12) % 3 === 0) this.burst(c.at.x + 1.1, c.at.y, 'sparks', 0.3);
        c.props.userData.magnet.rotation.z = Math.sin(time * 30) * 0.08;
        break;
      }
      case 'net': {
        const n = c.props.userData.net;
        n.position.y = Math.max(0.35, 3 - t * 9);
        o.y = t > 0.35 ? 0.9 : 0;
        // Caught, then hung upside down and swinging like a pendulum.
        if (t > 0.35) {
          o.flip = Math.PI;
          o.roll = Math.sin(time * 5) * 0.5;
          n.position.y = 0.9;
          n.rotation.z = o.roll;
        }
        o.mode = 'panic';
        break;
      }
      case 'honeybucket': {
        // The bucket tips, honey pours, the bear turns golden and shakes it off in disgust.
        const k = Math.min(1, t / 0.25);
        c.props.userData.bucket.rotation.z = k * 2.6;
        c.props.userData.stream.visible = t > 0.2 && t < 0.5;
        c.props.userData.stream.scale.x = c.props.userData.stream.scale.z = 1 + Math.sin(time * 30) * 0.15;
        if (t > 0.25 && v) v.bear.traverse((m) => m.isMesh && m.material?.emissive && m.material.emissive.set('#6a4200'));
        if (Math.floor(time * 10) % 2 === 0) this.burst(c.at.x, c.at.y, 'honeydrip', 0.6);
        o.mode = t > 0.4 ? 'eww' : 'panic';
        o.scaleY = t > 0.25 && t < 0.4 ? 0.85 : 1;
        break;
      }
      case 'soap': {
        // Flattened against the wall, then sliding slowly down it under circling stars.
        const k = Math.min(1, t / 0.15);
        o.flatZ = 1 - 0.65 * k + (t > 0.6 ? (t - 0.6) * 1.2 : 0);
        o.scaleY = 1.15;
        o.y = 0.5 * (1 - Math.min(1, Math.max(0, (t - 0.25) / 0.5)));
        o.mode = 'panic';
        if (v) v.stars.visible = true;
        break;
      }
      case 'bedSpringFlight': {
        const { spring, clouds } = c.props.userData;
        const flight = Math.min(1, Math.max(0, (t - 0.18) / 0.55));
        o.y = BED_SPRING.height * 4 * flight * (1 - flight);
        o.mode = t < 0.18 ? 'crouch' : t < 0.73 ? 'panic' : 'dizzy';
        o.spin = Math.sin(flight * Math.PI) * 1.6;
        o.flip = Math.sin(flight * Math.PI * 2) * 0.8;
        o.landed = t >= 0.73;
        if (o.landed) {
          const bounce = Math.min(1, (t - 0.73) / 0.16);
          o.y = Math.sin(bounce * Math.PI) * 0.26;
          o.scaleY = 1 - (1 - bounce) * 0.28;
          o.roll = Math.sin(time * 10) * 0.14;
        }
        spring.scale.set(1, t < 0.18 ? 0.3 : 1 + (1 - ease((t - 0.18) / 0.3)) * 1.15, 1);
        spring.visible = t < 0.45;
        clouds.visible = flight > 0.17 && flight < 0.82;
        if (flight > 0 && !c.popped.has('launch')) {
          c.popped.add('launch');
          this.onSound?.('boing');
        }
        if (o.landed && !c.popped.has('landing')) {
          c.popped.add('landing');
          this.burst(c.at.x, c.at.y, 'puff', 1.8);
          this.onSound?.('land');
          this.camShake = 0.25;
        }
        break;
      }
      case 'spring':
        // Several bounces, each one lower than the last.
        o.y = Math.abs(Math.sin(t * Math.PI * 3)) * 2.2 * (1 - t * 0.75);
        o.spin = t * 14;
        o.scaleY = o.y < 0.15 ? 0.7 : 1.15;
        break;
      case 'pie': {
        const k = Math.min(1, t / 0.3);
        const pie = c.props.userData.pie;
        pie.visible = k < 1;
        pie.position.set(-1.6 * (1 - k), 0.75, 0.3);
        pie.rotation.z = k * 6;
        if (v) v.cream.visible = k >= 1;
        o.mode = k >= 1 ? 'wiggle' : 'walk';
        if (c.props.userData.tongue) c.props.userData.tongue.visible = t > 0.55 && Math.floor(time * 6) % 2 === 0;
        break;
      }
      case 'potion': {
        o.mode = 'dizzy';
        o.spin = Math.sin(time * 8) * 0.6;
        const tint = new THREE.Color().setHSL((time * 0.8) % 1, 0.9, 0.35);
        if (v) v.bear.traverse((m) => m.isMesh && m.material?.emissive && m.material.emissive.copy(tint));
        if (Math.floor(time * 5) % 2 === 0) this.burst(c.at.x, c.at.y, 'bubbles', 0.3);
        break;
      }
      case 'bucket': {
        const b = c.props.userData.bucket;
        b.rotation.z = Math.min(1, t / 0.3) * 2.6;
        if (t > 0.3 && Math.floor(time * 10) % 2 === 0) this.burst(c.at.x, c.at.y, 'drops', 0.5);
        o.mode = 'wiggle';
        // Shaking itself dry like a wet dog.
        if (t > 0.55) {
          o.spin = Math.sin(time * 45) * 0.6;
          this.burst(c.at.x, c.at.y, 'drops', 0.25);
        }
        break;
      }
      case 'tickler':
        // Rolling about on the floor with laughter.
        o.mode = 'panic';
        o.flip = -Math.PI / 2;
        o.y = 0.15;
        o.roll = Math.sin(time * 9) * 0.7;
        break;
      case 'stink':
        if (Math.floor(time * 8) % 2 === 0) this.burst(c.at.x, c.at.y, 'stinkpuff', 0.5);
        o.mode = 'nose';
        break;
      case 'bubble':
        o.y = 0.4 + Math.min(t, 0.85) * 1.2;
        o.mode = 'panic';
        o.spin = time * 1.5;
        if (t > 0.88 && !c.popped.has('bubble-pop')) {
          c.popped.add('bubble-pop');
          this.burst(c.at.x, c.at.y, 'bubbles', 1.5);
          if (v) v.shell.visible = false;
        }
        break;
      case 'shocker':
      case 'batteryShock': {
        const flick = Math.floor(time * 20) % 2 === 0;
        c.props.userData.bolts.visible = flick;
        // Cartoon X-ray: the skeleton flashes through every other frame.
        c.props.userData.bones.visible = flick;
        c.props.userData.bones.rotation.y = Math.PI / 2 - (v?.dir ?? 0);
        o.hide = flick;
        c.props.userData.bolts.rotation.y = time * 6;
        o.mode = 'panic';
        o.spin = Math.sin(time * 70) * 0.2;
        o.scale = flick ? 1.12 : 1;
        if (v && c.scene === 'shocker')
          v.bear.traverse((m) => m.isMesh && m.material?.emissive && m.material.emissive.set(flick ? '#5fd8ff' : '#000000'));
        break;
      }
      case 'swatter': {
        const k = ease(t / 0.3);
        c.props.userData.swing.rotation.x = -1.4 * (1 - k);
        o.scaleY = t > 0.28 ? 0.25 : 1;
        // Peeled off the floor at the end, wobbling back into shape like jelly.
        if (t > 0.7) {
          const u = (t - 0.7) / 0.3;
          o.scaleY = 1 + Math.sin(u * Math.PI * 3) * 0.45 * (1 - u);
          c.props.userData.swing.rotation.x = -1.4 * Math.min(1, u * 2);
        }
        o.mode = 'wiggle';
        break;
      }
      case 'vacuum':
      case 'saved': {
        const k = Math.max(0, (t - 0.2) / 0.8);
        if (c.scene === 'vacuum') {
          o.y = k * 3;
          o.spin = k * 30;
          o.scale = Math.max(0.05, 1 - k);
        } else {
          o.spin = t * 20;
        }
        if (c.props.userData.vacuum) c.props.userData.vacuum.rotation.z = Math.sin(time * 40) * 0.05;
        else o.mode = 'dance';
        break;
      }
      case 'batteryPlace': {
        const fromX = c.door.x - c.at.x;
        const fromY = c.door.y - c.at.y;
        const direction = Math.atan2(fromY, fromX);
        const progress = 0.28 + 0.65 * ease((t - 0.23) / 0.46);
        const battery = c.props.userData.battery;
        battery.position.set(fromX * progress, 0.42 + ease(t / 0.65) * 0.48, fromY * progress);
        battery.rotation.y = Math.PI / 2 - direction;
        battery.rotation.z = Math.sin(t * Math.PI * 4) * (1 - progress);
        o.mode = t > 0.7 ? 'flex' : 'dig';
        if (v) o.spin = v.dir - direction;
        if (t > 0.65 && !c.popped.has('installed')) {
          c.popped.add('installed');
          this.burst(c.door.x, c.door.y, 'sparks', 1);
        }
        break;
      }
      case 'honeyPour': {
        const { bucket, stream, puddle } = c.props.userData;
        const tilt = ease((t - 0.17) / 0.19) * (1 - ease((t - 0.63) / 0.23));
        const forward = new THREE.Vector3(Math.cos(c.dir), 0, Math.sin(c.dir));
        bucket.position.set(forward.x * 0.41, 0.49 + 0.2 * tilt, forward.z * 0.41);
        bucket.quaternion.setFromAxisAngle(new THREE.Vector3(forward.z, 0, -forward.x), tilt * 1.9);
        stream.visible = t > 0.28 && t < 0.65;
        if (stream.visible) {
          const spout = bucket.position.clone().addScaledVector(forward, 0.14);
          const flow = spout.clone().sub(puddle.position);
          stream.position.copy(puddle.position).addScaledVector(flow, 0.5);
          stream.quaternion.setFromUnitVectors(UP, flow.clone().normalize());
          stream.scale.y = flow.length();
        }
        const spread = Math.max(0.001, ease((t - 0.27) / 0.42));
        puddle.scale.set(spread, 1, spread);
        o.mode = t > 0.64 ? 'cackle' : 'pour';
        break;
      }
      case 'honeyStepped': {
        const puddle = c.props.userData.puddle;
        const stomp = Math.sin(t * Math.PI * 6);
        const spread = 1 - ease((t - 0.5) / 0.5) * 0.65;
        puddle.scale.set(spread, 1, spread);
        o.mode = 'angry';
        o.y = Math.abs(stomp) * (1 - t) * 0.18;
        o.roll = stomp * 0.11;
        if (t > 0.12 && !c.popped.has('honeySplash')) {
          c.popped.add('honeySplash');
          this.burst(c.pool.x, c.pool.y, 'honeydrip', 1.5);
        }
        break;
      }
      case 'glassesFound':
      case 'honeyFound':
      case 'batteryFound':
      case 'springFound': {
        const item = c.props.userData.reward;
        item.position.y = 1.25 + 0.12 * Math.sin(t * Math.PI * 2);
        item.rotation.set(-0.15, t * Math.PI * 2, 0);
        o.mode = 'dance';
        o.spin = Math.sin(t * Math.PI * 2) * 0.5;
        o.y = Math.abs(Math.sin(t * Math.PI * 3)) * 0.24;
        if (t > 0.22 && !c.popped.has('rewardSparkle')) {
          c.popped.add('rewardSparkle');
          this.burst(c.at.x, c.at.y, 'sparks', 1);
        }
        break;
      }
      case 'glassesEmpty': {
        const map = c.props.userData.map;
        const stomp = Math.sin(Math.max(0, t - 0.25) * Math.PI * 8);
        o.mode = t < 0.25 ? 'peek' : 'angry';
        o.scaleY = 1 - Math.abs(stomp) * 0.09;
        o.roll = stomp * 0.1;
        map.rotation.z = stomp * 0.12;
        map.position.y = 0.65 - ease((t - 0.7) / 0.3) * 0.5;
        break;
      }
      case 'ko':
        o.mode = 'ko';
        break;
      case 'door': {
        const k = Math.max(0, (t - 0.25) / 0.45);
        for (const g of this.centerGates) g.open = Math.min(1, t / 0.25);
        this.exit.open = Math.min(1, k);
        if (k > 0.5) {
          const conf = c.props.userData.confetti;
          conf.visible = true;
          for (const m of conf.children) {
            m.position.addScaledVector(m.userData.v, dt);
            m.userData.v.y -= 6 * dt;
            m.rotation.x += dt * 8;
          }
        }
        break;
      }
      case 'gates':
        for (const g of this.gates) g.open = Math.min(1, t / 0.6);
        break;
      default:
        break;
    }
    for (const [at, text] of SCENE_WORDS[c.scene] ?? []) {
      if (t < at || c.popped.has(at)) continue;
      c.popped.add(at);
      this.popWord(text, c.at, c.scene === 'pit' && text === 'Хи-хи!' ? 0.55 : 0);
      if (HEAVY.has(c.scene) && at === SCENE_WORDS[c.scene][0][0]) this.camShake = 0.35;
    }
    if (v) v.override = o;
    return c;
  }

  // A comic sound word over a spot in the world, drawn in the cutscene layer.
  popWord(text, at, dx = 0) {
    if (!at) return;
    const v = new THREE.Vector3(at.x + dx, 1.1, at.y).project(this.camera);
    const el = document.createElement('div');
    el.className = 'pow world-pow';
    el.textContent = text;
    el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`;
    document.getElementById('cutscene').appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // --- Frame -------------------------------------------------------------------------

  update(now, dt, state, myId, spectateId) {
    if (!this.maze) return;
    this.setDoors(state?.phase, dt);
    this.stepDoors(dt, myId);
    const c = this.stepCutscene(now, dt);
    const time = now / 1000;

    for (const [id, p] of this.players) {
      if (!p.cur || !p.s) {
        p.g.visible = false;
        p.tag.style.display = 'none';
        continue;
      }
      const from = { ...p.cur };
      const goal = id === myId && p.predicted ? p.predicted : p.target;
      const k = id === myId ? 1 : 1 - Math.pow(0.0005, dt);
      p.cur.x += (goal.x - p.cur.x) * k;
      p.cur.y += (goal.y - p.cur.y) * k;
      const moved = Math.hypot(p.cur.x - from.x, p.cur.y - from.y) / Math.max(dt, 1e-3);
      p.speed += (Math.min(1, moved / 3) - p.speed) * 0.3;
      p.g.position.set(p.cur.x, 0, p.cur.y);
      p.bear.rotation.y = Math.PI / 2 - p.dir;

      const s = p.s;
      const o = p.override;
      // Booleans only: three.js draws an object whose `visible` is null.
      p.g.visible = !p.gone || Boolean(c && c.victim === p);
      p.seen = this.canSee(myId, p, c, state?.phase);
      if (!p.seen) p.g.visible = false;
      const inSpringFlight = c?.scene === 'bedSpringFlight' && c.victim === p;
      p.stars.visible = inSpringFlight ? Boolean(o?.landed) : ['frozen', 'stun', 'swatter', 'shocker', 'ko'].includes(s.state);
      p.bees.visible = s.state === 'honey' || Boolean(o && c?.scene === 'honey');
      p.net.visible = s.state === 'net' && !o;
      p.dust.visible = Boolean(p.inFight) && !c;
      if (s.electrified && !p.bones) {
        p.bones = skeleton();
        p.bones.scale.setScalar(BEAR_SCALE);
        p.g.add(p.bones);
      }
      const showBones = s.electrified && c?.victim !== p;
      if (p.bones) {
        p.bones.visible = showBones;
        p.bones.rotation.y = Math.PI / 2 - p.dir;
      }
      p.bear.visible = !p.dust.visible && !showBones;
      p.shell.visible = s.state === 'bubble' || Boolean(o && c?.scene === 'bubble');
      p.cream.visible = s.blind > 0;
      p.confused.visible = s.conf || Boolean(o && c?.scene === 'potion');
      p.feather.visible = s.state === 'tickler' || Boolean(o && c?.scene === 'tickler');
      p.buzz.visible = s.stink || Boolean(o && c?.scene === 'stink');
      if (p.buzz.visible) {
        for (const [i, f] of p.buzz.children.entries()) {
          const a = time * (5 + i) + i * 1.6;
          f.position.set(Math.cos(a) * 0.35, Math.sin(time * 9 + i) * 0.15, Math.sin(a) * 0.35);
        }
      }
      if (p.shell.visible)
        p.shell.scale.set(1 + Math.sin(time * 11) * 0.07, 1 - Math.sin(time * 11) * 0.07, 1 + Math.cos(time * 11) * 0.07);
      if (p.confused.visible) {
        for (const [i, m] of p.confused.children.entries())
          m.position.set(Math.cos(time * 4 + i * 2) * 0.3, 0, Math.sin(time * 4 + i * 2) * 0.3);
      }
      if (p.feather.visible) {
        p.feather.position.set(0.3, 0.45 + Math.sin(time * 20) * 0.08, 0.2);
        p.feather.rotation.z = Math.sin(time * 25) * 0.6;
      }
      // Wet bears drip, sticky ones drip honey, stinky ones leave a green trail, and a
      // sliding bear leaves soap bubbles.
      if ((s.wet || s.stink || s.sticky || s.state === 'skate') && now >= p.nextFx && p.g.visible) {
        p.nextFx = now + (s.state === 'skate' ? 120 : 260);
        const kind = s.state === 'skate' ? 'bubbles' : s.stink ? 'stinkpuff' : s.sticky ? 'honeydrip' : 'drops';
        this.burst(p.cur.x, p.cur.y, kind, 0.4);
      }
      if (s.sticky && s.state === 'free' && p.g.visible && !state?.frozen) this.honeyFootprint(p, from);
      if (!s.sticky) p.honeyPrint = null;

      let mode = 'walk';
      let y = 0;
      let scaleY = 1;
      let spin = 0;
      let scale = 1;
      if (s.state === 'pit') ((y = -0.55), (mode = 'panic'));
      else if (s.state === 'net') ((y = 0.35 + Math.sin(time * 5) * 0.06), (mode = 'wiggle'));
      else if (s.state === 'honey') mode = 'wiggle';
      else if (s.state === 'swatter') scaleY = 0.3;
      else if (s.state === 'shocker') ((mode = 'panic'), (spin = Math.sin(time * 60) * 0.15));
      else if (s.state === 'slide') spin = time * 18;
      else if (s.state === 'search') mode = this.searchPose(p.cur);
      const air = (p.airEnd ?? 0) - now;
      if (air > 0) y += Math.sin(Math.PI * (1 - air / JUMP.ms)) * JUMP.height;
      if (p.action && now < p.action.until && s.state === 'free') mode = p.action.mode;
      if (s.hop > 0) ((y += Math.sin(Math.PI * s.hop) * 1.8), (spin = s.hop * 14), (mode = 'panic'));
      if (s.state === 'bubble') ((y += 0.5 + Math.sin(time * 3) * 0.1), (mode = 'panic'));
      if (s.state === 'tickler') mode = 'dance';
      if (s.state === 'skate') mode = 'skate';
      if (s.state === 'honeybucket') mode = 'eww';
      if (s.state === 'pourHoney') mode = 'pour';
      if (s.state === 'rigDoor') mode = 'dig';
      if (o) ({ y, mode, spin, scaleY, scale } = o);
      const flip = o?.flip ?? 0;
      const roll = o?.roll ?? 0;
      if (o?.dx) p.g.position.x += o.dx;
      if (o?.hide) p.bear.visible = false;
      // Knocked out means sitting dizzy with stars overhead until the bear gets up again.
      if ((s.state === 'frozen' && !o) || (s.state === 'ko' && !(o && c?.scene === 'vacuum'))) mode = 'dizzy';

      if (mode === 'ko') {
        p.bear.rotation.x = -Math.PI / 2;
        p.bear.position.y = 0.12;
        animateBear(p.bear, 0, 0);
      } else {
        p.bear.rotation.x = flip;
        p.bear.position.y = y;
        animateBear(p.bear, time, s.state === 'free' ? p.speed : 0, mode === 'walk' ? 'walk' : mode);
      }
      p.bear.rotation.y += spin;
      p.bear.rotation.z = roll;
      p.bear.scale.set(BEAR_SCALE * scale, BEAR_SCALE * scaleY * scale, BEAR_SCALE * scale * (o?.flatZ ?? 1));
      p.ring.visible = s.alive;
      p.g.traverse((m) => {
        if (m.isMesh && m.material && !Array.isArray(m.material)) {
          // A bear that left the game is drawn faint; one back in play is solid again.
          if (!s.alive && !m.material.userData.ghost) {
            const solid = m.material;
            m.material = solid.clone();
            m.material.transparent = true;
            m.material.opacity = 0.45;
            m.material.userData = { ghost: true, solid };
          } else if (s.alive && m.material.userData.ghost) {
            m.material = m.material.userData.solid;
          }
        }
      });

      for (const [i, st] of p.stars.children.entries()) {
        const a = time * 5 + (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25);
      }
      for (const [i, b] of p.bees.children.entries()) {
        const a = time * 7 + (i / 4) * Math.PI * 2;
        b.position.set(Math.cos(a) * 0.35, Math.sin(time * 9 + i) * 0.1, Math.sin(a) * 0.35);
        b.rotation.y = -a;
      }
      if (p.dust.visible) {
        for (const d of p.dust.children) {
          const a = time * 9 + d.userData.phase;
          d.position.set(Math.cos(a) * 0.3, 0.3 + Math.sin(a * 1.7) * 0.15, Math.sin(a * 1.3) * 0.3);
        }
      }
    }

    this.stepFx(dt);
    for (const f of this.furniture.values()) {
      const parts = f.g.userData.parts;
      const searching = now < f.searchUntil;
      // Each piece is rummaged its own way, and spills its own bits while it is.
      if (searching && now >= f.nextBit) {
        f.nextBit = now + 220;
        this.burst(f.x, f.y, FURNITURE[f.kind]?.bits ?? 'puff', 0.35);
      }
      const target = f.open || (searching && f.kind !== 'painting') ? 1 : 0;
      f.openT = (f.openT ?? 0) + (target - (f.openT ?? 0)) * Math.min(1, dt * 6);
      if (parts.lid?.isGroup) parts.lid.rotation.x = -1.6 * f.openT;
      else if (parts.lid) parts.lid.scale.set(1, 1.3 - 0.8 * f.openT, 1);
      if (parts.door) parts.door.rotation.y = -1.8 * f.openT;
      f.shake = Math.max(0, f.shake - dt * 1.5);
      if (parts.frame) {
        const angle = searching ? 0.62 + Math.sin(time * 9) * 0.12 : f.open ? 0.23 : 0;
        parts.frame.rotation.z += (angle - parts.frame.rotation.z) * Math.min(1, dt * 10);
      }
      if (parts.coats) parts.coats.rotation.y = searching ? Math.sin(time * 12) * 0.6 : 0;
      if (parts.pillow) parts.pillow.position.y = 0.32 + (searching ? Math.abs(Math.sin(time * 10)) * 0.25 : 0);
      if (!parts.frame) f.g.rotation.z = Math.sin(time * 40) * 0.05 * f.shake;
    }
    for (const g of this.items.values()) {
      g.userData.model.rotation.y = time * 2;
      g.userData.model.position.y = 0.45 + Math.sin(time * 3 + g.position.x) * 0.06;
    }

    // Camera: follow your bear, or fly to whatever the cutscene is about.
    const focus = this.players.get(spectateId ?? myId);
    let target = focus?.cur
      ? new THREE.Vector3(focus.cur.x, CAM_LOOK_Y, focus.cur.y)
      : new THREE.Vector3(this.maze.size / 2, 0, this.maze.size / 2);
    let offset = focus?.cur ? this.chaseOffset(focus.cur) : new THREE.Vector3(0, 22, 8);
    const springFlight = c?.scene === 'bedSpringFlight';
    if (c?.scene === 'gates') {
      target = new THREE.Vector3(this.maze.size / 2, 0, this.maze.size / 2);
      offset = new THREE.Vector3(0, 22, 8);
    } else if (c?.at) {
      target = new THREE.Vector3(c.at.x, 0, c.at.y);
      if (c.scene === 'door') offset = new THREE.Vector3(0, 4.2 - Math.min(1, (now - c.start) / c.ms) * 1.2, 3.4);
      else if (springFlight) {
        const lift = c.victim?.override?.y ?? 0;
        target.y = 0.55 + lift;
        offset = this.chaseOffset(c.at);
        offset.x *= 1.35;
        offset.z *= 1.35;
        offset.y -= lift * 0.43;
      } else if (
        [
          'glassesFound',
          'glassesEmpty',
          'honeyFound',
          'honeyPour',
          'honeyStepped',
          'batteryFound',
          'batteryPlace',
          'batteryShock',
          'springFound',
        ].includes(c.scene)
      ) {
        target.y = CAM_LOOK_Y;
        offset = this.chaseOffset(c.at);
      } else offset = CLOSE;
    }
    this.camTarget.lerp(target, c ? 0.12 : 0.35);
    const want = this.camTarget.clone().add(offset);
    this.camera.position.lerp(want, c ? 0.08 : 0.3);
    if (springFlight) {
      this.camTarget.y = target.y;
      this.camera.position.y = target.y + offset.y;
    }
    this.camera.lookAt(this.camTarget);
    if (this.camShake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.camShake;
      this.camera.position.y += (Math.random() - 0.5) * this.camShake;
      this.camShake = Math.max(0, this.camShake - dt * 1.2);
    }
    if (focus?.cur) this.torch.position.set(focus.cur.x, 1.4, focus.cur.y);

    this.renderer.render(this.scene, this.camera);
    this.renderPip(state, myId, c);
    this.updateTags(now);
  }

  // The rival window: a second, higher chase camera on another bear, drawn into a corner.
  rivals(myId) {
    return [...this.players.values()].filter((p) => p.r.id !== myId && p.s?.alive && p.cur).map((p) => p.r.id);
  }

  nextRival(myId) {
    const list = this.rivals(myId);
    if (!list.length) return;
    this.pipTarget = list[(list.indexOf(this.pipTarget) + 1) % list.length];
  }

  renderPip(state, myId, c) {
    const frame = document.getElementById('pip');
    const me = this.players.get(myId);
    const list = this.rivals(myId);
    const show = !c && list.length && me?.s?.alive && state?.phase && state.phase !== PHASE.OVER;
    frame.classList.toggle('hidden', !show);
    if (!show) return;
    if (!list.includes(this.pipTarget)) {
      const from = me.cur;
      this.pipTarget = list.sort((a, b) => {
        const pa = this.players.get(a).cur;
        const pb = this.players.get(b).cur;
        return Math.hypot(pa.x - from.x, pa.y - from.y) - Math.hypot(pb.x - from.x, pb.y - from.y);
      })[0];
    }
    const rival = this.players.get(this.pipTarget);
    const name = frame.querySelector('b');
    if (name.textContent !== rival.r.name) name.textContent = rival.r.name;
    const r = frame.getBoundingClientRect();
    const h = this.renderer.domElement.clientHeight;
    const ax = rival.cur.x;
    const ay = rival.cur.y;
    this.pipCam.aspect = r.width / r.height;
    this.pipCam.updateProjectionMatrix();
    this.pipCam.position.set(ax - Math.cos(rival.dir) * 1.6, 3.2, ay - Math.sin(rival.dir) * 1.6);
    this.pipCam.lookAt(ax, 0.4, ay);
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(r.left, h - r.bottom, r.width, r.height);
    this.renderer.setViewport(r.left, h - r.bottom, r.width, r.height);
    // The window is the one view that shows its bear through walls, so lift the hiding here.
    const hidden = !rival.g.visible;
    rival.g.visible = true;
    this.renderer.render(this.scene, this.pipCam);
    if (hidden) rival.g.visible = false;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.renderer.domElement.clientWidth, h);
  }

  // Other bears show only along a clear line from yours: walls and shut gates hide them.
  // Cutscenes show everyone, and a bear who is out watches the whole house.
  canSee(myId, p, c, phase) {
    if (p.r.id === myId || c) return true;
    const me = this.players.get(myId);
    if (!me?.cur || !me.s?.alive) return true;
    const dx = p.cur.x - me.cur.x;
    const dy = p.cur.y - me.cur.y;
    const steps = Math.ceil(Math.hypot(dx, dy) / 0.15);
    for (let i = 1; i < steps; i++) {
      const tx = Math.floor(me.cur.x + (dx * i) / steps);
      const ty = Math.floor(me.cur.y + (dy * i) / steps);
      if (!isPassable(tileAt(this.maze, tx, ty), phase)) return false;
      const door = this.doors.get(`${tx},${ty}`);
      if (door && door.open < 0.5) return false;
    }
    return true;
  }

  // Walls never move: when one would hide the bear, the camera comes closer and higher
  // instead, until it looks down into the room from above.
  chaseOffset(at) {
    const bx = -Math.cos(this.camYaw);
    const by = -Math.sin(this.camYaw);
    let d = CAM_DIST;
    for (; d > 0.15; d -= 0.1) {
      const h = CAM_HEIGHT + (CAM_DIST - d) * 0.9;
      if (!this.wallBetween(at.x + bx * d, h, at.y + by * d, at)) break;
    }
    // Ease the distance so the camera glides in and out rather than jumping.
    this.camDist = this.camDist === undefined ? d : this.camDist + (d - this.camDist) * 0.2;
    const hh = CAM_HEIGHT + (CAM_DIST - this.camDist) * 0.9;
    return new THREE.Vector3(bx * this.camDist, hh - CAM_LOOK_Y, by * this.camDist);
  }

  // Whether the camera point is unusable: hanging over a wall, whose top would fill the
  // screen, or with a wall on the sight line to the bear's feet or head.
  wallBetween(cx, cy, cz, at) {
    if (tileAt(this.maze, Math.floor(cx), Math.floor(cz)) === TILE.WALL) return true;
    for (const target of [0.08, 0.55]) {
      for (let i = 1; i < 24; i++) {
        const k = i / 24;
        const y = cy + (target - cy) * k;
        if (y > WALL_H + 0.05) continue;
        const x = cx + (at.x - cx) * k;
        const z = cz + (at.y - cz) * k;
        if (tileAt(this.maze, Math.floor(x), Math.floor(z)) === TILE.WALL) return true;
      }
    }
    return false;
  }

  updateTags(now) {
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    const v = new THREE.Vector3();
    for (const p of this.players.values()) {
      const stinky = Boolean(p.s?.stink) && p.s.alive && p.r.id !== this.me;
      const visible =
        (p.g.visible && p.s && p.s.alive && (p.r.id !== this.me || p.s.state === 'frozen' || Boolean(this.cutscene))) || stinky;
      p.tag.classList.toggle('stinky', stinky && !p.seen);
      p.tag.style.display = visible ? '' : 'none';
      v.set(p.g.position.x, 0.95, p.g.position.z).project(this.camera);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      if (visible) {
        p.tag.style.left = `${x}px`;
        p.tag.style.top = `${y}px`;
      }
      if (p.bubble) {
        if (now > p.bubbleUntil) {
          p.bubble.remove();
          p.bubble = null;
        } else {
          p.bubble.style.left = `${x}px`;
          p.bubble.style.top = `${y - 22}px`;
        }
      }
    }
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    // Portrait phones would otherwise see a sliver of maze; widen the view instead.
    this.camera.fov = w < h ? 80 : 60;
    this.camera.updateProjectionMatrix();
  }

  clear() {
    if (this.root) this.scene.remove(this.root);
    for (const p of this.players.values()) {
      p.tag.remove();
      p.bubble?.remove();
    }
    this.players.clear();
    this.furniture.clear();
    this.doors = new Map();
    this.pipTarget = null;
    this.items.clear();
    this.honeyPuddles.clear();
    this.cutscene = null;
    this.maze = null;
    this.ready = false;
    for (const f of this.fx) {
      this.scene.remove(f.mesh);
      if (f.kind === 'honeyPrint') f.mesh.material.dispose();
    }
    this.fx = [];
  }
}

const PLACE_MODE = {
  shovel: 'dig',
  honey: 'pour',
  vacuum: 'pour',
  magnet: 'pour',
  leaves: 'toss',
  banana: 'toss',
  net: 'dig',
  swatter: 'dig',
};
const BURST = {
  shovel: 'dirt',
  leaves: 'leaves',
  banana: 'banana',
  honey: 'honey',
  net: 'rope',
  swatter: 'puff',
  magnet: 'sparks',
  vacuum: 'puff',
};
const cube = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const flake = new THREE.BoxGeometry(0.1, 0.02, 0.07);
const BURST_LOOK = {
  pop: { geo: cube, colors: ['#ffd23f', '#ff4d5e', '#3b8cff'], count: 8, speed: 1, up: 3, life: 0.8, gravity: 8 },
  honeydrip: {
    geo: new THREE.SphereGeometry(0.05, 6, 4),
    colors: ['#f2a516', '#ffcc33'],
    count: 4,
    speed: 0.3,
    up: 0.3,
    life: 0.9,
    gravity: 6,
  },
  bubbles: {
    geo: new THREE.SphereGeometry(0.07, 8, 6),
    colors: ['#dff6ff', '#ffd6f4', '#e8ffd6'],
    count: 6,
    speed: 0.6,
    up: 1.4,
    life: 1.2,
    gravity: -0.6,
  },
  drops: {
    geo: new THREE.SphereGeometry(0.04, 6, 4),
    colors: ['#3b8cff', '#9fe6ff'],
    count: 6,
    speed: 0.7,
    up: 1.2,
    life: 0.7,
    gravity: 9,
  },
  stinkpuff: {
    geo: new THREE.SphereGeometry(0.11, 6, 4),
    colors: ['#9ad04a', '#6f9a2a'],
    count: 4,
    speed: 0.3,
    up: 0.6,
    life: 1.4,
    gravity: -0.2,
  },
  straw: {
    geo: new THREE.BoxGeometry(0.02, 0.12, 0.02),
    colors: ['#e8c34a', '#d4a72c'],
    count: 10,
    speed: 1.2,
    up: 2.5,
    life: 1,
    gravity: 5,
  },
  clothes: {
    geo: new THREE.BoxGeometry(0.14, 0.02, 0.12),
    colors: ['#e8263b', '#3b8cff', '#ffd23f', '#4fd06b'],
    count: 6,
    speed: 1.4,
    up: 2.8,
    life: 1.1,
    gravity: 6,
  },
  bees: {
    geo: new THREE.BoxGeometry(0.06, 0.05, 0.08),
    colors: ['#ffd23f', '#222222'],
    count: 8,
    speed: 1.6,
    up: 1.2,
    life: 1.2,
    gravity: -0.5,
  },
  feathers: { geo: flake, colors: ['#ffffff', '#f4efe6'], count: 10, speed: 0.8, up: 2, life: 1.6, gravity: 1 },
  books: {
    geo: new THREE.BoxGeometry(0.08, 0.12, 0.03),
    colors: ['#e8263b', '#3b8cff', '#4fd06b', '#8b5cf6'],
    count: 5,
    speed: 1.2,
    up: 2.4,
    life: 1,
    gravity: 8,
  },
  mist: {
    geo: new THREE.SphereGeometry(0.1, 6, 4),
    colors: ['#dff6ff', '#bfe6ff'],
    count: 6,
    speed: 0.5,
    up: 0.4,
    life: 1.2,
    gravity: -0.3,
  },
  dust: {
    geo: new THREE.SphereGeometry(0.05, 6, 4),
    colors: ['#d8cfc0', '#b9a78a'],
    count: 6,
    speed: 0.6,
    up: 0.6,
    life: 0.9,
    gravity: 0.3,
  },
  dirt: { geo: cube, colors: ['#6b4423', '#8a5a2b', '#4e3018'], count: 16, speed: 1.6, up: 3, life: 0.9, gravity: 9 },
  leaves: { geo: flake, colors: ['#e07a2a', '#c8452c', '#e8b13a', '#7fa83a'], count: 22, speed: 1.2, up: 4, life: 1.6, gravity: 3 },
  banana: { geo: flake, colors: ['#ffd84a', '#fff1a0'], count: 10, speed: 1.4, up: 2, life: 0.8, gravity: 8 },
  honey: {
    geo: new THREE.SphereGeometry(0.05, 6, 4),
    colors: ['#f2a516', '#ffcc33'],
    count: 12,
    speed: 0.9,
    up: 2.2,
    life: 0.9,
    gravity: 9,
  },
  rope: { geo: flake, colors: ['#d9c89a', '#bfa874'], count: 10, speed: 1.2, up: 2, life: 0.8, gravity: 8 },
  sparks: {
    geo: new THREE.OctahedronGeometry(0.05),
    colors: ['#ff4d5e', '#9fe6ff', '#ffffff'],
    count: 18,
    speed: 2.2,
    up: 2.5,
    life: 0.7,
    gravity: 4,
  },
  puff: {
    geo: new THREE.SphereGeometry(0.09, 6, 4),
    colors: ['#f4efe6', '#d8cfc0'],
    count: 8,
    speed: 0.8,
    up: 0.8,
    life: 0.7,
    gravity: 0.5,
  },
};

// Floor per room theme: a colour, and a second one for a checkerboard.
const FLOORS = {
  hall: ['#c9a06a', '#bf9660'],
  kitchen: ['#f4f1e8', '#c9d6e8'],
  bedroom: ['#e8a7c0', null],
  library: ['#a0703c', '#946634'],
  garden: ['#8fd36a', '#86c962'],
  storage: ['#b9a78a', '#ae9c80'],
  door: ['#c9a06a', null],
};
const THEMES_DECOR = {
  hall: ['rug'],
  kitchen: ['table'],
  bedroom: ['rug'],
  library: ['armchair'],
  garden: ['flowers'],
  storage: ['crates'],
};

function plasterTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f6ead2';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#e9d9ba';
  for (let i = 0; i < 40; i++) g.fillRect((i * 37) % 64, (i * 53) % 64, 3, 2);
  // A skirting board along the bottom edge of every wall face.
  g.fillStyle = '#9a6a3a';
  g.fillRect(0, 54, 64, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// The sound word each cutscene shows, and when (as a share of its length).
const SCENE_WORDS = {
  pit: [
    [0.25, 'БУХ!'],
    [0.6, 'Хи-хи!'],
  ],
  glassesFound: [[0.36, 'УРА!']],
  honeyFound: [[0.32, 'МЁД!']],
  batteryPlace: [[0.7, 'ЩЁЛК!']],
  batteryShock: [[0.08, 'БЗЗЗТ!']],
  springFound: [[0.36, 'УРА!']],
  bedSpringFlight: [
    [0.19, 'БОИНГ!'],
    [0.74, 'БУХ!'],
  ],
  honeyPour: [[0.66, 'ХИ-ХИ-ХИ!']],
  honeyStepped: [[0.16, 'ЧВАК!']],
  glassesEmpty: [[0.47, 'ПУСТО!']],
  banana: [[0.3, 'ВЖИХ!']],
  honey: [[0.2, 'ЧАВК!']],
  net: [[0.3, 'ХВАТЬ!']],
  swatter: [
    [0.28, 'ШЛЁП!'],
    [0.75, 'БОИНЬ!'],
  ],
  magnet: [[0.15, 'ДЗЫНЬ!']],
  vacuum: [[0.2, 'ВЖЖЖУХ!']],
  shocker: [[0.1, 'БЗЗЗТ!']],
  spring: [
    [0.05, 'БОИНГ!'],
    [0.38, 'БОИНГ!'],
    [0.7, 'боинг…'],
  ],
  pie: [
    [0.3, 'ПЛЮХ!'],
    [0.62, 'Ням!'],
  ],
  potion: [[0.15, 'БУЛЬК!']],
  bucket: [
    [0.3, 'ПЛЮХ!'],
    [0.6, 'ТРЯСЬ-ТРЯСЬ!'],
  ],
  tickler: [
    [0.2, 'ХА!'],
    [0.45, 'ХА-ХА!'],
    [0.7, 'ХА-ХА-ХА!'],
  ],
  stink: [[0.2, 'ФУ-У-У!']],
  honeybucket: [
    [0.15, 'ПЛЮХ!'],
    [0.5, 'ФУ-У-У!'],
    [0.75, 'ЧАВК-ЧАВК'],
  ],
  soap: [
    [0.05, 'БАМ!'],
    [0.55, 'ой…'],
  ],
  bubble: [[0.88, 'ПУФ!']],
  saved: [[0.2, 'НЕ-А!']],
  ko: [[0.3, 'ХР-Р-Р…']],
};
// These hit hard enough to shake the camera.
const HEAVY = new Set(['pit', 'swatter', 'shocker', 'bucket', 'vacuum', 'spring', 'soap', 'honeybucket']);

function approach(v, goal, dt) {
  return v < goal ? Math.min(goal, v + dt) : Math.max(goal, v - dt);
}
