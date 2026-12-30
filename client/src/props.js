import * as THREE from 'three';
import { mat } from './bear.js';

// Small low-poly models for pickups, placed traps and cutscene props, in tile units.

const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

function mesh(geo, color, x = 0, y = 0, z = 0, parent, extra) {
  const m = new THREE.Mesh(geo, mat(color, extra));
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}

function shovel() {
  const g = new THREE.Group();
  mesh(B(0.06, 0.5, 0.06), '#a0662b', 0, 0.25, 0, g);
  mesh(B(0.2, 0.06, 0.06), '#a0662b', 0, 0.52, 0, g);
  mesh(B(0.22, 0.24, 0.04), '#b8c2cc', 0, -0.08, 0, g);
  return g;
}

function leafPile(count = 7, seed = 1) {
  const g = new THREE.Group();
  const colors = ['#e07a2a', '#c8452c', '#e8b13a', '#7fa83a', '#a65d23'];
  for (let i = 0; i < count; i++) {
    const a = (i * 2.399 + seed) % (Math.PI * 2);
    const r = 0.08 + ((i * 37) % 10) / 40;
    const l = mesh(B(0.18, 0.03, 0.12), colors[(i + seed) % colors.length], Math.cos(a) * r, 0.02 + i * 0.012, Math.sin(a) * r, g);
    l.rotation.y = a * 1.7;
    l.rotation.z = 0.2;
  }
  return g;
}

function banana(peeled = false) {
  const g = new THREE.Group();
  if (peeled) {
    for (let i = 0; i < 4; i++) {
      const p = mesh(B(0.07, 0.02, 0.24), '#ffd84a', 0, 0.02, 0, g);
      p.rotation.y = (i / 4) * Math.PI * 2;
      p.position.set(Math.cos(p.rotation.y) * 0.08, 0.02, Math.sin(p.rotation.y) * 0.08);
    }
    mesh(B(0.06, 0.06, 0.06), '#7a5a20', 0, 0.04, 0, g);
    return g;
  }
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 6, 10, Math.PI * 0.9), mat('#ffd84a'));
  t.rotation.z = Math.PI * 0.05;
  g.add(t);
  return g;
}

function honeyJar() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.26, 10), '#f2a516', 0, 0, 0, g);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 10), '#c95b1d', 0, 0.15, 0, g);
  return g;
}

function puddle(color, r = 0.36) {
  const m = mesh(new THREE.CylinderGeometry(r, r, 0.02, 14), color, 0, 0.01, 0, null, { transparent: true, opacity: 0.85 });
  return m;
}

function netCoil() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.14 - i * 0.03, 0.025, 6, 14), mat('#d9c89a'));
    t.rotation.x = Math.PI / 2;
    t.position.y = i * 0.04;
    g.add(t);
  }
  return g;
}

function netCage(size = 0.7) {
  return new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat('#e9dcb1', { wireframe: true }));
}

function ladder() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) mesh(B(0.04, 0.56, 0.04), '#b07a3c', s * 0.1, 0.1, 0, g);
  for (let i = 0; i < 4; i++) mesh(B(0.2, 0.03, 0.03), '#d29a55', 0, -0.1 + i * 0.13, 0, g);
  return g;
}

function club() {
  const g = new THREE.Group();
  mesh(B(0.07, 0.24, 0.07), '#8a5a2b', 0, -0.1, 0, g);
  mesh(B(0.2, 0.34, 0.2), '#ff9fd8', 0, 0.18, 0, g);
  return g;
}

function helmet() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.18, 12), '#aab4bf', 0, 0, 0, g);
  mesh(B(0.18, 0.04, 0.04), '#6c7680', 0.24, 0.04, 0, g);
  return g;
}

function berries() {
  const g = new THREE.Group();
  for (const [x, y, z] of [
    [0, 0, 0],
    [0.1, 0.02, 0.05],
    [-0.08, 0.03, 0.06],
    [0.02, 0.1, -0.04],
  ]) {
    mesh(new THREE.SphereGeometry(0.08, 8, 6), '#e8264b', x, y, z, g);
  }
  mesh(B(0.12, 0.03, 0.06), '#3fae4a', 0, 0.18, 0, g);
  return g;
}

function carrot() {
  const g = new THREE.Group();
  const c = mesh(new THREE.ConeGeometry(0.08, 0.36, 8), '#ff8a1f', 0, 0, 0, g);
  c.rotation.z = Math.PI;
  mesh(B(0.1, 0.12, 0.1), '#46c255', 0, 0.22, 0, g);
  return g;
}

export function swatter(scale = 1) {
  const g = new THREE.Group();
  mesh(B(0.05 * scale, 0.02 * scale, 0.7 * scale), '#7a4a22', 0, 0, -0.35 * scale, g);
  const head = mesh(B(0.42 * scale, 0.03 * scale, 0.42 * scale), '#3fb0ff', 0, 0, 0.18 * scale, g, { transparent: true, opacity: 0.9 });
  head.material = mat('#3fb0ff', { transparent: true, opacity: 0.9 });
  for (let i = -1; i <= 1; i++) mesh(B(0.42 * scale, 0.035 * scale, 0.02 * scale), '#1f6fb8', 0, 0.01, 0.18 * scale + i * 0.12 * scale, g);
  return g;
}

function magnet() {
  const g = new THREE.Group();
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.06, 6, 12, Math.PI), mat('#e8263b'));
  arc.rotation.z = Math.PI;
  arc.position.y = 0.1;
  g.add(arc);
  for (const s of [-1, 1]) mesh(B(0.12, 0.12, 0.12), '#dfe6ee', s * 0.14, 0.16, 0, g);
  return g;
}

export function vacuum(scale = 1) {
  const g = new THREE.Group();
  mesh(B(0.36 * scale, 0.26 * scale, 0.5 * scale), '#8b5cf6', 0, 0.13 * scale, 0, g);
  mesh(B(0.3 * scale, 0.08 * scale, 0.3 * scale), '#ffd23f', 0, 0.3 * scale, -0.06 * scale, g);
  for (const s of [-1, 1]) {
    const w = mesh(
      new THREE.CylinderGeometry(0.07 * scale, 0.07 * scale, 0.05 * scale, 10),
      '#222',
      s * 0.2 * scale,
      0.06 * scale,
      -0.16 * scale,
      g,
    );
    w.rotation.z = Math.PI / 2;
  }
  const hose = mesh(new THREE.CylinderGeometry(0.05 * scale, 0.05 * scale, 0.5 * scale, 8), '#555', 0, 0.2 * scale, 0.42 * scale, g);
  hose.rotation.x = Math.PI / 2.4;
  mesh(B(0.26 * scale, 0.06 * scale, 0.12 * scale), '#444', 0, 0.04 * scale, 0.64 * scale, g);
  return g;
}

function pit() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.02, 16), '#0a0608', 0, 0.012, 0, g);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 4, 16), mat('#6b4423'));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  return g;
}

// What everyone else sees of any trap: a heap of earth and leaves, identical every time.
function disguise() {
  const g = new THREE.Group();
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#6b4a2b'));
  mound.scale.y = 0.35;
  g.add(mound);
  const leaves = leafPile(8, 3);
  leaves.position.y = 0.08;
  g.add(leaves);
  return g;
}

const ITEM_BUILDERS = {
  shovel,
  leaves: () => leafPile(5),
  banana: () => banana(false),
  honey: honeyJar,
  net: netCoil,
  ladder,
  club,
  helmet,
  berries,
  carrot,
  swatter: () => swatter(0.6),
  magnet,
  vacuum: () => vacuum(0.7),
};

export function buildItem(type) {
  const g = new THREE.Group();
  const model = ITEM_BUILDERS[type]?.() ?? new THREE.Group();
  model.position.y = 0.45;
  g.add(model);
  const glow = puddle('#fff3a8', 0.3);
  glow.material = mat('#fff3a8', { transparent: true, opacity: 0.35 });
  g.add(glow);
  g.userData.model = model;
  return g;
}

export function buildTrap(t, zoneColor) {
  const g = new THREE.Group();
  let model;
  switch (t.type) {
    case 'pit':
      model = pit();
      break;
    case 'mask':
      model = disguise();
      break;
    case 'banana':
      model = banana(true);
      break;
    case 'honey':
      model = puddle('#f2a516');
      break;
    case 'net':
      model = new THREE.Group();
      model.add(netCoil());
      break;
    case 'swatter':
      model = swatter(0.8);
      model.position.y = 0.02;
      break;
    case 'magnet':
      model = magnet();
      break;
    case 'vacuum':
      model = vacuum(0.8);
      break;
    default:
      model = new THREE.Group();
  }
  g.add(model);
  // Your own traps carry a ring in your colour so you never forget where they are.
  if (t.mine) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.46, 20),
      mat(zoneColor, { transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    g.add(ring);
  }
  return g;
}

export function stars() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const s = mesh(new THREE.OctahedronGeometry(0.08), '#ffe14d', 0, 0, 0, g, { emissive: '#aa8800' });
    s.userData.phase = (i / 3) * Math.PI * 2;
  }
  return g;
}

export function bees() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Group();
    mesh(B(0.08, 0.06, 0.1), '#ffd23f', 0, 0, 0, b);
    mesh(B(0.085, 0.065, 0.03), '#222', 0, 0, 0, b);
    b.userData.phase = (i / 4) * Math.PI * 2;
    g.add(b);
  }
  return g;
}

export function dustCloud() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const s = mesh(new THREE.SphereGeometry(0.22, 7, 5), '#f4efe6', 0, 0, 0, g);
    s.userData.phase = i;
  }
  return g;
}

export { netCage, leafPile };
