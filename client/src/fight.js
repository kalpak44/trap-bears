import * as THREE from 'three';
import { buildBear, animateBear, mat } from './bear.js';
import { stars, buildItem } from './props.js';
import { FIGHT, TICK_MS } from '../../shared/constants.js';

const ORB_CORE = new THREE.IcosahedronGeometry(0.18, 1);
const ORB_SHELL = new THREE.IcosahedronGeometry(0.27, 0);
const ORB_LIGHT = new THREE.MeshBasicMaterial({ color: '#fff3ff' });
const ORB_GLOW = new THREE.MeshBasicMaterial({ color: '#c95bff', transparent: true, opacity: 0.62, wireframe: true });
const ORB_TRAIL = new THREE.MeshBasicMaterial({ color: '#b644fb', transparent: true, opacity: 0.32 });
const ICE_BLOCK = new THREE.BoxGeometry(1.02, 1.65, 0.9);
const ICE_EDGES = new THREE.EdgesGeometry(ICE_BLOCK);
const ICE_SHELL = new THREE.MeshBasicMaterial({ color: '#86e6ff', transparent: true, opacity: 0.22, depthWrite: false });
const ICE_RIMS = new THREE.LineBasicMaterial({ color: '#bdf7ff' });
const SPIN_ARC = new THREE.TorusGeometry(0.74, 0.055, 5, 28, Math.PI * 1.48);
const SPIN_PAINT = new THREE.MeshBasicMaterial({ color: '#ffcf65', transparent: true, opacity: 0.88 });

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
    this.orbs = new Map();
    this.keys = [];
  }

  start(meLook, foeLook, meName, foeName, iAmA) {
    for (const b of [this.left, this.right]) {
      if (!b) continue;
      this.scene.remove(b.root, b.shadow);
      b.shield.geometry.dispose();
      b.shield.material.dispose();
      b.shadow.geometry.dispose();
      b.shadow.material.dispose();
    }
    // The server's fighter `a` starts on the left; a `b` player sees the duel mirrored,
    // so your own bear always begins on the left.
    this.mirror = iAmA ? 1 : -1;
    this.ending = null;
    this.shake = 0;
    this.slowUntil = 0;
    this.quietUntil = 0;
    this.camFocus = 0;
    this.camZoom = 6.2;
    this.last = null;
    this.pops.replaceChildren();
    this.drawOrbs([], 0, 0);
    for (const b of this.bits ?? []) {
      this.scene.remove(b.m);
      b.m.material.dispose();
    }
    this.bits = [];
    for (const k of this.keys ?? []) this.scene.remove(k.m);
    this.keys = [];
    this.left = this.fighter(meLook, -1);
    this.right = this.fighter(foeLook, 1);
    document.getElementById('f-name-a').textContent = meName;
    document.getElementById('f-name-b').textContent = foeName;
    this.banner('БОЙ!', 760);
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
    const ice = new THREE.Mesh(ICE_BLOCK, ICE_SHELL);
    ice.add(new THREE.LineSegments(ICE_EDGES, ICE_RIMS));
    ice.position.y = 0.82;
    ice.rotation.y = side * 0.15;
    ice.visible = false;
    root.add(ice);
    const arc = new THREE.Mesh(SPIN_ARC, SPIN_PAINT);
    arc.position.y = 0.72;
    arc.visible = false;
    root.add(arc);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.45, 16),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.01;
    this.scene.add(shadow);
    this.scene.add(root);
    return { root, bear, stars: s, shield, ice, arc, shadow, side, stride: 0, gait: 0, foot: 0, idleSince: performance.now() };
  }

  // Hits squash the victim like jelly, shake the camera and spray stars. A super hit briefly slows the animation.
  onEvent(e, myId) {
    if (!this.left) return;
    const mine = (id) => id === myId;
    if (e.kind === 'hit') {
      const victim = mine(e.to) ? this.left : this.right;
      const attacker = mine(e.by) ? this.left : this.right;
      const word = IMPACT_WORDS[e.move] ?? (e.crit ? 'СУПЕР!' : pick(['БАЦ!', 'ХРЯСЬ!', 'ТЮК!', 'БДЫЩ!']));
      this.pop(`${word} +${e.points}`, victim, e.crit ? 'crit' : '');
      const special = e.combo ?? (e.move === 'ice' ? 'Ледяное касание' : e.move === 'orb' ? 'Магический шар' : null);
      if (special) this.banner(`${special.toUpperCase()}!`, 900, 'combo');
      if (e.combo) this.onCombo?.();
      victim.idleSince = performance.now();
      attacker.idleSince = performance.now();
      this.shake = Math.max(this.shake, e.crit ? 0.35 : e.move === 'punch' ? 0.12 : 0.22);
      if (e.move === 'ice') {
        victim.launch = 0;
        victim.squash = 0;
        this.spray(victim, 'ice', 16);
      } else {
        victim.squash = 1;
        if (e.move !== 'punch' || e.crit) victim.launch = 1;
        this.spray(victim, e.move === 'orb' ? 'magic' : 'stars', e.combo || e.crit ? 18 : 9);
      }
      if (e.crit) {
        this.slowUntil = performance.now() + 160;
        this.flash();
      }
      this.say(victim, pick(HURT), e.crit || e.combo ? 1 : 0.75);
    } else if (e.kind === 'blocked') {
      const blocker = mine(e.by) ? this.left : this.right;
      this.pop(pick(['БЛОК!', 'НЕ-А!', 'ДЗЫНЬ!']), blocker, 'block');
      this.shake = Math.max(this.shake, 0.06);
      this.spray(blocker, 'stars', 5);
      this.say(blocker, pick(DODGE), 0.65);
    }
  }

  drawOrbs(list, sinceSnapshot, time) {
    const active = new Set();
    for (const [id, x, direction] of list) {
      active.add(id);
      let orb = this.orbs.get(id);
      if (!orb) {
        orb = new THREE.Group();
        const shell = new THREE.Mesh(ORB_SHELL, ORB_GLOW);
        orb.add(new THREE.Mesh(ORB_CORE, ORB_LIGHT), shell);
        orb.userData.shell = shell;
        for (let i = 1; i <= 3; i++) {
          const trail = new THREE.Mesh(ORB_CORE, ORB_TRAIL);
          trail.position.x = -direction * this.mirror * i * 0.17;
          trail.scale.setScalar(1 - i * 0.21);
          orb.add(trail);
        }
        this.orbs.set(id, orb);
        this.scene.add(orb);
      }
      const extrapolated = x + (direction * FIGHT.orb.speed * sinceSnapshot) / 1000;
      orb.position.set(extrapolated * this.mirror, FIGHT.orb.height, 0.14);
      orb.userData.shell.rotation.set(time * 8, time * 10, time * 6);
      orb.userData.shell.scale.setScalar(1 + Math.sin(time * 24) * 0.16);
    }
    for (const [id, orb] of this.orbs) {
      if (active.has(id)) continue;
      this.scene.remove(orb);
      this.orbs.delete(id);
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

  spray(who, kind, count, height = 1.1) {
    const look = SPRAY[kind];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        look.geo,
        new THREE.MeshLambertMaterial({ color: look.colors[i % look.colors.length], transparent: true, emissive: look.glow ?? '#000000' }),
      );
      m.position.set(who.root.position.x, height, 0.2);
      if (kind !== 'dust') m.position.y += who.root.position.y;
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
      b.m.material.dispose();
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
  outro(result, scores, keys = 0) {
    if (!this.left) return;
    this.ending = { result, scores, start: performance.now() };
    if (result !== 'draw' && keys > 0) {
      const [winner, loser] = result === 'win' ? [this.left, this.right] : [this.right, this.left];
      this.stealKeys(winner, loser, keys);
    }
    this.banner(result === 'win' ? 'ПОБЕДА!' : result === 'lose' ? 'Ой-ой…' : 'НИЧЬЯ!', 1500);
    const winner = result === 'lose' ? this.right : this.left;
    if (result !== 'draw') {
      this.quietUntil = 0;
      this.say(winner, pick(WIN), 1);
      this.spray(winner, 'stars', 14);
    }
  }

  // The loser's keys pop out one by one and arc over into the winner's paws.
  stealKeys(winner, loser, n) {
    const start = performance.now() + 450;
    for (let i = 0; i < n; i++) {
      const m = buildItem('key').userData.model.clone();
      m.scale.setScalar(0.8);
      m.visible = false;
      this.scene.add(m);
      this.keys.push({ m, from: loser, to: winner, start: start + i * 260, popped: false });
    }
    setTimeout(() => {
      this.pop('ЦАП!', winner, 'crit');
      this.onSound?.('slap', 0.8);
    }, 450);
  }

  stepKeys(now) {
    this.keys = this.keys.filter((k) => {
      const u = (now - k.start) / 650;
      if (u < 0) return true;
      if (!k.popped) {
        k.popped = true;
        k.m.visible = true;
        this.onSound?.('pop', 0.7);
      }
      const a = k.from.root.position;
      const b = k.to.root.position;
      const e = Math.min(1, u);
      k.m.position.set(a.x + (b.x - a.x) * e, 1.1 + a.y + Math.sin(e * Math.PI) * 1.6, 0.3);
      k.m.rotation.y += 0.35;
      k.m.rotation.z = e * Math.PI * 4;
      if (u < 1) return true;
      this.scene.remove(k.m);
      this.spray(k.to, 'stars', 6, 1.4);
      this.onSound?.('pickup', 0.8);
      return false;
    });
  }

  update(now, dt, fight, myId) {
    if (fight && fight !== this.last?.fight) this.last = { fight, receivedAt: now };
    if (!this.last) return;
    ({ fight } = this.last);
    const sinceSnapshot = Math.min(now - this.last.receivedAt, TICK_MS);
    const foeId = fight.a === myId ? fight.b : fight.a;
    // A super hit runs the whole scene in slow motion for a moment.
    const slow = now < this.slowUntil ? 0.55 : 1;
    const sdt = dt * slow;
    this.clock = (this.clock ?? 0) + sdt;
    const t = this.clock;
    const k = 1 - Math.pow(0.0001, sdt);
    const ending = this.ending;
    for (const [f, id] of [
      [this.left, myId],
      [this.right, foeId],
    ]) {
      const s = fight.s[id];
      if (!s) continue;
      const x = s.x * this.mirror;
      const prevX = f.root.position.x;
      f.root.position.x += (x - prevX) * k;
      f.baseY = (f.baseY ?? 0) + (s.y - (f.baseY ?? 0)) * k;
      f.shadow.position.x = f.root.position.x;
      const facing = s.face * this.mirror;
      const step = (f.root.position.x - prevX) * facing;
      const moving = !s.act && !s.st && !s.bl && !s.cr && s.y === 0;
      const pace = moving ? Math.min(1, Math.abs(step) / (Math.max(sdt, 1e-3) * FIGHT.walkSpeed)) : 0;
      f.gait += (pace - f.gait) * k;
      f.stride += step * 9;
      const foot = Math.floor(f.stride / Math.PI);
      if (moving && f.gait > 0.35 && foot !== f.foot) {
        this.spray(f, 'dust', 2, 0.08);
        this.onSound?.('footstep', 0.42);
      }
      f.foot = foot;
      if (f.wasAirborne && s.y === 0) {
        this.spray(f, 'dust', s.act === 'flop' ? 12 : 5, 0.08);
        this.onSound?.('land', s.act === 'flop' ? 0.9 : 0.55);
        f.landing = 1;
      }
      f.wasAirborne = s.y > 0;
      f.landing = Math.max(0, (f.landing ?? 0) - sdt * 8);

      const at = s.at + sinceSnapshot;
      const move = FIGHT.moves[s.act];
      if (s.act && (s.act !== f.lastMove || s.at < f.lastMoveAt)) f.cued = false;
      if (move && !f.cued && at >= move.startup) {
        f.cued = true;
        this.onSound?.(MOVE_SOUNDS[s.act] ?? 'whiff', s.act === 'punch' ? 0.55 : 0.9);
        if (s.act === 'backstep' || s.act === 'tackle' || s.act === 'whirl') this.spray(f, 'dust', 6, 0.08);
        if (s.act === 'ice') this.spray(f, 'ice', 9, 0.47);
        if (BRAG[s.act]) this.say(f, BRAG[s.act], 0.75);
      }
      f.lastMove = s.act;
      f.lastMoveAt = s.at;

      let mode = POSES[s.act] ?? s.act ?? 'stance';
      if (s.ice) mode = 'icebound';
      else if (s.st) mode = 'hurt';
      else if (s.bl) mode = 'block';
      else if (s.cr) mode = 'crouch';
      else if (s.y > 0 && !move) mode = 'jump';
      if (mode !== 'stance' || f.gait > 0.2) f.idleSince = now;
      else if (now - f.idleSince > 2600) {
        const tease = TEASES[Math.floor((now - f.idleSince) / 1800) % TEASES.length];
        mode = tease;
        if (tease !== f.lastTease) {
          f.lastTease = tease;
          this.say(f, pick(TAUNT), 0.6);
        }
      }
      let spinZ = 0;
      if (ending) {
        const won = (ending.result === 'win') === (f === this.left);
        const et = (now - ending.start) / 1000;
        if (ending.result === 'draw') mode = 'dizzy';
        else if (won) mode = 'dance';
        else if (et < 0.8) mode = 'dizzy';
        else spinZ = Math.min(1, (et - 0.8) * 3) * (Math.PI / 2) * -f.side;
      }
      animateBear(f.bear, t, 0, mode);
      const u = f.bear.userData;
      if (mode === 'stance') {
        const swing = Math.sin(f.stride) * f.gait;
        u.legs[0].rotation.x = swing * 0.9;
        u.legs[1].rotation.x = -swing * 0.9;
        u.arms[0].rotation.x -= swing * 0.26;
        u.arms[1].rotation.x += swing * 0.26;
        u.body.position.y += f.gait * (0.03 + Math.abs(Math.sin(f.stride)) * 0.12);
        u.body.rotation.x += Math.sign(step) * f.gait * 0.22;
      }
      const posing = Boolean(move) && !s.st && !ending;
      const power = posing
        ? ramp(at, 0, move.startup + 45) * (1 - ramp(at, move.startup + move.active * 0.6, move.startup + move.active + move.recovery))
        : 0;
      if (posing) {
        for (const limb of [...u.arms, ...u.legs]) {
          limb.rotation.x *= power;
          limb.rotation.z *= power;
          limb.scale.set(1 + (limb.scale.x - 1) * power, 1 + (limb.scale.y - 1) * power, 1 + (limb.scale.z - 1) * power);
        }
        const anticipation = move.startup > 0 ? Math.sin(Math.PI * Math.min(1, at / move.startup)) : 0;
        u.body.rotation.x = u.body.rotation.x * power - anticipation * 0.27;
        u.body.position.y = u.body.position.y * power - anticipation * 0.12;
        u.body.position.z = power * (LUNGES[s.act] ?? 0) - anticipation * 0.17;
      } else {
        u.body.position.z = 0;
      }

      // Jelly squash on a hit, and a tumbling launch on a big one.
      f.squash = Math.max(0, (f.squash ?? 0) - sdt * 2.5);
      const wobble = Math.sin(f.squash * 18) * f.squash * 0.35;
      f.launch = Math.max(0, (f.launch ?? 0) - sdt * 1.6);
      const air = Math.sin(Math.PI * (1 - f.launch)) * f.launch * 1.2;
      f.root.position.y = f.baseY + (f.launch > 0 ? air : 0);
      f.root.rotation.z = -f.launch * facing * Math.PI * 2 * (1 - f.launch) + spinZ;
      f.bear.rotation.y = facing * Math.PI * (0.44 + power * 0.06);
      f.arc.visible = posing && s.act === 'whirl' && at >= move.startup && at <= move.startup + move.active;
      if (posing && s.act === 'whirl') {
        const angle = facing * ramp(at, 0, move.startup + move.active) * Math.PI * 2;
        f.bear.rotation.y += angle;
        f.arc.rotation.set(-Math.PI / 2 + 0.25, 0, -angle);
      }
      f.ice.visible = Boolean(s.ice) && !ending;
      if (posing && s.act === 'flop') f.bear.rotation.x = power * 1.25;
      else f.bear.rotation.x = 0;
      const crouch = (s.cr ? 0.75 : 1) - f.landing * 0.15;
      f.bear.scale.set(0.75 * (1 + wobble), 0.75 * crouch * (1 - wobble), 0.75 * (1 + wobble));
      f.shadow.scale.setScalar(1 - Math.min(0.6, f.root.position.y * 0.3));
      f.stars.visible = (s.st && !s.ice) || mode === 'dizzy';
      for (const [i, st] of f.stars.children.entries()) {
        const a = t * 5 + (i / 3) * Math.PI * 2;
        st.position.set(Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4);
      }
      f.shield.visible = s.bl;
      f.shield.scale.setScalar(1 + Math.sin(t * 20) * 0.04);
    }
    this.drawOrbs(ending ? [] : fight.orbs, sinceSnapshot, t);
    this.stepBits(sdt);
    this.stepKeys(now);

    // Camera: a shake that dies away, pushed in a little while time is slowed.
    this.shake = Math.max(0, (this.shake ?? 0) - dt * 1.2);
    const leftX = this.left.root.position.x;
    const rightX = this.right.root.position.x;
    const focus = (leftX + rightX) / 2;
    const halfWidth = Math.abs(rightX - leftX) / 2 + 1.1;
    const fit = halfWidth / (Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect);
    const distance = Math.max(fit, slow < 1 ? 5.2 : 6.2);
    this.camFocus += (focus - this.camFocus) * Math.min(1, dt * 5);
    this.camZoom += (distance - this.camZoom) * Math.min(1, dt * 6);
    this.camera.position.set(this.camFocus + (Math.random() - 0.5) * this.shake, 1.6 + (Math.random() - 0.5) * this.shake, this.camZoom);
    this.camera.lookAt(this.camFocus, 1.1, 0);

    const score = (id) => ending?.scores[id] ?? fight.s[id].score;
    document.getElementById('f-score-a').textContent = String(score(myId));
    document.getElementById('f-score-b').textContent = String(score(foeId));
    document.getElementById('f-timer').textContent = ending ? '' : Math.ceil(fight.left / 1000);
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
const HURT = ['Ой!', 'Ай-ай-ай!', 'Ой-ой-ой-ой!'];
const BRAG = { uppercut: 'Получай!', flop: 'Уиииии!', tackle: 'Вот тебе!', whirl: 'Получай!' };
const POSES = { whirl: 'kick', backstep: 'retreat' };
const LUNGES = { punch: 0.31, kick: 0.21, airkick: 0.21, uppercut: 0.22, tackle: 0.2, backstep: -0.21 };
const MOVE_SOUNDS = {
  kick: 'swing',
  airkick: 'swing',
  uppercut: 'swing',
  whirl: 'rush',
  tackle: 'rush',
  backstep: 'skid',
  flop: 'rush',
  orb: 'magicShot',
  ice: 'iceCast',
};
const IMPACT_WORDS = { airkick: 'ВЖУХ!', kick: 'БУМ!', ice: 'ХРУСТЬ!', orb: 'ПУФ!' };
const ramp = (value, from, to) => THREE.MathUtils.smoothstep(value, from, to);
const DODGE = ['Мимо!', 'Не попал!'];
const TAUNT = ['Ну давай!', 'Скучно-о-о…'];
const WIN = ['Я чемпион!'];
const TEASES = ['wave', 'scratch', 'dance'];

const SPRAY = {
  ice: {
    geo: new THREE.OctahedronGeometry(0.07),
    colors: ['#78ddff', '#e7fdff', '#a8a8ff'],
    speed: 2,
    up: 1,
    life: 0.72,
    gravity: 3.8,
    glow: '#246077',
  },
  magic: {
    geo: new THREE.IcosahedronGeometry(0.06),
    colors: ['#f8e5ff', '#d657ff', '#9460ff'],
    speed: 3.3,
    up: 1.3,
    life: 0.55,
    gravity: 2.4,
    glow: '#70348a',
  },
  dust: {
    geo: new THREE.DodecahedronGeometry(0.075, 0),
    colors: ['#f5dfb9', '#ffedca'],
    speed: 0.85,
    up: 0.35,
    life: 0.28,
    gravity: 3,
  },
  stars: {
    geo: new THREE.OctahedronGeometry(0.07),
    colors: ['#ffe14d', '#ffffff', '#ff8fd8'],
    speed: 3,
    up: 1.5,
    life: 0.7,
    gravity: 6,
    glow: '#664400',
  },
};
