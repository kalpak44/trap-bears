import * as THREE from 'three';
import { buildBear, animateBear, mat } from './bear.js';
import { stars } from './props.js';
import { PLAYER } from '../../shared/constants.js';

// The bonk fight: a sunny side-view arena, your bear always on the left.
export class FightScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#8fd3ff');
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    this.camera.position.set(0, 1.6, 6.2);
    this.camera.lookAt(0, 1.1, 0);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#5c9c3a', 1.4));
    const sun = new THREE.DirectionalLight('#fff4d6', 1.2);
    sun.position.set(3, 6, 5);
    this.scene.add(sun);

    const ground = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.4, 24), mat('#6fd04f'));
    ground.position.y = -0.2;
    this.scene.add(ground);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.08, 6, 32), mat('#ffffff'));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.02;
    this.scene.add(ring);
    for (let i = 0; i < 6; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.5 + j * 0.1, 8, 6), mat('#ffffff'));
        puff.position.x = j * 0.6;
        cloud.add(puff);
      }
      cloud.position.set(-8 + i * 3.4, 3.2 + (i % 2) * 0.8, -6);
      this.scene.add(cloud);
    }
    for (let i = 0; i < 8; i++) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), mat('#8a5a2b'));
      trunk.position.y = 0.5;
      tree.add(trunk);
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1, 1.1), mat('#3fae4a'));
      top.position.y = 1.4;
      tree.add(top);
      tree.position.set(-7 + i * 2, 0, -4 - (i % 3));
      this.scene.add(tree);
    }
    this.left = null;
    this.right = null;
    this.pops = document.getElementById('f-pops');
  }

  start(meLook, foeLook, meName, foeName, iAmA) {
    for (const b of [this.left, this.right]) if (b) this.scene.remove(b.root);
    // The server's fighter `a` starts on the left; a `b` player sees the duel mirrored,
    // so your own bear always begins on the left.
    this.mirror = iAmA ? 1 : -1;
    this.left = this.fighter(meLook, -1);
    this.right = this.fighter(foeLook, 1);
    document.getElementById('f-name-a').textContent = meName;
    document.getElementById('f-name-b').textContent = foeName;
    this.banner('БОЙ!', 1200);
  }

  banner(text, ms) {
    const banner = document.getElementById('f-banner');
    banner.textContent = text;
    banner.style.display = '';
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => (banner.style.display = 'none'), ms);
  }

  fighter(look, side) {
    const root = new THREE.Group();
    const bear = buildBear(look);
    bear.scale.setScalar(0.75);
    root.add(bear);
    root.position.x = side * 1.5;
    const s = stars();
    s.position.y = 1.9;
    s.visible = false;
    root.add(s);
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 12, 8),
      new THREE.MeshBasicMaterial({ color: '#9fe6ff', transparent: true, opacity: 0.3 }),
    );
    shield.position.y = 0.9;
    shield.visible = false;
    root.add(shield);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 16),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    this.scene.add(shadow);
    this.scene.add(root);
    return { root, bear, stars: s, shield, shadow, side, lastX: root.position.x, speed: 0 };
  }

  onEvent(e, myId) {
    if (!this.left) return;
    const mine = (id) => id === myId;
    if (e.kind === 'hit') {
      const victim = mine(e.to) ? this.left : this.right;
      const word = e.crit ? 'СУПЕР!' : e.move === 'airkick' ? 'ВЖУХ!' : e.move === 'kick' ? 'БУМ!' : 'БАЦ!';
      this.pop(e.club ? `${word} 🏏` : word, victim, e.crit ? 'crit' : '');
    } else if (e.kind === 'blocked') {
      this.pop('БЛОК!', mine(e.by) ? this.left : this.right, 'block');
    }
  }

  pop(text, who, cls) {
    const v = who.root.position.clone();
    v.y += 1.8;
    v.project(this.camera);
    const el = document.createElement('div');
    el.className = `pow ${cls}`;
    el.textContent = text;
    el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`;
    this.pops.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  update(now, dt, fight, myId, players) {
    const foeId = fight.a === myId ? fight.b : fight.a;
    const t = now / 1000;
    const k = 1 - Math.pow(0.0001, dt);
    for (const [f, id] of [
      [this.left, myId],
      [this.right, foeId],
    ]) {
      const s = fight.s[id];
      if (!s) continue;
      const x = s.x * this.mirror;
      f.root.position.x += (x - f.root.position.x) * k;
      f.root.position.y += (s.y - f.root.position.y) * k;
      f.shadow.position.x = f.root.position.x;
      f.shadow.scale.setScalar(1 - Math.min(0.6, f.root.position.y * 0.3));
      const moved = Math.abs(f.root.position.x - f.lastX) / Math.max(dt, 1e-3);
      f.lastX = f.root.position.x;
      f.speed += (Math.min(1, moved / 2.6) - f.speed) * 0.3;
      f.bear.rotation.y = s.face * this.mirror > 0 ? Math.PI / 2 : -Math.PI / 2;

      let mode = 'walk';
      if (s.st) mode = 'hurt';
      else if (s.act === 'punch') mode = s.at < 110 ? 'windup' : 'punch';
      else if (s.act === 'kick') mode = s.at < 150 ? 'crouch' : 'kick';
      else if (s.act === 'airkick') mode = 'airkick';
      else if (s.bl) mode = 'block';
      else if (s.cr) mode = 'crouch';
      animateBear(f.bear, t, mode === 'walk' ? Math.max(0.15, f.speed) : 0, mode);
      f.bear.scale.y = 0.75 * (s.cr ? 0.72 : 1);
      f.stars.visible = s.st;
      for (const [i, st] of f.stars.children.entries()) {
        const a = t * 5 + (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
      }
      f.shield.visible = s.bl;
    }
    const hp = (id) => Math.max(0, (players.find((p) => p.id === id)?.hp ?? 0) / PLAYER.maxHp) * 100;
    document.getElementById('f-hp-a').style.width = `${hp(myId)}%`;
    document.getElementById('f-hp-b').style.width = `${hp(foeId)}%`;
    document.getElementById('f-timer').textContent = Math.ceil(fight.left / 1000);
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 75 : 42;
    this.camera.updateProjectionMatrix();
  }
}
