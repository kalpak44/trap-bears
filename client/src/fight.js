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
    this.startedAt = performance.now();
    this.ending = null;
    this.shake = 0;
    this.slowUntil = 0;
    for (const b of this.bits ?? []) this.scene.remove(b.m);
    this.bits = [];
    this.left = this.fighter(meLook, -1);
    this.right = this.fighter(foeLook, 1);
    document.getElementById('f-name-a').textContent = meName;
    document.getElementById('f-name-b').textContent = foeName;
    this.banner('БОЙ!', 1200);
  }

  banner(text, ms, cls = '') {
    const banner = document.getElementById('f-banner');
    banner.className = `f-banner ${cls}`;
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
    return { root, bear, stars: s, shield, shadow, side, lastX: root.position.x, speed: 0, idleSince: performance.now() };
  }

  // Hits squash the victim like jelly, shake the camera and spray stars (feathers for a
  // pillow club). A big hit launches the bear, and a super one also slows time and flashes.
  onEvent(e, myId) {
    if (!this.left) return;
    const mine = (id) => id === myId;
    if (e.kind === 'hit') {
      const victim = mine(e.to) ? this.left : this.right;
      const attacker = mine(e.by) ? this.left : this.right;
      const word = e.crit
        ? 'СУПЕР!'
        : e.move === 'airkick'
          ? 'ВЖУХ!'
          : e.move === 'kick'
            ? 'БУМ!'
            : pick(['БАЦ!', 'ХРЯСЬ!', 'ТЮК!', 'БДЫЩ!']);
      this.pop(e.club ? `${word} 🏏` : word, victim, e.crit ? 'crit' : '');
      if (e.combo) {
        this.banner(`${e.combo.toUpperCase()}!`, 1100, 'combo');
        this.shake = Math.max(this.shake ?? 0, 0.3);
        this.spray(victim, 'stars', 16);
        victim.launch = 1;
        this.onCombo?.();
      }
      victim.squash = 1;
      victim.idleSince = performance.now();
      attacker.idleSince = performance.now();
      this.shake = Math.max(this.shake, e.crit ? 0.35 : e.move === 'punch' ? 0.12 : 0.22);
      this.spray(victim, e.club ? 'feathers' : 'stars', e.crit ? 18 : 9);
      if (e.move !== 'punch' || e.crit) victim.launch = 1;
      if (e.crit) {
        this.slowUntil = performance.now() + 380;
        this.flash();
      }
      this.say(victim, pick(HURT), 0.5);
      this.say(attacker, pick(BRAG), 0.25);
    } else if (e.kind === 'blocked') {
      const blocker = mine(e.by) ? this.left : this.right;
      this.pop(pick(['БЛОК!', 'НЕ-А!', 'ДЗЫНЬ!']), blocker, 'block');
      this.shake = Math.max(this.shake, 0.06);
      this.say(blocker, pick(DODGE), 0.4);
    }
  }

  flash() {
    const el = document.getElementById('f-flash');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  // A speech bubble over a bear, and its voice clip when one exists; never two at once.
  say(who, text, chance) {
    const now = performance.now();
    if (Math.random() > chance || now < (this.quietUntil ?? 0)) return;
    this.quietUntil = now + 900;
    this.pop(text, who, 'say');
    this.onSay?.(text);
  }

  spray(who, kind, count) {
    const look = SPRAY[kind];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        look.geo,
        new THREE.MeshLambertMaterial({ color: look.colors[i % look.colors.length], transparent: true, emissive: look.glow ?? '#000000' }),
      );
      m.position.set(who.root.position.x, who.root.position.y + 1.1, 0.2);
      const a = Math.random() * Math.PI * 2;
      const sp = look.speed * (0.5 + Math.random());
      this.scene.add(m);
      this.bits.push({
        m,
        v: new THREE.Vector3(Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + look.up, (Math.random() - 0.5) * sp),
        age: 0,
        life: look.life,
        gravity: look.gravity,
      });
    }
  }

  stepBits(dt) {
    this.bits = this.bits.filter((b) => {
      b.age += dt;
      b.v.y -= b.gravity * dt;
      b.m.position.addScaledVector(b.v, dt);
      b.m.rotation.x += dt * 7;
      b.m.rotation.z += dt * 5;
      b.m.material.opacity = Math.max(0, 1 - b.age / b.life);
      if (b.age < b.life) return true;
      this.scene.remove(b.m);
      return false;
    });
  }

  pop(text, who, cls) {
    const v = who.root.position.clone();
    v.y += cls === 'say' ? 2.3 : 1.8;
    v.project(this.camera);
    const el = document.createElement('div');
    el.className = `pow ${cls}`;
    el.textContent = text;
    el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`;
    this.pops.appendChild(el);
    setTimeout(() => el.remove(), cls === 'say' ? 1200 : 800);
  }

  // After the duel: the winner dances, the loser spins dizzy and flops over.
  outro(result) {
    this.ending = { result, start: performance.now() };
    this.banner(result === 'win' ? 'ПОБЕДА!' : result === 'lose' ? 'Ой-ой…' : 'НИЧЬЯ!', 1500);
    const winner = result === 'lose' ? this.right : this.left;
    if (result !== 'draw') {
      this.quietUntil = 0;
      this.say(winner, pick(WIN), 1);
      this.spray(winner, 'stars', 14);
    }
  }

  update(now, dt, fight, myId, players) {
    if (fight) this.last = { fight, players };
    else ({ fight, players } = this.last);
    const foeId = fight.a === myId ? fight.b : fight.a;
    // A super hit runs the whole scene in slow motion for a moment.
    const slow = now < (this.slowUntil ?? 0) ? 0.25 : 1;
    const sdt = dt * slow;
    this.clock = (this.clock ?? 0) + sdt;
    const t = this.clock;
    const k = 1 - Math.pow(0.0001, sdt);
    const intro = now - this.startedAt < 1200;
    const ending = this.ending;
    for (const [f, id] of [
      [this.left, myId],
      [this.right, foeId],
    ]) {
      const s = fight.s[id];
      if (!s) continue;
      const x = s.x * this.mirror;
      f.root.position.x += (x - f.root.position.x) * k;
      f.baseY = (f.baseY ?? 0) + (s.y - (f.baseY ?? 0)) * k;
      f.shadow.position.x = f.root.position.x;
      const moved = Math.abs(f.root.position.x - f.lastX) / Math.max(sdt, 1e-3);
      f.lastX = f.root.position.x;
      f.speed += (Math.min(1, moved / 2.6) - f.speed) * 0.3;
      f.bear.rotation.y = s.face * this.mirror > 0 ? Math.PI / 2 : -Math.PI / 2;

      let mode = 'walk';
      if (s.st) mode = 'hurt';
      else if (s.act === 'punch') mode = s.at < 110 ? 'windup' : 'punch';
      else if (s.act === 'kick') mode = s.at < 150 ? 'crouch' : 'kick';
      else if (s.act === 'airkick') mode = 'airkick';
      else if (s.act === 'uppercut') mode = s.at < 120 ? 'crouch' : 'uppercut';
      else if (s.act === 'flop') mode = 'flop';
      else if (s.act === 'tackle') mode = 'tackle';
      else if (s.act === 'whirl') mode = 'kick';
      else if (s.bl) mode = 'block';
      else if (s.cr) mode = 'crouch';
      // Standing still too long turns into showing off.
      if (mode !== 'walk' || f.speed > 0.2) f.idleSince = now;
      else if (now - (f.idleSince ?? now) > 2500) {
        const tease = TEASES[Math.floor((now - f.idleSince) / 1800) % TEASES.length];
        mode = tease;
        if (tease !== f.lastTease) {
          f.lastTease = tease;
          this.say(f, pick(TAUNT), 0.6);
        }
      }
      if (intro) mode = 'flex';
      let spinZ = 0;
      if (ending) {
        const won = (ending.result === 'win') === (f === this.left);
        const et = (now - ending.start) / 1000;
        if (ending.result === 'draw') mode = 'dizzy';
        else if (won) mode = 'dance';
        else if (et < 0.8) mode = 'dizzy';
        else spinZ = Math.min(1, (et - 0.8) * 3) * (Math.PI / 2) * -f.side;
      }
      animateBear(f.bear, t, mode === 'walk' ? Math.max(0.15, f.speed) : 0, mode);

      // Jelly squash on a hit, and a tumbling launch on a big one.
      f.squash = Math.max(0, (f.squash ?? 0) - sdt * 2.5);
      const wobble = Math.sin(f.squash * 18) * f.squash * 0.35;
      f.launch = Math.max(0, (f.launch ?? 0) - sdt * 1.6);
      const air = Math.sin(Math.PI * (1 - f.launch)) * f.launch * 1.2;
      f.root.position.y = f.baseY + (f.launch > 0 ? air : 0);
      f.root.rotation.z = f.launch * f.side * Math.PI * 2 * (1 - f.launch) + spinZ;
      // The spinning kick turns the attacker right round; the belly flop lands flat.
      if (s.act === 'whirl') f.bear.rotation.y += (s.at / 300) * Math.PI * 2;
      if (s.act === 'flop') f.root.rotation.z = -f.side * 1.2;
      const crouch = s.cr ? 0.72 : 1;
      f.bear.scale.set(0.75 * (1 + wobble), 0.75 * crouch * (1 - wobble), 0.75 * (1 + wobble));
      f.shadow.scale.setScalar(1 - Math.min(0.6, f.root.position.y * 0.3));
      f.stars.visible = s.st || mode === 'dizzy';
      for (const [i, st] of f.stars.children.entries()) {
        const a = t * 5 + (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
      }
      f.shield.visible = s.bl;
      f.shield.scale.setScalar(1 + Math.sin(t * 20) * 0.04);
    }
    this.stepBits(sdt);

    // Camera: a shake that dies away, pushed in a little while time is slowed.
    this.shake = Math.max(0, (this.shake ?? 0) - dt * 1.2);
    const zoom = slow < 1 ? 1.3 : 0;
    this.camZoom = (this.camZoom ?? 0) + (zoom - (this.camZoom ?? 0)) * Math.min(1, dt * 8);
    this.camera.position.set((Math.random() - 0.5) * this.shake, 1.6 + (Math.random() - 0.5) * this.shake, 6.2 - this.camZoom);
    this.camera.lookAt(0, 1.1, 0);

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

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// What a bear says in a fight; the matching voice clips are generated from server/lines.js.
const HURT = ['Ой!', 'Ай-ай-ай!', 'Нечестно!'];
const BRAG = ['Получай!', 'Вот тебе!'];
const DODGE = ['Мимо!', 'Не попал!'];
const TAUNT = ['Ну давай!', 'Скучно-о-о…'];
const WIN = ['Я чемпион!'];
const TEASES = ['wave', 'scratch', 'dance'];

const SPRAY = {
  stars: {
    geo: new THREE.OctahedronGeometry(0.07),
    colors: ['#ffe14d', '#ffffff', '#ff8fd8'],
    speed: 3,
    up: 1.5,
    life: 0.7,
    gravity: 6,
    glow: '#664400',
  },
  feathers: { geo: new THREE.BoxGeometry(0.12, 0.02, 0.07), colors: ['#ffffff', '#ffe0ef'], speed: 2, up: 2, life: 1.5, gravity: 1.2 },
};
