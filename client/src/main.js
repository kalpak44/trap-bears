import './style.css';
import * as THREE from 'three';
import { PHASE, PLAYER, PICKUP, TRAP, TICK_MS, TILE, FURNITURE_RULES, DOOR_SHOCK } from '../../shared/constants.js';
import { generateMaze, nearestDoor, roomAt, THEMES } from '../../shared/maze.js';
import { move } from '../../shared/physics.js';
import { ITEMS, KEYS_NEEDED } from '../../shared/items.js';
import { LOOK_OPTIONS, LOOK_SLOTS, randomLook } from '../../shared/looks.js';
import { buildBear, animateBear, mat } from './bear.js';
import { World } from './world.js';
import { FightScene } from './fight.js';
import { Controls } from './controls.js';
import { Audio, localStorageGet, localStorageSet } from './audio.js';
import { Net } from './net.js';
import * as fullscreen from './fullscreen.js';

const $ = (id) => document.getElementById(id);

const PHASE_NAMES = { gather: 'Собирай вещи!', hunt: 'Ищи 4 ключа!', escape: 'Беги к выходу!' };
const TABS = [
  { slot: 'fur', label: 'Мех', icon: '🐻' },
  { slot: 'hat', label: 'Шапка', icon: '🎩' },
  { slot: 'eyes', label: 'Глаза', icon: '👀' },
  { slot: 'outfit', label: 'Одежда', icon: '👕' },
  { slot: 'extra', label: 'Штучки', icon: '🎀' },
];
const REASONS = { last: 'Остался последним!', exit: 'Первым добежал до выхода!', time: 'Был ближе всех к выходу!' };
const DUEL_HIT_SFX = { punch: 'bonk', flop: 'splat', orb: 'magicHit', ice: 'iceHit' };
const SCENE_SFX = {
  glassesFound: 'pickup',
  honeyFound: 'pickup',
  batteryFound: 'pickup',
  springFound: 'pickup',
  batteryPlace: 'place_shocker',
  batteryShock: 'zap',
  honeyPour: 'gulp',
  honeyStepped: 'splat',
  glassesEmpty: 'nope',
  honeybucket: 'splash',
  soap: 'splat',
  shocker: 'zap',
  spring: 'boing',
  pie: 'splat',
  potion: 'gulp',
  bucket: 'splash',
  tickler: 'squeak',
  stink: 'honk',
  bubble: 'pop',
  pit: 'fall',
  banana: 'slip',
  honey: 'buzz',
  net: 'net',
  swatter: 'splat',
  magnet: 'magnet',
  vacuum: 'whoosh',
  saved: 'whoosh',
  ko: 'ko',
  door: 'door',
  gates: 'gong',
};

// --- Setup ---------------------------------------------------------------------------

const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const world = new World(renderer);
const fightScene = new FightScene(renderer);
const controls = new Controls();
const audio = new Audio();
fightScene.onSay = (text) => audio.voice(text);
fightScene.onSound = (name, volume) => audio.sfx(name, volume);
world.onSound = (name) => audio.sfx(name);
fightScene.onCombo = () => {
  audio.sfx('crit');
  audio.sfx('honk');
};

let token = localStorageGet('token');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  localStorageSet('token', token);
}

const app = {
  screen: 'home',
  me: null,
  code: null,
  lobby: null,
  look: loadLook(),
  tab: 'fur',
  maze: null,
  roster: [],
  state: null,
  pred: null,
  fight: null,
  over: null,
  lastInput: 0,
};

const net = new Net(token, onMessage, () => {});

// --- Lobby preview: your bear on a little stage ---------------------------------------

const preview = new THREE.Scene();
preview.background = new THREE.Color('#4b6fff');
preview.add(new THREE.HemisphereLight('#ffffff', '#6f5a3a', 1.5));
const pSun = new THREE.DirectionalLight('#fff1d6', 1.1);
pSun.position.set(2, 4, 5);
preview.add(pSun);
const stage = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.3, 24), mat('#ffd23f'));
stage.position.y = -0.15;
preview.add(stage);
const grass = new THREE.Mesh(new THREE.CircleGeometry(20, 24), mat('#5ec24a'));
grass.rotation.x = -Math.PI / 2;
grass.position.y = -0.3;
preview.add(grass);
const pCam = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
let previewBear = null;

function refreshPreview() {
  if (previewBear) preview.remove(previewBear);
  previewBear = buildBear(app.look);
  previewBear.scale.setScalar(0.8);
  preview.add(previewBear);
}

// Thumbnails come from a tiny second renderer, re-drawn whenever the look changes.
const thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
thumbRenderer.setSize(144, 144);
thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
const thumbScene = new THREE.Scene();
thumbScene.add(new THREE.HemisphereLight('#ffffff', '#6f5a3a', 1.6));
const tSun = new THREE.DirectionalLight('#ffffff', 1);
tSun.position.set(2, 3, 5);
thumbScene.add(tSun);
const thumbCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
const thumbCache = new Map();

function thumbnail(look, slot) {
  const key = JSON.stringify(look) + slot;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const bear = buildBear(look);
  bear.rotation.y = -0.4;
  thumbScene.add(bear);
  const close = slot === 'hat' || slot === 'eyes';
  thumbCam.position.set(close ? 0.9 : 1.4, close ? 2.0 : 1.4, close ? 2.6 : 4.4);
  thumbCam.lookAt(0, close ? 1.75 : 1.1, 0);
  thumbRenderer.render(thumbScene, thumbCam);
  thumbScene.remove(bear);
  const url = thumbRenderer.domElement.toDataURL();
  thumbCache.set(key, url);
  return url;
}

// --- Screens -------------------------------------------------------------------------

function show(screen) {
  app.screen = screen;
  for (const id of ['home', 'lobby', 'hud', 'over', 'fight']) $(id).classList.toggle('hidden', !visibleOn(id, screen));
  document.body.classList.toggle('in-fight', screen === 'game' && inFight());
  for (const name of ['home', 'lobby', 'game', 'over']) document.body.classList.toggle(`on-${name}`, screen === name);
}

function visibleOn(id, screen) {
  if (id === 'home') return screen === 'home';
  if (id === 'lobby') return screen === 'lobby';
  if (id === 'hud') return screen === 'game';
  if (id === 'fight') return screen === 'game' && inFight();
  if (id === 'over') return screen === 'over';
  return false;
}

$('name').value = localStorageGet('name') ?? '';
const params = new URLSearchParams(location.search);
if (params.get('room')) $('code').value = params.get('room').toUpperCase().slice(0, 4);

function myName() {
  const n = $('name').value.trim();
  localStorageSet('name', n);
  return n;
}

$('create').onclick = () => {
  audio.unlock();
  fullscreen.enter();
  net.hello(myName());
  net.send({ t: 'create' });
};
$('join').onclick = () => {
  audio.unlock();
  fullscreen.enter();
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return ($('home-error').textContent = 'Код — это 4 буквы');
  net.hello(myName());
  net.send({ t: 'join', code });
};
const inventorySlots = [
  { type: 'honeyBonus', button: $('honey-slot'), count: $('honey-count') },
  { type: 'doorBattery', button: $('battery-slot'), count: $('battery-count') },
  { type: 'bedSpring', button: $('spring-slot'), count: $('spring-count') },
];
for (const { type, button } of inventorySlots) {
  button.onclick = () => {
    const slot = app.state?.inv.findIndex((item) => item.type === type) ?? -1;
    if (slot >= 0) net.send({ t: 'select', slot });
  };
}

$('rules-btn').onclick = () => $('rules').classList.remove('hidden');
for (const b of document.querySelectorAll('.close-modal')) b.onclick = () => $('rules').classList.add('hidden');

$('random').onclick = () => {
  app.look = randomLook();
  sendLook();
  audio.sfx('boing');
};
$('ready').onclick = () => {
  audio.unlock();
  const me = app.lobby?.players.find((p) => p.id === app.me);
  net.send({ t: 'ready', ready: !me?.ready });
  audio.sfx('pickup');
};
$('share').onclick = async () => {
  const url = `${location.origin}/?room=${app.code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Мишки-ловушки', text: `Заходи в комнату ${app.code}!`, url });
    else {
      await navigator.clipboard.writeText(url);
      toast('Ссылка скопирована!');
    }
  } catch {
    /* the share sheet was dismissed */
  }
};
const leave = () => {
  clearTimeout(app.cutVoiceTimer);
  net.send({ t: 'leave' });
  net.room = null;
  app.code = null;
  app.maze = null;
  world.clear();
  history.replaceState(null, '', '/');
  audio.music('menu');
  show('home');
};
$('leave-lobby').onclick = leave;
$('leave').onclick = leave;
$('again').onclick = () => net.send({ t: 'again' });
$('mute').onclick = () => ($('mute').textContent = audio.toggleMute() ? '🔇' : '🔊');
document.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

// The button toggles fullscreen where the browser allows it; on iPhone it explains the
// home-screen route instead, and once launched from there it hides itself.
const toggleFullscreen = () => {
  if (fullscreen.supported()) fullscreen.active() ? fullscreen.exit() : fullscreen.enter();
  else $('fs-hint').classList.remove('hidden');
};
const syncFullscreen = () => {
  const icon = fullscreen.active() ? '🗗' : '⛶';
  $('fs').textContent = icon;
  $('fs-hud').textContent = icon;
  document.body.classList.toggle('fs-off', fullscreen.standalone());
};
$('pip').onclick = () => world.nextRival(app.me);
$('fs').onclick = toggleFullscreen;
$('fs-hud').onclick = toggleFullscreen;
document.querySelector('.close-fs-hint').onclick = () => $('fs-hint').classList.add('hidden');
fullscreen.onChange(syncFullscreen);
syncFullscreen();

function sendLook() {
  localStorageSet('look', JSON.stringify(app.look));
  net.send({ t: 'look', look: app.look });
  refreshPreview();
  renderOptions();
}

function renderTabs() {
  $('tabs').innerHTML = '';
  for (const t of TABS) {
    const b = document.createElement('button');
    b.className = t.slot === app.tab ? 'on' : '';
    b.innerHTML = `<span>${t.icon}</span>${t.label}`;
    b.onclick = () => {
      app.tab = t.slot;
      renderTabs();
      renderOptions();
    };
    $('tabs').appendChild(b);
  }
}

function renderOptions() {
  const box = $('options');
  box.innerHTML = '';
  for (const o of LOOK_OPTIONS[app.tab]) {
    const b = document.createElement('button');
    b.className = `option${app.look[app.tab] === o.id ? ' on' : ''}`;
    const img = document.createElement('img');
    img.alt = '';
    img.src = thumbnail({ ...app.look, [app.tab]: o.id }, app.tab);
    b.append(img, o.label);
    b.onclick = () => {
      app.look = { ...app.look, [app.tab]: o.id };
      sendLook();
      audio.sfx('pickup');
    };
    box.appendChild(b);
  }
}

function renderLobby() {
  const l = app.lobby;
  $('room-code').textContent = l.code;
  $('roster').innerHTML = '';
  for (const p of l.players) {
    const li = document.createElement('li');
    li.className = `${p.ready ? 'ready' : ''} ${p.connected ? '' : 'offline'}`;
    li.textContent = `${p.ready ? '✅ ' : '⏳ '}${p.name}${p.id === app.me ? ' (ты)' : ''}`;
    $('roster').appendChild(li);
  }
  const me = l.players.find((p) => p.id === app.me);
  $('ready').classList.toggle('on', Boolean(me?.ready));
  $('ready').textContent = me?.ready ? 'Не готов' : 'Я готов!';
  const n = l.players.length;
  $('lobby-hint').textContent =
    n < 2
      ? l.dev
        ? 'Режим разработки. Нажми «Я готов!», чтобы сыграть с виртуальным мишкой.'
        : 'Нужен ещё хотя бы один мишка. Позови друга!'
      : l.players.every((p) => p.ready)
        ? 'Все готовы!'
        : 'Игра начнётся, когда все нажмут «Я готов!»';
  const cd = $('countdown');
  if (l.phase === PHASE.COUNTDOWN) {
    cd.classList.remove('hidden');
    startCountdown(l.countdownEndsAt - l.g);
  } else {
    cd.classList.add('hidden');
    clearInterval(app.countdownTimer);
  }
}

function startCountdown(ms) {
  clearInterval(app.countdownTimer);
  const end = performance.now() + ms;
  let last = null;
  const tick = () => {
    const left = Math.ceil((end - performance.now()) / 1000);
    const text = left > 0 ? String(left) : 'Вперёд!';
    if (text !== last) {
      last = text;
      const cd = $('countdown');
      cd.textContent = text;
      cd.style.animation = 'none';
      void cd.offsetWidth;
      cd.style.animation = '';
      audio.sfx(left > 0 ? 'beep' : 'go');
    }
    if (left <= 0) clearInterval(app.countdownTimer);
  };
  tick();
  app.countdownTimer = setInterval(tick, 100);
}

function toast(text, ms = 1800) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// Rows are keyed by code and updated in place, so a refresh never makes the list blink.
const PHASE_LABELS = {
  lobby: 'ждут игроков',
  countdown: 'вот-вот начнут',
  gather: 'идёт игра',
  hunt: 'идёт игра',
  escape: 'идёт игра',
  over: 'игра закончилась',
};
function renderRooms(list) {
  const ul = $('rooms');
  const seen = new Set();
  for (const r of list) {
    seen.add(r.code);
    let li = ul.querySelector(`[data-code="${r.code}"]`);
    if (!li) {
      li = document.createElement('li');
      li.className = 'room-row';
      li.dataset.code = r.code;
      li.innerHTML = '<span class="info"><b></b><span class="phase"></span><span class="who"></span></span>';
      const join = document.createElement('button');
      join.className = 'btn btn-blue join-room';
      join.textContent = 'Войти';
      join.onclick = () => {
        $('code').value = r.code;
        $('join').click();
      };
      const del = document.createElement('button');
      del.className = 'btn btn-red';
      del.textContent = '🗑';
      del.setAttribute('aria-label', 'Удалить');
      del.onclick = () => {
        if (confirm(`Удалить комнату ${r.code}? Все игроки в ней выйдут.`)) net.send({ t: 'delete', code: r.code });
      };
      li.append(join, del);
      ul.appendChild(li);
    }
    const text = (sel, v) => {
      const el = li.querySelector(sel);
      if (el.textContent !== v) el.textContent = v;
    };
    text('b', r.code);
    text('.phase', `${PHASE_LABELS[r.phase] ?? ''} · ${r.players.length}/4`);
    text('.who', r.players.join(', ') || 'пусто');
    li.querySelector('.join-room').disabled = !r.open || r.full;
  }
  for (const li of [...ul.children]) if (!seen.has(li.dataset.code)) li.remove();
  $('rooms-empty').classList.toggle('hidden', list.length > 0);
}

// --- Messages ------------------------------------------------------------------------

function onMessage(m) {
  switch (m.t) {
    case 'joined':
      app.me = m.you;
      app.code = m.code;
      net.room = m.code;
      $('home-error').textContent = '';
      history.replaceState(null, '', `/?room=${m.code}`);
      net.send({ t: 'look', look: app.look });
      break;
    case 'error':
      $('home-error').textContent = m.msg;
      if (app.screen !== 'home') toast(m.msg);
      net.room = null;
      break;
    case 'lobby':
      app.lobby = m;
      if (m.phase === PHASE.LOBBY || m.phase === PHASE.COUNTDOWN) {
        if (app.screen !== 'lobby') {
          world.clear();
          app.maze = null;
          app.fight = null;
          refreshPreview();
          renderTabs();
          renderOptions();
          show('lobby');
          audio.music('menu');
        }
        renderLobby();
      }
      break;
    case 'start':
      $('countdown').classList.add('hidden');
      app.me = m.you;
      app.maze = generateMaze(m.seed, m.q);
      app.roster = m.roster;
      app.state = null;
      app.fight = null;
      app.outroUntil = 0;
      app.pred = null;
      app.over = null;
      world.build(app.maze, m.roster, m.you);
      buildMinimap();
      show('game');
      break;
    case 'state':
      onState(m);
      break;
    case 'rooms':
      renderRooms(m.list);
      break;
    case 'kicked':
      leave();
      $('home-error').textContent = m.msg;
      break;
    case 'ev':
      for (const e of m.list) onEvent(e);
      break;
    default:
      break;
  }
}

function onState(s) {
  const prevPhase = app.state?.phase;
  app.state = s;
  world.applyState(s, app.me);
  const me = s.players.find((p) => p.id === app.me);
  if (me) {
    if (!app.pred || me.state !== 'free' || s.frozen || Math.hypot(app.pred.x - me.x, app.pred.y - me.y) > 0.9) {
      app.pred = { x: me.x, y: me.y };
    } else {
      app.pred.x += (me.x - app.pred.x) * 0.08;
      app.pred.y += (me.y - app.pred.y) * 0.08;
    }
  }
  const fight = s.fights.find((f) => f.a === app.me || f.b === app.me);
  if (fight && !app.fight) {
    const foeId = fight.a === app.me ? fight.b : fight.a;
    const r = (id) => app.roster.find((x) => x.id === id);
    fightScene.start(r(app.me).look, r(foeId).look, r(app.me).name, r(foeId).name, fight.a === app.me);
  }
  for (const e of s.ev) onEvent(e);
  app.fight = fight ?? null;
  if (app.screen === 'game') show('game');

  if (s.phase !== prevPhase) {
    if (s.phase === PHASE.OVER) setTimeout(() => showOver(s), 1200);
  }
  updateHud(s, me);
  pickMusic(s, me);
}

function pickMusic(s, me) {
  if (s.phase === PHASE.OVER) return audio.music('victory');
  if (app.fight) return audio.music('fight');
  if (!me) return;
  audio.music(s.phase === PHASE.GATHER ? 'gather' : s.phase === PHASE.HUNT ? 'hunt' : 'escape');
}

function onEvent(e) {
  const name = (id) => app.roster.find((r) => r.id === id)?.name ?? '';
  switch (e.kind) {
    case 'say':
      world.say(e.id, e.text);
      if (!audio.voice(e.text) && e.id === app.me) audio.sfx('boing');
      break;
    case 'cutscene':
      world.startCutscene(e);
      $('cutscene').classList.remove('hidden');
      document.body.classList.add('cine');
      $('cut-caption').textContent = e.caption;
      if (e.scene !== 'bedSpringFlight') audio.sfx(SCENE_SFX[e.scene] ?? 'boing');
      clearTimeout(app.cutVoiceTimer);
      if (e.scene === 'honeyPour') app.cutVoiceTimer = setTimeout(() => audio.voice(e.line, 0.7), Math.round(e.ms * 0.63));
      else if (e.scene === 'door' || e.scene === 'gates') audio.voice(e.caption);
      else if (e.scene === 'bedSpringFlight') app.cutVoiceTimer = setTimeout(() => audio.voice(e.line), Math.round(e.ms * 0.19));
      else if (
        ['glassesFound', 'glassesEmpty', 'honeyFound', 'honeyStepped', 'batteryFound', 'batteryShock', 'springFound'].includes(e.scene)
      )
        audio.voice(e.line);
      else if (e.victim && e.scene !== 'batteryPlace')
        setTimeout(() => audio.sfx(Math.random() < 0.5 ? 'rimshot' : 'wahwah'), Math.max(0, e.ms - 700));
      clearTimeout(app.cutTimer);
      app.cutTimer = setTimeout(() => {
        $('cutscene').classList.add('hidden');
        document.body.classList.remove('cine');
      }, e.ms);
      break;
    case 'search':
      world.shakeFurniture(e.f);
      if (e.id === app.me) audio.sfx('dig');
      break;
    case 'searched':
      if (e.found.some((type) => ['hintGlasses', 'honeyBonus', 'doorBattery', 'bedSpring'].includes(type))) break;
      if (e.found.length) {
        audio.sfx('pickup');
        toast(`Нашёл: ${e.found.map((t) => ITEMS[t].icon).join(' ')}`);
      } else {
        toast('Пусто… 🕸️');
      }
      break;
    case 'keysTaken':
      if (e.from === app.me) toast(`Мишка ${name(e.to)} забрал твои ключи 🔑×${e.n}!`, 2500);
      else if (e.to === app.me) toast(`Ты забрал ключи 🔑×${e.n}!`, 2500);
      break;
    case 'dropped':
      if (e.id === app.me) toast(`От смеха выронил ${ITEMS[e.item].icon}!`);
      break;
    case 'skate':
      audio.sfx('slip');
      break;
    case 'needkit':
      toast(`Выход пустит только с ${KEYS_NEEDED} ключами 🔑`, 2500);
      break;
    case 'key':
      if (e.id === app.me) {
        audio.sfx('pickup');
        toast(`🔑 Ключ! ${e.keys}/${KEYS_NEEDED}`, 1800);
      } else if (e.keys >= KEYS_NEEDED - 1) {
        toast(`Осторожно: у мишки ${name(e.id)} уже ${e.keys} 🔑!`, 2200);
      }
      break;
    case 'pickup':
      if (e.id === app.me) {
        audio.sfx('pickup');
        toast(`${ITEMS[e.item].icon} ${ITEMS[e.item].label}: ${ITEMS[e.item].hint}`);
      }
      break;
    case 'placed': {
      world.placed(e.id, e.item, e.x, e.y);
      // Loud for the bear placing it, faint for anyone close enough to overhear.
      const me = app.state?.players.find((p) => p.id === app.me);
      const near = me && Math.hypot(me.x - e.x, me.y - e.y) < 4;
      if (e.id === app.me || near) audio.sfx(e.item === 'bedSpring' ? 'place' : `place_${e.item}`, e.id === app.me ? 1 : 0.35);
      break;
    }
    case 'occupied':
      toast('Тут уже что-то есть');
      audio.sfx('nope');
      break;
    case 'hint':
      toast(`${ITEMS[e.item].icon} ${ITEMS[e.item].hint}`);
      break;
    case 'phase':
      if (e.phase === PHASE.HUNT) toast('Обыскивай мебель и ищи 4 ключа!', 3000);
      break;
    case 'fight':
      if (e.a === app.me || e.b === app.me) audio.sfx('gong');
      break;
    case 'hit':
      if (e.by === app.me || e.to === app.me) {
        fightScene.onEvent(e, app.me);
        audio.sfx(e.crit ? 'crit' : (DUEL_HIT_SFX[e.move] ?? 'slap'));
      }
      break;
    case 'blocked':
      if (e.by === app.me || e.to === app.me) {
        fightScene.onEvent(e, app.me);
        audio.sfx('block');
      }
      break;
    case 'needbed':
      toast('Подойди к кровати, чтобы поставить пружину');
      break;
    case 'bedOccupied':
      toast('Эта кровать уже занята');
      break;
    case 'needdoor':
      toast('Подойди к двери, чтобы поставить ловушку');
      break;
    case 'needfurniture':
      toast('Ловушку можно спрятать только в мебель — подойди к ней');
      audio.sfx('nope');
      break;
    case 'fightEnd':
      if (e.a === app.me || e.b === app.me) {
        fightScene.outro(!e.loser ? 'draw' : e.loser === app.me ? 'lose' : 'win', e.scores, e.keys);
        app.outroUntil = performance.now() + (e.keys ? 2300 : 1600);
      }

      break;
    case 'free':
      if (e.id === app.me) toast('Свобода!');
      break;
    case 'left':
      toast(`${name(e.id)} ушёл`);
      break;
    case 'over':
      app.over = e;
      break;
    default:
      break;
  }
}

function showOver(s) {
  if (app.state?.phase !== PHASE.OVER) return;
  const e = app.over ?? { winner: s.winner, reason: 'last' };
  const won = e.winner === app.me;
  $('over-title').textContent = !e.winner ? 'Ничья!' : won ? 'Ты победил! 🏆' : `Победил ${e.name ?? ''}!`;
  $('over-reason').textContent = REASONS[e.reason] ?? '';
  show('over');
}

function updateHud(s, me) {
  if (!me) return;
  // A pie in the face covers your own screen in cream until it drips away.
  $('pie').style.opacity = me.blind > 0 ? Math.min(1, me.blind / 1500) : 0;
  const selected = s.inv[s.sel]?.type;
  for (const { type, button, count } of inventorySlots) {
    const quantity = s.inv.filter((item) => item.type === type).length;
    button.classList.toggle('hidden', quantity === 0);
    button.setAttribute('aria-pressed', String(type === selected));
    count.textContent = `×${quantity}`;
  }
  $('phase-name').textContent = PHASE_NAMES[s.phase] ?? '';
  // There is no clock any more; the banner shows how many keys you hold instead.
  $('phase-timer').textContent = s.phase === PHASE.OVER ? '' : `🔑 ${me.keys ?? 0}/${KEYS_NEEDED}`;
  document.querySelector('.phase').classList.toggle('urgent', s.phase === PHASE.ESCAPE);
  $('spectate').classList.toggle('hidden', me.alive || s.phase === PHASE.OVER);

  const keySig = String(me.keys ?? 0);
  const keyBox = $('kit');
  if (keyBox.dataset.sig !== keySig || !keyBox.children.length) {
    keyBox.dataset.sig = keySig;
    keyBox.innerHTML = Array.from({ length: KEYS_NEEDED }, (_, i) => `<span class="${i < (me.keys ?? 0) ? 'got' : ''}">🔑</span>`).join('');
  }
  const nearPiece =
    app.pred && me.alive && me.state === 'free' && !app.fight ? world.nearestFurniture(app.pred, FURNITURE_RULES.reach) : null;
  const placeTrap = $('btn-a');
  const needsDoor = selected === 'doorBattery' && (!app.maze || !app.pred || !nearestDoor(app.maze, app.pred, DOOR_SHOCK.reach));
  const needsBed = selected === 'bedSpring' && (!app.pred || !world.nearestFurniture(app.pred, FURNITURE_RULES.reach, 'bed'));
  placeTrap.disabled =
    !app.fight && (!selected || needsDoor || needsBed || !me.alive || me.state !== 'free' || s.frozen || s.phase === PHASE.OVER);
  placeTrap.classList.toggle('ready', !app.fight && !placeTrap.disabled);
  $('a-label').textContent = app.fight ? 'удар' : needsDoor ? 'к двери' : needsBed ? 'к кровати' : 'поставить ловушку';
  $('b-label').textContent = app.fight ? 'пинок' : 'обыскать';
  $('btn-b').classList.toggle('dim', !app.fight && !nearPiece);
}

// --- Loop ----------------------------------------------------------------------------

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  world.resize(w, h);
  fightScene.resize(w, h);
  pCam.aspect = w / h;
  pCam.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const s = app.state;

  if (app.screen === 'game' || app.screen === 'over') {
    if (s && app.pred && !s.frozen && (s.phase === PHASE.GATHER || s.phase === PHASE.HUNT || s.phase === PHASE.ESCAPE)) {
      const me = s.players.find((p) => p.id === app.me);
      const raw = moveVector();
      // Under the potion the server swaps the stick round, so prediction must too.
      const v = me?.conf ? { x: -raw.x, y: -raw.y } : raw;
      if (me?.state === 'free' && (v.x || v.y) && !app.fight) {
        world.steer(Math.atan2(v.y, v.x), dt);
        let speed = PLAYER.speed;
        if (me.fast) speed *= PICKUP.speedFactor;
        if (me.slow) speed *= TRAP.magnet.slowFactor;
        const r = move(app.maze, app.pred, v.x * speed * dt, v.y * speed * dt, PLAYER.radius, s.phase);
        app.pred = { x: r.x, y: r.y };
        const p = world.players.get(app.me);
        if (p) p.dir = Math.atan2(v.y, v.x);
      }
      world.predictMe(app.me, app.pred);
    }
    if (now - app.lastInput >= TICK_MS) {
      app.lastInput = now;
      const v = moveVector();
      net.send({
        t: 'input',
        mx: round(v.x),
        my: round(v.y),
        a: controls.a,
        b: controls.b,
        s: controls.s,
        bh: controls.bHeld,
        gd: controls.guard,
      });
    }
    if (inFight() && !world.cutscene) {
      fightScene.update(now, dt, app.fight, app.me);
    } else {
      const winner = s?.phase === PHASE.OVER ? s.winner : null;
      if (winner) {
        const w = world.players.get(winner);
        if (w) w.override = { y: 0, mode: 'dance', spin: 0, scaleY: 1, scale: 1 };
      }
      world.update(now, dt, s, app.me, winner ?? spectateTarget(s));
      drawMinimap();
      updateRoomLabel();
    }
  } else if (app.screen === 'lobby' || app.screen === 'home') {
    if (previewBear) {
      previewBear.rotation.y = Math.sin(now / 1400) * 0.6;
      animateBear(previewBear, now / 1000, 0, 'dance');
      const wide = pCam.aspect > 1;
      pCam.position.set(wide ? 2.1 : 0, 1.7, wide ? 8.2 : 9);
      pCam.lookAt(wide ? 2.1 : 0, 1.0, 0);
      previewBear.position.x = wide ? -0.6 : 0;
      renderer.render(preview, pCam);
    } else {
      renderer.setClearColor('#2a1d4e');
      renderer.clear();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// The duel stays on screen a moment after it ends, for the winner's dance.
function inFight() {
  return Boolean(app.fight) || performance.now() < (app.outroUntil ?? 0);
}

// In the maze the stick is camera-relative. In a fight it is left/right on screen, flipped
// for the bear the server places on the right, so pushing right always walks right.
function moveVector() {
  const raw = controls.vector();
  if (app.fight) return { x: raw.x * (app.fight.a === app.me ? 1 : -1), y: raw.y };
  return world.inputToWorld(raw.x, raw.y);
}

// Dragging anywhere outside the controls turns the camera.
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (app.screen !== 'game' || app.fight) return;
  drag = { id: e.pointerId, x: e.clientX };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  world.rotate((e.clientX - drag.x) * 0.01);
  drag.x = e.clientX;
});
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => (drag = null));

// Draw the maze once per round and overlay live markers.
const mini = $('minimap');
const miniBase = document.createElement('canvas');
function buildMinimap() {
  const m = app.maze;
  const px = 5;
  miniBase.width = miniBase.height = mini.width = mini.height = m.size * px;
  const g = miniBase.getContext('2d');
  for (let y = 0; y < m.size; y++) {
    for (let x = 0; x < m.size; x++) {
      const t = m.tiles[y * m.size + x];
      g.fillStyle = t === TILE.WALL ? '#2f7a2c' : t === TILE.EXIT ? '#ffd23f' : t === TILE.FLOOR ? '#e8f4d0' : '#c08a4a';
      g.fillRect(x * px, y * px, px, px);
    }
  }
}
// A room's name shows briefly whenever your bear walks into it.
const ROOM_ICONS = { hall: '🚪', kitchen: '🍳', bedroom: '🛏️', library: '📚', garden: '🐝', storage: '📦' };
let lastRoom = null;
function updateRoomLabel() {
  if (!app.maze || !app.pred) return;
  const room = roomAt(app.maze, app.pred.x, app.pred.y);
  const key = room ? `${room.rx},${room.ry},${Math.floor(app.pred.x / app.maze.q)},${Math.floor(app.pred.y / app.maze.q)}` : null;
  if (key === lastRoom) return;
  lastRoom = key;
  if (!room) return;
  const label = $('room-label');
  label.textContent = `${ROOM_ICONS[room.theme]} ${THEMES[room.theme].label}`;
  label.classList.add('show');
  clearTimeout(app.roomTimer);
  app.roomTimer = setTimeout(() => label.classList.remove('show'), 1600);
}

function drawMinimap() {
  if (!app.maze || !app.pred) return;
  if (miniBase.width !== app.maze.size * 5) buildMinimap();
  const g = mini.getContext('2d');
  g.drawImage(miniBase, 0, 0);
  g.fillStyle = '#ffd23f';
  g.strokeStyle = '#1d1433';
  g.lineWidth = 2;
  for (const [kx, ky] of app.state?.keyHints ?? []) {
    g.beginPath();
    g.arc(kx * 5, ky * 5, 5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  const x = app.pred.x * 5;
  const y = app.pred.y * 5;
  g.fillStyle = '#ff4d5e';
  g.beginPath();
  g.arc(x, y, 4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#1d1433';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + Math.cos(world.camYaw) * 9, y + Math.sin(world.camYaw) * 9);
  g.stroke();
  // A stinky bear gives itself away on everyone's map.
  for (const p of app.state?.players ?? []) {
    if (!p.stink || p.id === app.me || !p.alive) continue;
    g.fillStyle = '#7ec23a';
    g.beginPath();
    g.arc(p.x * 5, p.y * 5, 5, 0, Math.PI * 2);
    g.fill();
  }
}

// A bear that is out watches whoever is still playing.
function spectateTarget(s) {
  const me = s?.players.find((p) => p.id === app.me);
  if (!me || me.alive) return null;
  return s.players.find((p) => p.alive)?.id ?? null;
}

function round(n) {
  return Math.round(n * 100) / 100;
}

function loadLook() {
  try {
    const l = JSON.parse(localStorageGet('look'));
    if (l && LOOK_SLOTS.every((k) => typeof l[k] === 'string')) return l;
  } catch {
    /* first visit */
  }
  return randomLook();
}

// Handles for headless play-tests to read game state; nothing in the game uses them.
window.__trapBears = { app, world };
show('home');
audio.music('menu');
