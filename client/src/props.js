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

function keyModel() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 12), mat('#ffcc22', { emissive: '#664400' }));
  ring.position.y = 0.14;
  g.add(ring);
  mesh(B(0.04, 0.24, 0.04), '#ffcc22', 0, -0.03, 0, g, { emissive: '#664400' });
  mesh(B(0.08, 0.04, 0.04), '#ffcc22', 0.05, -0.12, 0, g, { emissive: '#664400' });
  return g;
}

function mapModel() {
  const g = new THREE.Group();
  const sheet = mesh(B(0.32, 0.22, 0.02), '#f4e1b0', 0, 0, 0, g);
  sheet.rotation.x = -0.3;
  mesh(B(0.06, 0.06, 0.025), '#e8263b', 0.06, 0.02, 0.01, g);
  mesh(B(0.18, 0.015, 0.025), '#7a5a20', -0.04, -0.05, 0.01, g);
  return g;
}

function lanternModel() {
  const g = new THREE.Group();
  mesh(B(0.18, 0.04, 0.18), '#3b2a1a', 0, 0.15, 0, g);
  mesh(B(0.18, 0.04, 0.18), '#3b2a1a', 0, -0.13, 0, g);
  mesh(B(0.14, 0.24, 0.14), '#ffcf5a', 0, 0.01, 0, g, { emissive: '#aa6600' });
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 4, 10, Math.PI), mat('#3b2a1a'));
  handle.position.y = 0.17;
  g.add(handle);
  return g;
}

function umbrella() {
  const g = new THREE.Group();
  const canopy = mesh(new THREE.ConeGeometry(0.26, 0.14, 8), '#e8263b', 0, 0.16, 0, g);
  canopy.rotation.y = 0.2;
  mesh(B(0.025, 0.36, 0.025), '#3b2a1a', 0, 0, 0, g);
  return g;
}

function scissors() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const blade = mesh(B(0.04, 0.26, 0.02), '#cfd8e0', s * 0.04, 0.06, 0, g);
    blade.rotation.z = s * 0.35;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 4, 10), mat('#ff4d5e'));
    loop.position.set(s * 0.08, -0.12, 0);
    g.add(loop);
  }
  return g;
}

function sponge() {
  const g = new THREE.Group();
  mesh(B(0.26, 0.12, 0.16), '#ffe14d', 0, 0, 0, g);
  mesh(B(0.26, 0.04, 0.16), '#3fae4a', 0, 0.08, 0, g);
  return g;
}

function shoe(color, high) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    mesh(B(0.1, high ? 0.22 : 0.1, 0.1), color, s * 0.07, high ? 0.05 : 0, -0.04, g);
    mesh(B(0.1, 0.08, 0.2), color, s * 0.07, -0.03, 0.02, g);
    mesh(B(0.11, 0.02, 0.21), '#ffffff', s * 0.07, -0.07, 0.02, g);
  }
  return g;
}

function shockerModel() {
  const g = new THREE.Group();
  mesh(B(0.16, 0.26, 0.1), '#2b2b3a', 0, 0.05, 0, g);
  mesh(B(0.04, 0.08, 0.04), '#cfd8e0', -0.04, 0.22, 0, g);
  mesh(B(0.04, 0.08, 0.04), '#cfd8e0', 0.04, 0.22, 0, g);
  mesh(B(0.1, 0.06, 0.11), '#ffd23f', 0, 0.04, 0, g, { emissive: '#665500' });
  return g;
}

function gloves() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    mesh(B(0.12, 0.16, 0.06), '#ffcc22', s * 0.08, 0, 0, g);
    mesh(B(0.04, 0.08, 0.05), '#ffcc22', s * 0.08 + s * 0.07, 0.03, 0, g);
  }
  return g;
}

function springModel() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 4, 12), mat('#cfd8e0'));
    r.rotation.x = Math.PI / 2;
    r.position.y = -0.08 + i * 0.05;
    g.add(r);
  }
  mesh(B(0.3, 0.04, 0.3), '#e8263b', 0, 0.18, 0, g);
  return g;
}

function pieModel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.08, 14), '#d9a35a', 0, 0, 0, g);
  mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 14), '#fff6e8', 0, 0.06, 0, g);
  mesh(new THREE.SphereGeometry(0.04, 6, 4), '#e8263b', 0, 0.11, 0, g);
  return g;
}

function potionModel() {
  const g = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.13, 10, 8), '#9b5cf6', 0, 0, 0, g, { transparent: true, opacity: 0.85, emissive: '#3a1a66' });
  mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.1, 8), '#cfe7ff', 0, 0.15, 0, g);
  mesh(B(0.06, 0.04, 0.06), '#8a5a2b', 0, 0.21, 0, g);
  return g;
}

function bucketModel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.22, 12), '#3b8cff', 0, 0, 0, g);
  mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 12), '#9fe6ff', 0, 0.1, 0, g);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.012, 4, 12, Math.PI), mat('#cfd8e0'));
  handle.position.y = 0.11;
  g.add(handle);
  return g;
}

function ticklerModel() {
  const g = new THREE.Group();
  const quill = mesh(B(0.02, 0.4, 0.02), '#ffffff', 0, 0, 0, g);
  quill.rotation.z = 0.3;
  const vane = mesh(B(0.12, 0.3, 0.02), '#ff8fd8', 0.04, 0.08, 0, g);
  vane.rotation.z = 0.3;
  return g;
}

function stinkModel() {
  const g = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.12, 8, 6), '#5a7a2a', 0, 0, 0, g);
  for (let i = 0; i < 3; i++)
    mesh(new THREE.SphereGeometry(0.06, 6, 4), '#9ad04a', Math.cos(i * 2) * 0.12, 0.14 + i * 0.05, Math.sin(i * 2) * 0.12, g, {
      transparent: true,
      opacity: 0.7,
    });
  return g;
}

function bubbleModel() {
  const g = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.16, 12, 10), '#bfe6ff', 0, 0, 0, g, { transparent: true, opacity: 0.45, emissive: '#335577' });
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 4), '#8a5a2b', 0.2, -0.1, 0, g);
  return g;
}

function goggles() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 12), mat('#3b8cff'));
    lens.position.x = s * 0.08;
    g.add(lens);
  }
  mesh(B(0.32, 0.02, 0.02), '#222222', 0, 0, -0.02, g);
  return g;
}

function compass() {
  const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 14), '#ffcc22', 0, 0, 0, g);
  body.rotation.x = Math.PI / 2;
  const needle = mesh(B(0.03, 0.18, 0.02), '#e8263b', 0, 0, 0.03, g);
  needle.rotation.z = 0.5;
  return g;
}

function perfume() {
  const g = new THREE.Group();
  mesh(B(0.14, 0.16, 0.08), '#ff8fd8', 0, 0, 0, g, { transparent: true, opacity: 0.85 });
  mesh(B(0.05, 0.06, 0.05), '#ffcc22', 0, 0.11, 0, g);
  mesh(new THREE.SphereGeometry(0.04, 6, 4), '#e8263b', 0.06, 0.14, 0, g);
  return g;
}

function honeyBucketModel() {
  const g = bucketModel();
  g.children[0].material = mat('#c98a2a');
  g.children[1].material = mat('#f2a516', { emissive: '#553300' });
  return g;
}

function soapModel() {
  const g = new THREE.Group();
  mesh(B(0.26, 0.1, 0.16), '#bfe6ff', 0, 0, 0, g, { emissive: '#224466' });
  for (let i = 0; i < 3; i++)
    mesh(new THREE.SphereGeometry(0.04 + i * 0.01, 6, 4), '#ffffff', -0.08 + i * 0.08, 0.1 + i * 0.03, 0, g, {
      transparent: true,
      opacity: 0.8,
    });
  return g;
}

const ITEM_BUILDERS = {
  honeybucket: honeyBucketModel,
  soap: soapModel,
  spring: springModel,
  pie: pieModel,
  potion: potionModel,
  bucket: bucketModel,
  tickler: ticklerModel,
  stink: stinkModel,
  bubble: bubbleModel,
  goggles,
  compass,
  perfume,
  shocker: shockerModel,
  gloves,
  key: keyModel,
  map: mapModel,
  lantern: lanternModel,
  umbrella,
  scissors,
  sponge,
  sneakers: () => shoe('#3b8cff', false),
  boots: () => shoe('#ffcc22', true),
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
    case 'shocker':
      model = shockerModel();
      break;
    case 'spring':
    case 'pie':
    case 'potion':
    case 'bucket':
    case 'tickler':
    case 'stink':
    case 'bubble':
    case 'honeybucket':
    case 'soap':
      model = ITEM_BUILDERS[t.type]();
      model.position.y = 0.12;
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

// Furniture stands against the hedge at the side of its tile; `open` shows it searched bare.
export function buildFurniture(kind) {
  const g = new THREE.Group();
  const parts = {};
  if (kind === 'chest') {
    mesh(B(0.5, 0.3, 0.34), '#8a5a2b', 0, 0.15, 0, g);
    mesh(B(0.52, 0.04, 0.36), '#ffcc22', 0, 0.2, 0, g);
    const lid = new THREE.Group();
    lid.position.set(0, 0.3, -0.17);
    mesh(B(0.5, 0.1, 0.34), '#a06a33', 0, 0.05, 0.17, lid);
    mesh(B(0.08, 0.08, 0.04), '#ffcc22', 0, 0.02, 0.35, lid);
    g.add(lid);
    parts.lid = lid;
  } else if (kind === 'hay') {
    const stack = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat('#e8c34a'));
    stack.scale.y = 1.3;
    g.add(stack);
    for (let i = 0; i < 6; i++) {
      const straw = mesh(B(0.02, 0.18, 0.02), '#d4a72c', Math.cos(i) * 0.25, 0.3, Math.sin(i) * 0.25, g);
      straw.rotation.z = Math.cos(i * 2) * 0.6;
    }
    parts.lid = stack;
  } else if (kind === 'cupboard') {
    mesh(B(0.5, 0.8, 0.3), '#b07a3c', 0, 0.4, 0, g);
    const door = new THREE.Group();
    door.position.set(-0.24, 0, 0.16);
    mesh(B(0.48, 0.74, 0.03), '#c88a44', 0.24, 0.4, 0, door);
    mesh(B(0.04, 0.08, 0.04), '#ffcc22', 0.42, 0.42, 0.03, door);
    g.add(door);
    parts.door = door;
  } else if (kind === 'bed') {
    mesh(B(0.56, 0.18, 0.8), '#8a5a2b', 0, 0.12, 0, g);
    mesh(B(0.52, 0.1, 0.76), '#ffffff', 0, 0.24, 0, g);
    const blanket = mesh(B(0.54, 0.06, 0.5), '#6f7ce0', 0, 0.3, 0.12, g);
    const pillow = mesh(B(0.36, 0.08, 0.18), '#fff3d6', 0, 0.32, -0.26, g);
    mesh(B(0.56, 0.4, 0.06), '#a06a33', 0, 0.3, -0.4, g);
    parts.pillow = pillow;
    parts.blanket = blanket;
  } else if (kind === 'bookcase') {
    mesh(B(0.56, 0.9, 0.26), '#7a4a22', 0, 0.45, 0, g);
    const colors = ['#e8263b', '#3b8cff', '#4fd06b', '#ffd23f', '#8b5cf6', '#ff8a1f'];
    for (let shelf = 0; shelf < 3; shelf++) {
      for (let b = 0; b < 5; b++)
        mesh(B(0.08, 0.2, 0.18), colors[(b + shelf) % colors.length], -0.2 + b * 0.1, 0.18 + shelf * 0.28, 0.05, g);
    }
  } else if (kind === 'fridge') {
    mesh(B(0.48, 0.9, 0.4), '#e8eef4', 0, 0.45, 0, g);
    const door = new THREE.Group();
    door.position.set(-0.24, 0, 0.2);
    mesh(B(0.48, 0.86, 0.04), '#f8fbff', 0.24, 0.45, 0, door);
    mesh(B(0.04, 0.24, 0.05), '#9aa3ad', 0.42, 0.55, 0.03, door);
    g.add(door);
    parts.door = door;
  } else if (kind === 'painting') {
    const frame = new THREE.Group();
    frame.position.y = 0.55;
    mesh(B(0.5, 0.38, 0.04), '#c08a2a', 0, 0, 0, frame);
    mesh(B(0.42, 0.3, 0.05), '#8fd3ff', 0, 0, 0.005, frame);
    mesh(B(0.42, 0.12, 0.055), '#5ec24a', 0, -0.09, 0.006, frame);
    mesh(new THREE.SphereGeometry(0.05, 8, 6), '#ffd23f', 0.12, 0.08, 0.03, frame);
    g.add(frame);
    parts.frame = frame;
  } else if (kind === 'coatrack') {
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), '#7a4a22', 0, 0.45, 0, g);
    mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 10), '#7a4a22', 0, 0.02, 0, g);
    const coats = new THREE.Group();
    coats.position.y = 0.82;
    for (const [i, c] of ['#e8263b', '#3b8cff', '#ffd23f'].entries()) {
      const coat = mesh(B(0.18, 0.34, 0.1), c, 0, -0.18, 0, null);
      const hook = new THREE.Group();
      hook.rotation.y = (i / 3) * Math.PI * 2;
      coat.position.set(0, -0.18, 0.1);
      hook.add(coat);
      coats.add(hook);
    }
    g.add(coats);
    parts.coats = coats;
  } else {
    for (let i = 0; i < 4; i++) {
      const ring = mesh(
        new THREE.CylinderGeometry(0.22 - i * 0.04, 0.24 - i * 0.04, 0.12, 12),
        i % 2 ? '#e8a52a' : '#f4c24a',
        0,
        0.06 + i * 0.12,
        0,
        g,
      );
      ring.userData.ring = true;
    }
    mesh(B(0.08, 0.05, 0.02), '#2b1a0a', 0, 0.08, 0.23, g);
  }
  g.userData = { kind, parts };
  return g;
}

// Decor that only furnishes a room; nothing in it can be searched.
export function buildDecor(kind) {
  const g = new THREE.Group();
  if (kind === 'rug') {
    mesh(B(1.6, 0.02, 1.1), '#d94f6a', 0, 0.01, 0, g);
    mesh(B(1.3, 0.025, 0.8), '#f4c24a', 0, 0.012, 0, g);
  } else if (kind === 'table') {
    mesh(B(0.7, 0.05, 0.5), '#a06a33', 0, 0.4, 0, g);
    for (const [x, z] of [
      [-0.3, -0.2],
      [0.3, -0.2],
      [-0.3, 0.2],
      [0.3, 0.2],
    ]) {
      mesh(B(0.05, 0.4, 0.05), '#7a4a22', x, 0.2, z, g);
    }
    mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.1, 8), '#ffffff', 0.1, 0.48, 0, g);
  } else if (kind === 'armchair') {
    mesh(B(0.5, 0.22, 0.5), '#5b3fc4', 0, 0.16, 0, g);
    mesh(B(0.5, 0.4, 0.12), '#5b3fc4', 0, 0.35, -0.2, g);
    for (const s of [-1, 1]) mesh(B(0.1, 0.18, 0.5), '#4a30a8', s * 0.22, 0.32, 0, g);
  } else if (kind === 'flowers') {
    const colors = ['#ff4d5e', '#ffd23f', '#ff8fd8', '#9fe6ff'];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.15 + (i % 3) * 0.18;
      mesh(B(0.02, 0.2, 0.02), '#3fae4a', Math.cos(a) * r, 0.1, Math.sin(a) * r, g);
      mesh(new THREE.SphereGeometry(0.06, 6, 4), colors[i % colors.length], Math.cos(a) * r, 0.22, Math.sin(a) * r, g);
    }
  } else if (kind === 'crates') {
    mesh(B(0.36, 0.36, 0.36), '#b88a4a', 0, 0.18, 0, g);
    mesh(B(0.3, 0.3, 0.3), '#a07a3c', 0.36, 0.15, 0.06, g);
    mesh(B(0.26, 0.26, 0.26), '#c89a5a', 0.1, 0.49, 0.02, g);
  }
  return g;
}

// A cartoon X-ray: the bones that flash through a zapped bear, in the bear's head units.
export function skeleton() {
  const g = new THREE.Group();
  const bone = (w, h, d, x, y, z) => mesh(B(w, h, d), '#f4f8ff', x, y, z, g, { emissive: '#8899aa' });
  bone(0.7, 0.6, 0.6, 0, 1.62, 0);
  for (const s of [-1, 1]) bone(0.16, 0.16, 0.05, s * 0.2, 1.68, 0.31);
  bone(0.12, 0.8, 0.12, 0, 0.8, 0);
  for (let i = 0; i < 4; i++) bone(0.6, 0.06, 0.4, 0, 0.6 + i * 0.15, 0);
  for (const s of [-1, 1]) {
    bone(0.08, 0.55, 0.08, s * 0.5, 0.82, 0);
    bone(0.1, 0.4, 0.1, s * 0.2, 0.18, 0);
  }
  return g;
}

// A mole that pops up beside a pit to laugh at whoever fell in.
export function mole() {
  const g = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.18, 10, 8), '#6b4a3a', 0, 0, 0, g);
  mesh(new THREE.SphereGeometry(0.05, 6, 4), '#ff8fb7', 0, 0.02, 0.17, g);
  for (const s of [-1, 1]) mesh(B(0.04, 0.05, 0.02), '#111111', s * 0.07, 0.08, 0.15, g);
  for (const s of [-1, 1]) mesh(B(0.08, 0.04, 0.1), '#f4c2a0', s * 0.14, -0.08, 0.1, g);
  return g;
}

export function flies() {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    mesh(B(0.05, 0.04, 0.05), '#111111', 0, 0, 0, f);
    mesh(B(0.07, 0.01, 0.03), '#ffffff', 0, 0.025, 0, f, { transparent: true, opacity: 0.7 });
    g.add(f);
  }
  return g;
}

export { netCage, leafPile };
