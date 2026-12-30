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

  start(meLook, foeLook, meName, foeName) {
    for (const b of [this.left, this.right]) if (b) this.scene.remove(b.root);
    this.left = this.fighter(meLook, -1);
    this.right = this.fighter(foeLook, 1);
    document.getElementById('f-name-a').textContent = meName;
    document.getElementById('f-name-b').textContent = foeName;
    const banner = document.getElementById('f-banner');
    banner.textContent = 'БОЙ!';
    banner.style.display = '';
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => (banner.style.display = 'none'), 1200);
  }

  fighter(look, side) {
    const root = new THREE.Group();
    const bear = buildBear(look);
    bear.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    bear.scale.setScalar(0.75);
    root.add(bear);
    root.position.x = side * 1.1;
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
    this.scene.add(root);
    return { root, bear, stars: s, shield, side, lunge: 0, recoil: 0 };
  }

  onEvent(e, myId) {
    if (!this.left) return;
    const mine = (id) => id === myId;
    if (e.kind === 'hit') {
      const attacker = mine(e.by) ? this.left : this.right;
      const victim = mine(e.to) ? this.left : this.right;
      attacker.lunge = 1;
      victim.recoil = 1;
      this.pop(e.crit ? 'СУПЕР БАЦ!' : e.club ? 'БУМ!' : 'БАЦ!', victim, e.crit ? 'crit' : '');
    } else if (e.kind === 'blocked') {
      const blocker = mine(e.by) ? this.left : this.right;
      (mine(e.to) ? this.left : this.right).lunge = 0.6;
      this.pop('БЛОК!', blocker, 'block');
    } else if (e.kind === 'guardbreak') {
      this.pop('Ой, руки устали!', mine(e.id) ? this.left : this.right, '');
    }
  }

  pop(text, who, cls) {
    const el = document.createElement('div');
    el.className = `pow ${cls}`;
    el.textContent = text;
    el.style.left = who.side < 0 ? '32%' : '68%';
    el.style.top = '42%';
    this.pops.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  update(now, dt, fight, myId, players) {
    const foeId = fight.a === myId ? fight.b : fight.a;
    const t = now / 1000;
    for (const [f, id] of [
      [this.left, myId],
      [this.right, foeId],
    ]) {
      const s = fight.s[id] ?? {};
      let mode = 'walk';
      if (s.block) mode = 'block';
      else if (s.wind) mode = 'windup';
      else if (f.lunge > 0.3) mode = 'punch';
      animateBear(f.bear, t, 0.25, mode);
      f.bear.userData.body.position.y = Math.abs(Math.sin(t * 6)) * 0.08;
      f.lunge = Math.max(0, f.lunge - dt * 3);
      f.recoil = Math.max(0, f.recoil - dt * 3);
      f.root.position.x = f.side * (1.1 - f.lunge * 0.5 + f.recoil * 0.6);
      f.root.rotation.z = f.side * f.recoil * 0.3;
      f.stars.visible = s.stun || s.broken;
      for (const [i, st] of f.stars.children.entries()) {
        const a = t * 5 + (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
      }
      f.shield.visible = Boolean(s.block);
    }
    const hp = (id) => Math.max(0, (players.find((p) => p.id === id)?.hp ?? 0) / PLAYER.maxHp) * 100;
    document.getElementById('f-hp-a').style.width = `${hp(myId)}%`;
    document.getElementById('f-hp-b').style.width = `${hp(foeId)}%`;
    document.getElementById('f-timer').textContent = Math.ceil(fight.left / 1000);
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 70 : 40;
    this.camera.updateProjectionMatrix();
  }
}
