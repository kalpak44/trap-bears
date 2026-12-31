import * as THREE from 'three';
import { LOOK_OPTIONS } from '../../shared/looks.js';

// Built from boxes in "head units" (the head is about one unit wide) and scaled down by
// the caller. The bear faces +Z; parts that animate are returned by name.

const geoCache = new Map();
function box(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}

const matCache = new Map();
export function mat(color, extra = {}) {
  const key = `${color}|${JSON.stringify(extra)}`;
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...extra }));
  return matCache.get(key);
}

function part(geo, color, x, y, z, parent) {
  const m = new THREE.Mesh(geo, typeof color === 'string' || typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = false;
  parent.add(m);
  return m;
}

function stripes(a, b) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const g = c.getContext('2d');
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 ? b : a;
    g.fillRect(0, i * 4, 16, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map: t });
}
let stripeMat;

export function buildBear(look) {
  const fur = LOOK_OPTIONS.fur.find((f) => f.id === look.fur) ?? LOOK_OPTIONS.fur[0];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const furC = fur.color;
  const bellyC = fur.belly;
  const dark = look.fur === 'panda' ? '#2b2b2b' : furC;

  // Legs and feet, pivoting at the hip.
  const legs = [-0.22, 0.22].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.36, 0);
    body.add(pivot);
    part(box(0.3, 0.36, 0.32), dark, 0, -0.18, 0, pivot);
    part(box(0.32, 0.1, 0.4), bellyC, 0, -0.33, 0.05, pivot);
    return pivot;
  });

  const torso = part(box(0.86, 0.8, 0.66), furC, 0, 0.76, 0, body);
  part(box(0.56, 0.56, 0.04), bellyC, 0, 0.72, 0.34, body);

  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.54, 1.08, 0);
    body.add(pivot);
    part(box(0.22, 0.56, 0.26), dark, 0, -0.26, 0, pivot);
    return pivot;
  });

  const head = new THREE.Group();
  head.position.set(0, 1.62, 0.02);
  body.add(head);
  part(box(1.0, 0.86, 0.86), furC, 0, 0, 0, head);
  // Round ears set wide, rosy cheeks and a heart-tipped nose make it our own bear.
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 12), mat(dark));
    ear.rotation.x = Math.PI / 2;
    ear.position.set(s * 0.46, 0.46, -0.08);
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.15, 10), mat('#f7b3c2'));
    inner.rotation.x = Math.PI / 2;
    inner.position.set(s * 0.46, 0.46, -0.07);
    head.add(inner);
    part(box(0.16, 0.08, 0.02), '#ff9fb2', s * 0.32, -0.12, 0.44, head);
  }
  part(box(0.44, 0.28, 0.2), bellyC, 0, -0.18, 0.5, head);
  part(box(0.16, 0.1, 0.06), '#3a1f1f', 0, -0.1, 0.62, head);

  const eyes = new THREE.Group();
  head.add(eyes);
  buildEyes(look.eyes, eyes);

  const hat = new THREE.Group();
  hat.position.y = 0.43;
  head.add(hat);
  const hatParts = buildHat(look.hat, hat);

  buildOutfit(look.outfit, body, torso);
  const extraParts = buildExtra(look.extra, body);

  root.userData = { body, legs, arms, head, hat, propeller: hatParts.propeller, cape: extraParts.cape };
  return root;
}

function buildEyes(kind, g) {
  const black = '#1b1020';
  if (kind === 'sleepy') {
    for (const s of [-1, 1]) part(box(0.18, 0.04, 0.02), black, s * 0.22, 0.08, 0.44, g);
    return;
  }
  if (kind !== 'patch') for (const s of [-1, 1]) part(box(0.1, 0.16, 0.02), black, s * 0.22, 0.08, 0.44, g);
  if (kind === 'sunglasses') {
    for (const s of [-1, 1]) part(box(0.28, 0.18, 0.03), '#111', s * 0.22, 0.08, 0.46, g);
    part(box(0.2, 0.04, 0.03), '#111', 0, 0.12, 0.46, g);
  } else if (kind === 'round') {
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 6, 16), mat('#c0832c'));
      ring.position.set(s * 0.22, 0.08, 0.46);
      g.add(ring);
    }
  } else if (kind === 'star') {
    for (const s of [-1, 1]) {
      const star = new THREE.Mesh(starGeometry(0.17, 0.08), mat('#ff4fb0'));
      star.position.set(s * 0.22, 0.08, 0.46);
      g.add(star);
    }
  } else if (kind === 'patch') {
    part(box(0.1, 0.16, 0.02), black, 0.22, 0.08, 0.44, g);
    part(box(0.24, 0.22, 0.03), '#111', -0.22, 0.08, 0.46, g);
    part(box(1.02, 0.04, 0.03), '#111', 0, 0.2, 0.45, g).rotation.z = -0.25;
  }
}

function starGeometry(r, inner) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rr = i % 2 ? inner : r;
    if (i === 0) s.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else s.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false });
}

function buildHat(kind, g) {
  const out = {};
  switch (kind) {
    case 'party': {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.6, 12), mat('#ff5fa2'));
      cone.position.y = 0.3;
      g.add(cone);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mat('#ffe14d'));
      ball.position.y = 0.62;
      g.add(ball);
      break;
    }
    case 'crown': {
      part(box(0.7, 0.2, 0.6), '#ffcc22', 0, 0.1, 0, g);
      for (const [x, z] of [
        [-0.28, 0],
        [0, 0.22],
        [0.28, 0],
        [0, -0.22],
      ]) {
        part(box(0.12, 0.18, 0.12), '#ffcc22', x, 0.28, z, g);
      }
      part(box(0.1, 0.1, 0.04), '#ff3355', 0, 0.12, 0.31, g);
      break;
    }
    case 'chef':
      part(box(0.66, 0.14, 0.6), '#ffffff', 0, 0.07, 0, g);
      part(box(0.74, 0.46, 0.66), '#ffffff', 0, 0.36, 0, g);
      break;
    case 'propeller': {
      part(box(0.8, 0.2, 0.74), '#3b8cff', 0, 0.08, 0, g);
      part(box(0.04, 0.2, 0.04), '#999', 0, 0.28, 0, g);
      const prop = new THREE.Group();
      prop.position.y = 0.38;
      part(box(0.8, 0.03, 0.12), '#ff4d5e', 0, 0, 0, prop);
      part(box(0.12, 0.03, 0.8), '#ffd23f', 0, 0, 0, prop);
      g.add(prop);
      out.propeller = prop;
      break;
    }
    case 'viking': {
      part(box(0.86, 0.26, 0.8), '#9aa3ad', 0, 0.1, 0, g);
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.4, 8), mat('#fff3d6'));
        horn.position.set(s * 0.5, 0.25, 0);
        horn.rotation.z = -s * 0.7;
        g.add(horn);
      }
      break;
    }
    case 'flower': {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        part(box(0.14, 0.06, 0.14), '#ffef5a', Math.cos(a) * 0.14 + 0.24, 0.05, Math.sin(a) * 0.14, g);
      }
      part(box(0.12, 0.08, 0.12), '#e0782a', 0.24, 0.07, 0, g);
      break;
    }
    case 'wizard': {
      part(box(0.9, 0.06, 0.9), '#5b3fc4', 0, 0.03, 0, g);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.8, 4), mat('#5b3fc4'));
      cone.position.y = 0.44;
      cone.rotation.y = Math.PI / 4;
      g.add(cone);
      const star = new THREE.Mesh(starGeometry(0.1, 0.05), mat('#ffd23f'));
      star.position.set(0, 0.4, 0.2);
      g.add(star);
      break;
    }
    case 'beanie':
      part(box(0.9, 0.3, 0.84), '#2fbf8a', 0, 0.1, 0, g);
      part(box(0.94, 0.1, 0.88), '#ffffff', 0, -0.02, 0, g);
      part(box(0.18, 0.18, 0.18), '#ffffff', 0, 0.32, 0, g);
      break;
    default:
      break;
  }
  return out;
}

function buildOutfit(kind, body, torso) {
  const shirt = (color) => part(box(0.9, 0.5, 0.7), color, 0, 0.92, 0, body);
  switch (kind) {
    case 'tee':
      shirt('#ff4d5e');
      break;
    case 'stripes':
      stripeMat ??= stripes('#ffffff', '#2a52be');
      shirt(stripeMat);
      break;
    case 'overalls':
      part(box(0.9, 0.42, 0.7), '#3b6fd6', 0, 0.55, 0, body);
      part(box(0.5, 0.3, 0.02), '#3b6fd6', 0, 0.86, 0.35, body);
      for (const s of [-1, 1]) part(box(0.1, 0.42, 0.72), '#3b6fd6', s * 0.24, 0.96, 0, body);
      break;
    case 'tutu': {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.75, 0.22, 10), mat('#ff9fd8'));
      skirt.position.y = 0.48;
      body.add(skirt);
      break;
    }
    case 'hoodie':
      part(box(0.92, 0.62, 0.72), '#ff9a2e', 0, 0.86, 0, body);
      part(box(0.7, 0.3, 0.2), '#ff9a2e', 0, 1.22, -0.36, body);
      break;
    case 'tux':
      part(box(0.9, 0.62, 0.7), '#1d1d2a', 0, 0.86, 0, body);
      part(box(0.26, 0.5, 0.02), '#ffffff', 0, 0.86, 0.36, body);
      part(box(0.26, 0.1, 0.05), '#ff2a4a', 0, 1.1, 0.38, body);
      break;
    default:
      break;
  }
  return torso;
}

function buildExtra(kind, body) {
  const out = {};
  switch (kind) {
    case 'scarf':
      part(box(0.92, 0.14, 0.72), '#e53950', 0, 1.2, 0, body);
      part(box(0.14, 0.4, 0.06), '#e53950', 0.24, 1.0, 0.37, body);
      break;
    case 'bowtie':
      for (const s of [-1, 1]) part(box(0.16, 0.14, 0.05), '#ffd23f', s * 0.1, 1.12, 0.36, body);
      part(box(0.06, 0.08, 0.06), '#e0a000', 0, 1.12, 0.37, body);
      break;
    case 'cape': {
      const cape = new THREE.Group();
      cape.position.set(0, 1.18, -0.34);
      const cloth = part(box(0.84, 0.9, 0.04), mat('#d7263d', { side: THREE.DoubleSide }), 0, -0.45, 0, cape);
      cloth.rotation.x = 0.1;
      body.add(cape);
      out.cape = cape;
      break;
    }
    case 'backpack':
      part(box(0.6, 0.6, 0.3), '#ffb627', 0, 0.82, -0.46, body);
      part(box(0.4, 0.2, 0.06), '#e08900', 0, 0.7, -0.62, body);
      break;
    case 'medal': {
      part(box(0.06, 0.24, 0.02), '#3b8cff', 0, 1.02, 0.36, body);
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12), mat('#ffcc22'));
      coin.rotation.x = Math.PI / 2;
      coin.position.set(0, 0.86, 0.38);
      body.add(coin);
      break;
    }
    default:
      break;
  }
  return out;
}

// t is seconds; speed is 0..1 of a full run.
export function animateBear(bear, t, speed, mode = 'walk') {
  const u = bear.userData;
  const swing = Math.sin(t * 12) * 0.7 * speed;
  u.legs[0].rotation.x = swing;
  u.legs[1].rotation.x = -swing;
  u.arms[0].rotation.x = -swing;
  u.arms[1].rotation.x = swing;
  u.arms[0].rotation.z = 0;
  u.arms[1].rotation.z = 0;
  u.body.position.y = Math.abs(Math.sin(t * 12)) * 0.08 * speed;
  u.body.rotation.z = 0;
  u.body.rotation.x = 0;
  u.head.rotation.z = 0;
  u.head.rotation.y = 0;
  for (const limb of [...u.arms, ...u.legs]) limb.scale.set(1, 1, 1);
  if (u.propeller) u.propeller.rotation.y = t * (6 + speed * 20);
  if (u.cape) u.cape.rotation.x = 0.15 + speed * 0.6 + Math.sin(t * 9) * 0.08;

  if (mode === 'orb' || mode === 'ice') {
    u.arms[0].rotation.x = mode === 'orb' ? -1.6 : -1.16;
    u.arms[1].rotation.x = -1.75;
    u.arms[0].rotation.z = mode === 'orb' ? 0.28 : -0.75;
    u.arms[1].rotation.z = mode === 'orb' ? -0.28 : 0.75;
    u.body.rotation.x = mode === 'orb' ? 0.28 : 0.15;
    u.legs[0].rotation.x = -0.29;
    u.legs[1].rotation.x = 0.22;
  } else if (mode === 'icebound') {
    u.arms[0].rotation.z = -0.95;
    u.arms[1].rotation.z = 0.95;
    u.arms[0].rotation.x = -0.48;
    u.arms[1].rotation.x = -0.48;
    u.body.rotation.x = -0.1;
  } else if (mode === 'stance') {
    u.arms[0].rotation.x = -0.85 + Math.sin(t * 9) * 0.11;
    u.arms[1].rotation.x = -1.05 - Math.sin(t * 9) * 0.11;
    u.body.position.y = Math.sin(t * 9) * 0.03;
    u.body.rotation.x = 0.12;
  } else if (mode === 'jump' || mode === 'retreat') {
    u.legs[0].rotation.x = -0.65;
    u.legs[1].rotation.x = mode === 'jump' ? -1.1 : 0.5;
    u.arms[0].rotation.x = -1.45;
    u.arms[1].rotation.x = -0.95;
    u.body.rotation.x = -0.35;
  } else if (mode === 'panic') {
    u.arms[0].rotation.z = -2.6 + Math.sin(t * 20) * 0.3;
    u.arms[1].rotation.z = 2.6 - Math.sin(t * 20) * 0.3;
    u.head.rotation.z = Math.sin(t * 10) * 0.15;
  } else if (mode === 'cackle') {
    const laugh = Math.sin(t * 21);
    u.arms[0].rotation.x = -1.65 + laugh * 0.16;
    u.arms[1].rotation.x = -1.65 - laugh * 0.16;
    u.body.position.y = Math.abs(laugh) * 0.1;
    u.body.rotation.x = -0.3 + laugh * 0.12;
    u.head.rotation.z = laugh * 0.11;
  } else if (mode === 'angry') {
    const stomp = Math.sin(t * 19);
    u.legs[0].rotation.x = Math.min(0, stomp) * 0.65;
    u.legs[1].rotation.x = -Math.max(0, stomp) * 0.65;
    u.arms[0].rotation.x = -1.65 + stomp * 0.35;
    u.arms[1].rotation.x = -1.65 - stomp * 0.35;
    u.arms[0].rotation.z = -0.38;
    u.arms[1].rotation.z = 0.38;
    u.body.rotation.x = 0.25;
    u.head.rotation.z = stomp * 0.1;
  } else if (mode === 'wiggle') {
    u.body.rotation.z = Math.sin(t * 14) * 0.15;
    u.arms[0].rotation.z = -1.2;
    u.arms[1].rotation.z = 1.2;
  } else if (mode === 'dance') {
    u.body.position.y = Math.abs(Math.sin(t * 8)) * 0.25;
    u.arms[0].rotation.z = -2.4 + Math.sin(t * 8) * 0.5;
    u.arms[1].rotation.z = 2.4 + Math.sin(t * 8) * 0.5;
    u.body.rotation.z = Math.sin(t * 4) * 0.15;
  } else if (mode === 'windup') {
    u.arms[1].rotation.x = -2.2;
  } else if (mode === 'punch') {
    u.arms[1].rotation.x = -1.57;
    // The paw swells like a boxing glove for the length of the punch.
    u.arms[1].scale.set(1.7, 1.35, 1.7);
    u.body.rotation.z = 0;
  } else if (mode === 'kick') {
    u.legs[1].rotation.x = -1.5;
    u.legs[1].scale.set(1.2, 1.8, 1.2);
    u.legs[0].rotation.x = 0.2;
    u.body.rotation.x = -0.25;
    u.arms[0].rotation.z = -0.8;
    u.arms[1].rotation.z = 0.8;
  } else if (mode === 'airkick') {
    u.legs[0].rotation.x = -1.3;
    u.legs[1].rotation.x = -1.6;
    u.legs[1].scale.set(1.2, 1.7, 1.2);
    u.body.rotation.x = -0.45;
    u.arms[0].rotation.z = -1.6;
    u.arms[1].rotation.z = 1.6;
  } else if (mode === 'crouch') {
    u.legs[0].rotation.x = -0.9;
    u.legs[1].rotation.x = -0.9;
    u.body.rotation.x = 0.35;
    u.arms[0].rotation.x = -1.0;
    u.arms[1].rotation.x = -1.0;
  } else if (mode === 'hurt') {
    u.body.rotation.x = -0.45;
    u.head.rotation.z = Math.sin(t * 25) * 0.2;
    u.arms[0].rotation.z = -1.0;
    u.arms[1].rotation.z = 1.0;
  } else if (mode === 'uppercut') {
    u.arms[1].rotation.x = -3;
    u.arms[1].scale.set(1.7, 1.35, 1.7);
    u.body.position.y = 0.15;
    u.body.rotation.x = -0.3;
  } else if (mode === 'flop') {
    u.arms[0].rotation.z = -2.4;
    u.arms[1].rotation.z = 2.4;
    u.legs[0].rotation.x = 0.8;
    u.legs[1].rotation.x = 0.8;
  } else if (mode === 'tackle') {
    u.body.rotation.x = 0.6;
    u.arms[0].rotation.x = -1.2;
    u.arms[1].rotation.x = -1.2;
    u.legs[0].rotation.x = Math.sin(t * 30) * 0.8;
    u.legs[1].rotation.x = -Math.sin(t * 30) * 0.8;
  } else if (mode === 'flex') {
    u.arms[0].rotation.z = -1.6;
    u.arms[1].rotation.z = 1.6;
    u.arms[0].rotation.x = -0.9 + Math.sin(t * 8) * 0.25;
    u.arms[1].rotation.x = -0.9 - Math.sin(t * 8) * 0.25;
    u.body.position.y = Math.abs(Math.sin(t * 4)) * 0.06;
  } else if (mode === 'wave') {
    u.arms[1].rotation.z = 2.6 + Math.sin(t * 14) * 0.4;
    u.head.rotation.z = Math.sin(t * 7) * 0.15;
  } else if (mode === 'scratch') {
    u.arms[0].rotation.x = -0.6;
    u.arms[0].rotation.z = 0.5 + Math.sin(t * 18) * 0.2;
    u.head.rotation.z = 0.25;
    u.body.rotation.z = Math.sin(t * 3) * 0.05;
  } else if (mode === 'dizzy') {
    u.head.rotation.y = Math.sin(t * 9) * 0.6;
    u.body.rotation.z = Math.sin(t * 5) * 0.25;
    u.arms[0].rotation.z = -0.9 + Math.sin(t * 6) * 0.4;
    u.arms[1].rotation.z = 0.9 + Math.cos(t * 6) * 0.4;
  } else if (mode === 'eww') {
    // Arms held out wide, shaking the honey off in disgust.
    u.arms[0].rotation.z = -1.3 + Math.sin(t * 30) * 0.2;
    u.arms[1].rotation.z = 1.3 - Math.sin(t * 30) * 0.2;
    u.head.rotation.y = Math.sin(t * 12) * 0.4;
    u.body.rotation.x = -0.15;
  } else if (mode === 'skate') {
    // Windmilling arms, leaning back, feet skidding apart.
    u.arms[0].rotation.x = t * 18;
    u.arms[1].rotation.x = t * 18 + Math.PI;
    u.body.rotation.x = -0.35;
    u.legs[0].rotation.z = -0.35;
    u.legs[1].rotation.z = 0.35;
  } else if (mode === 'nose') {
    u.arms[1].rotation.x = -2.4;
    u.arms[1].rotation.z = 0.5;
    u.head.rotation.z = Math.sin(t * 6) * 0.2;
    u.body.rotation.x = -0.15;
  } else if (mode === 'peek') {
    u.arms[0].rotation.x = -2.6;
    u.arms[1].rotation.x = -2.6;
    u.head.rotation.z = Math.sin(t * 5) * 0.25;
    u.body.position.y = 0.05 + Math.abs(Math.sin(t * 4)) * 0.05;
  } else if (mode === 'dig') {
    const chop = Math.sin(t * 18);
    u.arms[0].rotation.x = -1.2 + chop * 0.9;
    u.arms[1].rotation.x = -1.2 + chop * 0.9;
    u.body.rotation.x = 0.25 + chop * 0.1;
  } else if (mode === 'toss') {
    u.arms[1].rotation.x = -2.8 + Math.min(1, (t % 0.8) / 0.4) * 2.2;
    u.arms[0].rotation.z = -0.6;
  } else if (mode === 'pour') {
    u.arms[0].rotation.x = -1.5;
    u.arms[1].rotation.x = -1.5;
    u.head.rotation.z = Math.sin(t * 6) * 0.1;
    u.body.rotation.x = 0.3;
  } else if (mode === 'block') {
    u.arms[0].rotation.x = -1.4;
    u.arms[1].rotation.x = -1.4;
    u.arms[0].rotation.z = 0.5;
    u.arms[1].rotation.z = -0.5;
  }
}
