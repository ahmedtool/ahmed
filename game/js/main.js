// ساحل الريم — الحلقة الرئيسية: اللاعب، الكاميرا، الشرطة، الذكاء الاصطناعي، الواجهة
import * as THREE from '../vendor/three.module.js';
import {
  buildWorld, world, N, BLOCK, ROAD, HALF, LOT, lotCenter, roadLine, BEACH_X,
  resolveCircle, segmentBlocked, rayBuildings, pointBlocked,
  nodeNeighbors, nearestNode, nodeXZ, stepToward, randomRoadPoint, laneOffset, nodeIndex,
  LM, bridgeY, onIsland, loadLandmark,
} from './world.js';
import { createCar, stepCar, burnCar, syncCar, makePedMesh, animatePed, loadCharacter, loadCarModels, upgradeCarMesh, CAR_TYPES } from './entities.js';
import { MISSIONS } from './missions.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

// ================= الإعداد =================
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const sky = new THREE.Color(0x9fd3f0);
scene.background = sky.clone();
scene.fog = new THREE.Fog(sky.clone(), 140, 650);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 1200);

const hemi = new THREE.HemisphereLight(0xdfefff, 0xb59a6a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 300 });
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

buildWorld(scene);

// ================= الحالة =================
const SAVE_KEY = 'reem-coast-save-v1';
const PACKAGE_SPOTS = [
  [-290, -290], [HALF + 50, -250], [HALF + 55, 260], [-290, 290], [lotCenter(3) + 6, lotCenter(3) - 20],
  [lotCenter(7) + 25, lotCenter(0) - 25], [lotCenter(0) - 25, lotCenter(3)], [roadLine(4), roadLine(8) + 12],
  [lotCenter(6) + 25, lotCenter(4) + 25], [lotCenter(2) - 25, lotCenter(7) + 25], [880, -110], [lotCenter(4) - 24, lotCenter(4) + 24],
];
let save = loadSave();
function loadSave() {
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s) return s; } catch (e) {}
  return { next: 0, money: 250, smg: false, packages: [] };
}
function writeSave() { save.money = Math.floor(money); try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

let money = save.money;
let wanted = 0, wantedUnseen = 0, bustT = 0;
let state = 'menu';
let dayT = 0.4;           // 0..1 (0.25 شروق, 0.5 ظهر, 0.75 غروب)
const cars = [], peds = [], pickups = [], effects = [];
const keys = {};
let mouseDown = false, rightDown = false, lastMouseMove = 0;
let camYaw = Math.PI, camPitch = 0.22;
let weapon = 'pistol';
let holstered = false;   // السلاح مخفي؟
let mission = null;
let beaconArmed = true;

const playerParts = makePedMesh({ skin: 0xc68c5a, shirt: 0x2a2a30, pants: 0xf2f2ee, gun: true, style: 'saudi' });
scene.add(playerParts.group);
const player = {
  pos: world.landmarks.safehouse.clone(), facing: Math.PI, health: 100, car: null,
  parts: playerParts, phase: 0, moveSpeed: 0, vel: new THREE.Vector3(), aimPitch: 0, aimT: 0, shootCd: 0, dead: false, hurtT: 0, knock: new THREE.Vector3(),
};
// مجسّمات السيارات: تُستبدل بها السيارات الموجودة بعد التحميل
loadCarModels('assets/cars.json').then(() => { for (const c of cars) upgradeCarMesh(c, scene); })
  .catch((e) => console.warn('تعذّر تحميل السيارات', e));
// أبراج الماسة والجسر
loadLandmark(scene, GLTFLoader, 'assets/landmark.json').catch((e) => console.warn('تعذّر تحميل الأبراج', e));
let lmVisited = false;
// شخصية اللاعب المخصّصة (إذا فشل التحميل تبقى الشخصية المبنية بالكود)
loadCharacter('assets/player.json').then((parts) => {
  const old = player.parts.group;
  parts.group.visible = old.visible;
  parts.group.position.copy(old.position); parts.group.rotation.copy(old.rotation);
  scene.remove(old); scene.add(parts.group);
  player.parts = parts;
}).catch((e) => console.warn('تعذّر تحميل الشخصية', e));

// ================= الصوت =================
let actx = null, engineOsc = null, engineGain = null, engineSub = null, engineFilter = null, skidGain = null, sirenOsc = null, sirenGain = null;
function initAudio() {
  if (actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = actx.createOscillator(); engineOsc.type = 'sawtooth';
    const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    engineGain = actx.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(f).connect(engineGain).connect(actx.destination); engineOsc.start();
    engineSub = actx.createOscillator(); engineSub.type = 'square';
    const g2 = actx.createGain(); g2.gain.value = 0.5;
    engineSub.connect(g2).connect(f); engineSub.start();
    engineFilter = f;
    // صرير الإطارات: ضوضاء متكررة بمرشّح
    const len = actx.sampleRate * 2, b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = actx.createBufferSource(); src.buffer = b; src.loop = true;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 3;
    skidGain = actx.createGain(); skidGain.gain.value = 0;
    src.connect(bp).connect(skidGain).connect(actx.destination); src.start();
    sirenOsc = actx.createOscillator(); sirenOsc.type = 'square';
    sirenGain = actx.createGain(); sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain).connect(actx.destination); sirenOsc.start();
  } catch (e) { actx = null; }
}
function noise(dur, vol, freq) {
  if (!actx) return;
  const len = Math.floor(actx.sampleRate * dur), b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  const s = actx.createBufferSource(); s.buffer = b;
  const f = actx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = actx.createGain(); g.gain.value = vol;
  s.connect(f).connect(g).connect(actx.destination); s.start();
}
function sfx(name, vol = 1) {
  if (!actx) return;
  if (name === 'shot') noise(0.18, 0.35 * vol, 2500);
  if (name === 'boom') noise(1.2, 0.8 * vol, 500);
  if (name === 'hit') noise(0.12, 0.25 * vol, 900);
  if (name === 'ding' || name === 'cash') {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = name === 'ding' ? 880 : 1320; o.type = 'triangle';
    g.gain.setValueAtTime(0.18, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.4);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.4);
  }
}

// ================= أدوات =================
const tmpV = new THREE.Vector3();
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const playerPos = () => (player.car ? player.car.pos : player.pos);
const fmt = (n) => '$' + Math.floor(n).toLocaleString('en-US');

function groundY(x, z) {
  const by = bridgeY(x, z);
  if (by !== null) return by;
  if (onIsland(x, z)) return 0.12;
  const span = N * BLOCK / 2 + ROAD / 2;
  if (Math.abs(x) > span || Math.abs(z) > span) return 0;
  const mx = ((x + HALF) % BLOCK + BLOCK) % BLOCK, mz = ((z + HALF) % BLOCK + BLOCK) % BLOCK;
  return Math.min(mx, BLOCK - mx) > ROAD / 2 && Math.min(mz, BLOCK - mz) > ROAD / 2 ? 0.25 : 0;
}

function toLocal(car, x, z) {
  const dx = x - car.pos.x, dz = z - car.pos.z, c = Math.cos(car.heading), s = Math.sin(car.heading);
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}
function pushOutOfCar(pos, r, car) {
  const { lx, lz } = toLocal(car, pos.x, pos.z);
  const hw = car.T.wid / 2 + r, hl = car.T.len / 2 + r;
  if (Math.abs(lx) >= hw || Math.abs(lz) >= hl) return false;
  const px = hw - Math.abs(lx), pz = hl - Math.abs(lz);
  let nlx = lx, nlz = lz;
  if (px < pz) nlx = Math.sign(lx || 1) * hw; else nlz = Math.sign(lz || 1) * hl;
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  pos.x = car.pos.x + nlx * c + nlz * s;
  pos.z = car.pos.z - nlx * s + nlz * c;
  return true;
}

// ================= المؤثرات =================
const smokeGeo = new THREE.SphereGeometry(1, 8, 6);
function addEffect(mesh, life, update) { scene.add(mesh); effects.push({ mesh, t: 0, life, update }); }
function smoke(x, y, z, color = 0x555555, size = 1) {
  const m = new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
  m.position.set(x, y, z); m.scale.setScalar(size * 0.5);
  addEffect(m, 1.6, (e, k) => { m.position.y += 0.03; m.scale.setScalar(size * (0.5 + k * 1.5)); m.material.opacity = 0.6 * (1 - k); });
}
function tracer(a, b) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b]);
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true }));
  addEffect(l, 0.07, (e, k) => { l.material.opacity = 1 - k; });
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
  f.position.copy(a); addEffect(f, 0.05, () => {});
}
function spark(p) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffaa }));
  m.position.copy(p); addEffect(m, 0.12, (e, k) => m.scale.setScalar(1 + k * 2));
}
function blood(p) {
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 4, 3), new THREE.MeshBasicMaterial({ color: 0x8b0000 }));
    m.position.copy(p); const v = new THREE.Vector3(rnd(-1, 1), rnd(0, 2), rnd(-1, 1));
    addEffect(m, 0.4, (e, k, dt) => { m.position.addScaledVector(v, dt * 2); v.y -= dt * 9; });
  }
}
function explosion(p) {
  sfx('boom');
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff8c1a, transparent: true }));
  m.position.copy(p).setY(1.5);
  addEffect(m, 0.7, (e, k) => { m.scale.setScalar(1 + k * 7); m.material.opacity = 1 - k; m.material.color.setHSL(0.08 - k * 0.08, 1, 0.55 - k * 0.3); });
  for (let i = 0; i < 8; i++) smoke(p.x + rnd(-2, 2), 1 + rnd(0, 2), p.z + rnd(-2, 2), 0x333333, 2.2);
  // ضرر في المحيط
  for (const pd of peds) if (!pd.dead && pd.pos.distanceTo(p) < 8) killPed(pd, true);
  if (!player.dead) {
    const d = playerPos().distanceTo(p);
    if (d < 8) damagePlayer(player.car && player.car.dead ? 200 : 90 * (1 - d / 8));
  }
  for (const c of cars) if (!c.dead && c.pos.distanceTo(p) < 7 && c.pos.distanceTo(p) > 0.1) damageCar(c, 45, false);
  shake = 1;
}
let shake = 0;

// ================= السيارات =================
function spawnCar(type, x, z, heading, opts = {}) {
  const c = createCar(scene, type, x, z, heading, opts.color ?? null);
  c.mission = !!opts.mission;
  c.parked = !!opts.parked;
  cars.push(c);
  if (mission && opts.mission) mission.spawned.push(c);
  return c;
}
function removeCar(c) {
  scene.remove(c.mesh);
  const i = cars.indexOf(c); if (i >= 0) cars.splice(i, 1);
}
function damageCar(c, amount, byPlayer) {
  if (c.dead) return;
  c.health -= amount;
  if (byPlayer && c.type === 'police') raiseWanted(2);
  if (c.health <= 0) {
    burnCar(c); c.burnTime = 6; explosion(c.pos);
    if (c.ai && c.ai.driverPed !== false) c.ai = null;
    if (byPlayer && c.type === 'police') raiseWanted(Math.min(5, wanted + 1));
  }
}

// ---------- ذكاء السيارات ----------
function steerTo(car, x, z) {
  const desired = Math.atan2(x - car.pos.x, z - car.pos.z);
  return clamp(wrap(desired - car.heading) * 2.2, -1, 1);
}
function obstacleAhead(car, range) {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
  const check = (x, z, w) => {
    const dx = x - car.pos.x, dz = z - car.pos.z;
    const f = dx * fx + dz * fz;
    if (f < 1 || f > range) return false;
    return Math.abs(dx * fz - dz * fx) < w;
  };
  const pp = playerPos();
  if (check(pp.x, pp.z, 2.4)) return true;
  for (const o of cars) if (o !== car && Math.abs(o.pos.x - car.pos.x) < range && Math.abs(o.pos.z - car.pos.z) < range && check(o.pos.x, o.pos.z, 2.2)) return true;
  for (const p of peds) if (!p.dead && Math.abs(p.pos.x - car.pos.x) < range && check(p.pos.x, p.pos.z, 1.8)) return true;
  return false;
}
function followLane(car, dt, cruise, chooser, brakeForObstacles = true) {
  const ai = car.ai;
  const a = nodeXZ(ai.from), b = nodeXZ(ai.to), off = laneOffset(ai.from, ai.to);
  const ax = a.x + off.x, az = a.z + off.z, bx = b.x + off.x, bz = b.z + off.z;
  const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
  const t = (car.pos.x - ax) * dx + (car.pos.z - az) * dz;
  if (t > L - 6) {
    const nbs = nodeNeighbors(ai.to).filter((n) => n !== ai.from);
    ai.from = ai.to; ai.to = chooser(nbs, ai);
    return;
  }
  const look = Math.min(t + 7 + Math.abs(car.speed) * 0.3, L);
  car.input.steer = steerTo(car, ax + dx * look, az + dz * look);
  let target = t > L - 22 ? Math.min(cruise, 9) : cruise;
  if (brakeForObstacles && obstacleAhead(car, 8 + car.speed * 0.6)) target = 0;
  car.input.throttle = car.speed < target - 0.5 ? 1 : (car.speed > target + 1.5 ? -1 : 0);
  car.input.brake = target === 0 ? 1 : 0;
}
// السرعة الآمنة لدخول منعطف بزاوية turn بعد مسافة d (حد التماسك + مسافة الفرملة)
function cornerSpeed(turn, d) {
  const vs = turn < 0.3 ? 99 : turn < 0.9 ? 19 : 11;
  return Math.sqrt(vs * vs + 2 * 8 * Math.max(0, d - 4));
}
function navigateTo(car, tx, tz, dt, maxThrottle = 1, then = null) {
  const ai = car.ai;
  const path = [];
  const direct = Math.hypot(tx - car.pos.x, tz - car.pos.z) < 55 && !segmentBlocked(car.pos, { x: tx, z: tz }, 1, 1);
  if (!direct) {
    const goal = nearestNode(tx, tz);
    const fwdX = Math.sin(car.heading), fwdZ = Math.cos(car.heading);
    const passed = (n) => { const q = nodeXZ(n), dx = q.x - car.pos.x, dz = q.z - car.pos.z, dd = Math.hypot(dx, dz);
      return dd < 9 || (dd < 22 && dx * fwdX + dz * fwdZ < 0); };
    if (ai.nav == null || passed(ai.nav)) {
      const cur = nearestNode(car.pos.x, car.pos.z);
      ai.nav = passed(cur) ? stepToward(cur, goal) : cur;
      if (ai.nav === cur && cur === goal && passed(cur)) ai.nav = null;
    }
    // المسار القادم حتى ٤ تقاطعات لتقدير الفرملة قبل المنعطفات
    let n = ai.nav;
    for (let k = 0; k < 5 && n != null; k++) {
      const q = nodeXZ(n); path.push(q);
      if (n === goal) { path.push({ x: tx, z: tz }); if (then) path.push(then); break; }
      n = stepToward(n, goal);
    }
  } else { ai.nav = null; path.push({ x: tx, z: tz }); if (then) path.push(then); }
  const g = path[0] || { x: tx, z: tz };
  car.input.steer = steerTo(car, g.x, g.z);
  const ang = Math.abs(wrap(Math.atan2(g.x - car.pos.x, g.z - car.pos.z) - car.heading));
  let vmax = 99, prev = car.pos, dist = 0;
  for (let k = 0; k + 1 < path.length; k++) {
    const p = path[k], q = path[k + 1];
    dist += Math.hypot(p.x - prev.x, p.z - prev.z);
    if (Math.hypot(q.x - p.x, q.z - p.z) < 1) continue;
    const turn = Math.abs(wrap(Math.atan2(q.x - p.x, q.z - p.z) - Math.atan2(p.x - prev.x, p.z - prev.z)));
    vmax = Math.min(vmax, cornerSpeed(turn, dist));
    prev = p;
  }
  // الهدف خلفنا أو بجانبنا: خفّف حتى يكفي نصف قطر الدوران
  if (ang > 0.45) vmax = Math.min(vmax, Math.max(5, 24 * (1 - ang / 1.9)));
  const v = car.speed;
  car.input.throttle = v > vmax + 1.5 ? -1 : v > vmax - 0.5 ? 0 : maxThrottle;
  car.input.brake = 0;
  car.input.handbrake = 0;
}
function unstick(car, dt) {
  if (car.reverseT > 0) {
    car.reverseT -= dt; car.input.throttle = -1; car.input.steer = -car.input.steer; car.input.brake = 0; return true;
  }
  if (car.input.throttle > 0 && Math.abs(car.speed) < 1.5) car.stuck += dt; else car.stuck = Math.max(0, car.stuck - dt);
  if (car.stuck > 1.3) { car.stuck = 0; car.reverseT = 1.1; }
  return false;
}
function updateAICar(car, dt) {
  const ai = car.ai;
  car.input.handbrake = 0;
  // السائق ينتظر (اللاعب يقترب من الباب)
  if (ai.held > 0) { ai.held -= dt; car.input.throttle = 0; car.input.brake = 1; car.input.steer = 0; return; }
  if (ai.mode === 'traffic') {
    followLane(car, dt, ai.cruise, (nbs) => nbs[Math.floor(Math.random() * nbs.length)]);
  } else if (ai.mode === 'flee') {
    const pp = playerPos();
    followLane(car, dt, 36, (nbs) => {
      let best = nbs[0], bd = -1;
      for (const n of nbs) { const p = nodeXZ(n); const d = Math.hypot(p.x - pp.x, p.z - pp.z) + Math.random() * 40; if (d > bd) { bd = d; best = n; } }
      return best;
    }, false);
    if (!unstick(car, dt)) {}
  } else if (ai.mode === 'chase') {
    const pp = playerPos();
    const d = Math.hypot(pp.x - car.pos.x, pp.z - car.pos.z);
    navigateTo(car, pp.x, pp.z, dt);
    if (d < 9) { car.input.throttle = car.speed > 4 ? -1 : 0; car.input.brake = 1; }
    unstick(car, dt);
  } else if (ai.mode === 'race') {
    const p = ai.points[Math.min(ai.idx, ai.points.length - 1)];
    const ahead = ai.idx - (mission?.cp ?? 0);
    navigateTo(car, p.x, p.z, dt, ahead > 0 ? 0.75 : 1, ai.points[ai.idx + 1]);
    if (Math.hypot(p.x - car.pos.x, p.z - car.pos.z) < 10) {
      ai.idx++;
      if (ai.idx >= ai.points.length && mission) { mission.racerFinished = true; }
    }
    unstick(car, dt);
  }
}

// ================= المشاة =================
function lotPerimeter(i, j) {
  const cx = lotCenter(i), cz = lotCenter(j), h = LOT / 2 - 1.8;
  return [[cx - h, cz - h], [cx + h, cz - h], [cx + h, cz + h], [cx - h, cz + h]];
}
function spawnPed(x, z, opts = {}) {
  const parts = makePedMesh(opts.look || {});
  scene.add(parts.group);
  const p = {
    kind: 'ped', pos: new THREE.Vector3(x, 0, z), heading: rnd(0, 6.28), parts, phase: rnd(0, 6),
    moveSpeed: 0, state: 'walk', health: opts.health ?? 40, dead: false, deadT: 0, hostile: !!opts.hostile,
    fleeT: 0, threat: new THREE.Vector3(), shootCd: rnd(1, 2), aiming: false, mission: !!opts.mission,
    lot: opts.lot, corner: 0, dir: Math.random() < 0.5 ? 1 : -1, speed: rnd(1.2, 1.7),
  };
  peds.push(p);
  return p;
}
function spawnEnemy(x, z, opts = {}) {
  const e = spawnPed(x, z, {
    hostile: true, health: 70, mission: true,
    look: { shirt: opts.guard ? 0x1b2631 : 0x922b21, pants: 0x17202a, headwear: opts.guard ? 0x1b2631 : 0x111111, gun: true },
  });
  e.state = 'attack';
  if (mission) mission.spawned.push(e);
  return e;
}
function removePed(p) { scene.remove(p.parts.group); const i = peds.indexOf(p); if (i >= 0) peds.splice(i, 1); }
function killPed(p, byPlayer) {
  if (p.dead) return;
  p.dead = true; p.health = 0; p.moveSpeed = 0;
  blood(tmpV.set(p.pos.x, 1.2, p.pos.z));
  if (byPlayer && !p.hostile) {
    raiseWanted(1);
    if (nearestPoliceDist() < 70) raiseWanted(wanted + 1);
    scarePeds(p.pos, 30);
  }
  if (byPlayer && p.hostile && Math.random() < 0.5) spawnPickup(p.pos.x + 0.5, p.pos.z, 'cash', 40 + Math.floor(Math.random() * 60));
}
function damagePed(p, dmg, byPlayer) {
  p.health -= dmg;
  blood(tmpV.set(p.pos.x, 1.3, p.pos.z));
  if (p.health <= 0) killPed(p, byPlayer);
  else if (!p.hostile) { p.state = 'flee'; p.fleeT = 8; p.threat.copy(playerPos()); }
}
function scarePeds(at, r) {
  for (const p of peds) if (!p.dead && !p.hostile && p.pos.distanceTo(at) < r) { p.state = 'flee'; p.fleeT = rnd(6, 10); p.threat.copy(at); }
}
function updatePed(p, dt) {
  if (p.dead) { animatePed(p, dt); return; }
  let mvx = 0, mvz = 0, sp = 0;
  const pp = playerPos();
  if (p.state === 'walk') {
    const per = lotPerimeter(p.lot[0], p.lot[1]);
    const t = per[p.corner];
    const dx = t[0] - p.pos.x, dz = t[1] - p.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.8) p.corner = (p.corner + p.dir + 4) % 4;
    else { mvx = dx / d; mvz = dz / d; sp = p.speed; }
  } else if (p.state === 'flee') {
    const dx = p.pos.x - p.threat.x, dz = p.pos.z - p.threat.z, d = Math.hypot(dx, dz) || 1;
    mvx = dx / d; mvz = dz / d; sp = 5.5;
    p.fleeT -= dt;
    if (p.fleeT <= 0) {
      p.state = 'walk';
      p.lot = [clamp(Math.floor((p.pos.x + HALF) / BLOCK), 0, N - 1), clamp(Math.floor((p.pos.z + HALF) / BLOCK), 0, N - 1)];
      p.corner = 0;
    }
  } else if (p.state === 'attack') {
    const dx = pp.x - p.pos.x, dz = pp.z - p.pos.z, d = Math.hypot(dx, dz);
    p.heading = Math.atan2(dx, dz);
    const los = d < 50 && !segmentBlocked(p.pos, pp, 1.5, 1.5);
    if (d > 13 || !los) { mvx = dx / d; mvz = dz / d; sp = d > 40 ? 4.5 : 3; }
    else { const s = Math.sin(performance.now() / 900 + p.phase) > 0 ? 1 : -1; mvx = -dz / d * s; mvz = dx / d * s; sp = 1.2; }
    p.aiming = los && d < 45;
    p.shootCd -= dt;
    if (p.aiming && p.shootCd <= 0 && !player.dead) {
      p.shootCd = rnd(0.9, 1.6);
      const from = new THREE.Vector3(p.pos.x, 1.45, p.pos.z);
      const miss = 1 - clamp(0.5 - d / 120 - (player.car ? Math.abs(player.car.speed) / 80 : 0), 0.12, 0.5);
      const to = new THREE.Vector3(pp.x + rnd(-1, 1) * miss * 2, 1.2, pp.z + rnd(-1, 1) * miss * 2);
      tracer(from, to); sfx('shot', 0.4);
      if (Math.random() > miss) {
        if (player.car) damageCar(player.car, 6, false); else damagePlayer(7);
      }
    }
  }
  if (p.state !== 'attack' && sp > 0) p.heading += wrap(Math.atan2(mvx, mvz) - p.heading) * Math.min(1, dt * 8);
  p.pos.x += mvx * sp * dt; p.pos.z += mvz * sp * dt;
  resolveCircle(p.pos, 0.4);
  for (const c of cars) if (Math.abs(c.pos.x - p.pos.x) < 4 && Math.abs(c.pos.z - p.pos.z) < 4) pushOutOfCar(p.pos, 0.35, c);
  p.moveSpeed = sp;
  p.parts.group.position.set(p.pos.x, groundY(p.pos.x, p.pos.z), p.pos.z);
  p.parts.group.rotation.y = p.heading;
  animatePed(p, dt);
}

// ================= الالتقاطات =================
const pickupGeo = { cash: new THREE.BoxGeometry(0.6, 0.35, 0.35), bag: new THREE.BoxGeometry(0.8, 0.5, 0.35), part: new THREE.TorusGeometry(0.4, 0.15, 8, 16), package: new THREE.BoxGeometry(0.7, 0.7, 0.7), health: new THREE.BoxGeometry(0.6, 0.6, 0.6) };
const pickupCol = { cash: 0x2ecc71, bag: 0x6e2c00, part: 0xf39c12, package: 0xc8a24a, health: 0xffffff };
function spawnPickup(x, z, type, value = 0, extra = {}) {
  const m = new THREE.Mesh(pickupGeo[type], new THREE.MeshLambertMaterial({ color: pickupCol[type], emissive: pickupCol[type], emissiveIntensity: 0.35 }));
  m.position.set(x, 1, z); scene.add(m);
  const p = { pos: new THREE.Vector3(x, 0, z), type, value, mesh: m, taken: false, ...extra };
  pickups.push(p);
  if (mission && (type === 'bag' || type === 'part')) mission.spawned.push(p);
  return p;
}
function removePickup(p) { scene.remove(p.mesh); const i = pickups.indexOf(p); if (i >= 0) pickups.splice(i, 1); }
function updatePickups(dt, t) {
  const pp = playerPos();
  for (const p of [...pickups]) {
    p.mesh.rotation.y += dt * 2; p.mesh.position.y = 1 + Math.sin(t * 3 + p.pos.x) * 0.15;
    if (p.taken) continue;
    if (Math.hypot(pp.x - p.pos.x, pp.z - p.pos.z) < (player.car ? 3 : 1.6)) {
      p.taken = true; removePickup(p); sfx('cash');
      if (p.type === 'cash') { money += p.value; toast('+' + fmt(p.value)); }
      if (p.type === 'package') {
        save.packages.push(p.id); money += 500; writeSave();
        toast(`صندوق مخفي! (${save.packages.length}/${PACKAGE_SPOTS.length}) +$500`);
        if (save.packages.length === PACKAGE_SPOTS.length) { money += 5000; toast('جمعت كل الصناديق! +$5,000'); }
      }
      if (p.type === 'part') toast('حصلت على قطعة!');
      if (p.type === 'bag') toast('أخذت الحقيبة');
    }
  }
}
PACKAGE_SPOTS.forEach(([x, z], id) => { if (!save.packages.includes(id)) spawnPickup(x, z, 'package', 500, { id }); });

// ================= المطلوبية والشرطة =================
function setWanted(n) { wanted = clamp(n, 0, 5); wantedUnseen = 0; }
function raiseWanted(n) { if (n > wanted) setWanted(n); else wantedUnseen = 0; }
function nearestPoliceDist() {
  let best = 1e9; const pp = playerPos();
  for (const c of cars) if (c.type === 'police' && !c.dead) best = Math.min(best, c.pos.distanceTo(pp));
  return best;
}
let policeSpawnT = 0, policeShootT = 0;
function updatePolice(dt) {
  const pp = playerPos();
  const police = cars.filter((c) => c.type === 'police' && !c.dead && c.ai);
  if (wanted > 0) {
    // من يرى اللاعب؟
    let seen = false;
    for (const c of police) {
      c.ai.mode = 'chase';
      const d = c.pos.distanceTo(pp);
      if (d < 75 && !segmentBlocked(c.pos, pp, 1.5, 1.5)) seen = true;
    }
    if (seen) wantedUnseen = 0; else wantedUnseen += dt;
    if (wantedUnseen > 11) { wanted--; wantedUnseen = 0; if (wanted === 0) toast('أضعت الشرطة'); }
    // استدعاء دوريات
    const want = [0, 2, 3, 4, 5, 6][wanted];
    policeSpawnT -= dt;
    if (police.length < want && policeSpawnT <= 0) {
      policeSpawnT = 2.5;
      for (let k = 0; k < 20; k++) {
        const r = randomRoadPoint();
        const a = nodeXZ(r.from), b = nodeXZ(r.to);
        const x = a.x + (b.x - a.x) * r.t, z = a.z + (b.z - a.z) * r.t;
        const d = Math.hypot(x - pp.x, z - pp.z);
        if (d > 80 && d < 160) {
          const c = spawnCar('police', x, z, Math.atan2(pp.x - x, pp.z - z));
          c.driver = 'ai'; c.ai = { mode: 'chase' };
          break;
        }
      }
    }
    // إطلاق النار من الشرطة
    policeShootT -= dt;
    if (wanted >= 2 && policeShootT <= 0) {
      policeShootT = 1.1;
      for (const c of police) {
        const d = c.pos.distanceTo(pp);
        if (d < 35 && !segmentBlocked(c.pos, pp, 1.5, 1.5) && Math.random() < 0.45) {
          tracer(new THREE.Vector3(c.pos.x, 1.6, c.pos.z), new THREE.Vector3(pp.x + rnd(-1, 1), 1.2, pp.z + rnd(-1, 1)));
          sfx('shot', 0.4);
          if (Math.random() < 0.55) { if (player.car) damageCar(player.car, 5, false); else damagePlayer(5 + wanted); }
        }
      }
    }
    // القبض
    const mySpeed = player.car ? Math.abs(player.car.speed) : player.moveSpeed;
    if (police.some((c) => c.pos.distanceTo(pp) < 8 && Math.abs(c.speed) < 6) && mySpeed < 2.5) bustT += dt; else bustT = Math.max(0, bustT - dt);
    if (bustT > 2.5) busted();
  } else {
    bustT = 0;
    for (const c of police) if (c.ai.mode === 'chase') {
      c.ai = { mode: 'traffic', from: nearestNode(c.pos.x, c.pos.z), cruise: 13 };
      c.ai.to = nodeNeighbors(c.ai.from)[0];
    }
  }
  // صفارة وأضواء
  const blink = Math.floor(performance.now() / 180) % 2;
  for (const c of cars) if (c.lightbar) {
    const on = c.ai && c.ai.mode === 'chase';
    c.lightbar.red.material.color.setHex(on && blink ? 0xff2222 : 0x551111);
    c.lightbar.blue.material.color.setHex(on && !blink ? 0x2255ff : 0x111155);
  }
  if (actx) {
    const d = nearestPoliceDist();
    const on = wanted > 0 && d < 90;
    sirenGain.gain.value = on ? 0.03 * (1 - d / 90) : 0;
    sirenOsc.frequency.value = 650 + Math.sin(performance.now() / 300) * 200;
  }
}

// ================= حركة المرور والسكان =================
function populate(dt) {
  const pp = playerPos();
  // سيارات
  const traffic = cars.filter((c) => c.ai && c.ai.mode === 'traffic' && c.type !== 'police');
  for (const c of [...cars]) {
    const d = c.pos.distanceTo(pp);
    if (c === player.car || c.mission || c.parked && !c.dead && d < 400) continue;
    if (d > 230 || (c.dead && d > 120)) removeCar(c);
  }
  if (traffic.length < 22) {
    for (let k = 0; k < 6; k++) {
      const r = randomRoadPoint();
      const a = nodeXZ(r.from), b = nodeXZ(r.to), off = laneOffset(r.from, r.to);
      const x = a.x + (b.x - a.x) * r.t + off.x, z = a.z + (b.z - a.z) * r.t + off.z;
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d < 70 || d > 200) continue;
      if (cars.some((c) => Math.abs(c.pos.x - x) < 8 && Math.abs(c.pos.z - z) < 8)) continue;
      const types = ['sedan', 'sedan', 'sedan', 'taxi', 'taxi', 'suv', 'van', 'sports'];
      const type = Math.random() < 0.06 ? 'police' : types[Math.floor(Math.random() * types.length)];
      const c = spawnCar(type, x, z, Math.atan2(off.dx, off.dz));
      c.driver = 'ai'; c.ai = { mode: 'traffic', from: r.from, to: r.to, cruise: rnd(11, 16) };
      c.speed = 8;
      break;
    }
  }
  // مشاة
  for (const p of [...peds]) {
    const d = p.pos.distanceTo(pp);
    if (p.mission && !p.dead) continue;
    if (d > 160 || (p.dead && p.deadT > 25)) removePed(p);
  }
  if (peds.filter((p) => !p.hostile).length < 40) {
    for (let k = 0; k < 4; k++) {
      const i = Math.floor(Math.random() * N), j = Math.floor(Math.random() * N);
      const per = lotPerimeter(i, j);
      const c = Math.floor(Math.random() * 4), t = Math.random();
      const a = per[c], b = per[(c + 1) % 4];
      const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d < 45 || d > 140) continue;
      const p = spawnPed(x, z, { lot: [i, j] });
      p.corner = (c + 1) % 4;
      break;
    }
  }
}
function spawnParked() {
  const spots = [];
  for (let i = 0; i < N; i++) for (let j = 0; j <= N; j++) if (Math.random() < 0.22) spots.push([lotCenter(i) + rnd(-15, 15), roadLine(j) + (Math.random() < 0.5 ? 6.3 : -6.3), Math.PI / 2]);
  for (const [x, z, h] of spots) {
    const types = ['sedan', 'sedan', 'taxi', 'suv', 'sports', 'van'];
    spawnCar(types[Math.floor(Math.random() * types.length)], x, z, h + (Math.random() < 0.5 ? Math.PI : 0), { parked: true });
  }
}
spawnParked();

// ================= اللاعب =================
function damagePlayer(d) {
  if (player.dead || state !== 'playing') return;
  player.health -= d; player.hurtT = 0.3; sfx('hit', 0.5);
  if (player.health <= 0) wasted();
}
function heal(n) { player.health = Math.min(100, player.health + n); }

// ================= الركوب والنزول (بحركة واقعية) =================
// يمشي اللاعب إلى باب السائق (الجهة اليسرى للسيارة = +X المحلي)، يفتح الباب، يجلس، ثم يُغلق الباب.
let transit = null;
const carToWorld = (c, lx, lz) => {
  const ch = Math.cos(c.heading), sh = Math.sin(c.heading);
  return new THREE.Vector3(c.pos.x + lx * ch + lz * sh, 0, c.pos.z - lx * sh + lz * ch);
};
const doorSpot = (c) => carToWorld(c, c.T.wid / 2 + 0.55, -c.T.len * 0.06);
const seatSpot = (c) => carToWorld(c, c.T.wid * 0.2, -c.T.len * 0.08);
function takeSeat(c) {
  c.ai = null; c.driver = 'player'; c.parked = false; c.input.brake = 0;
  player.car = c; player.parts.group.visible = false; player.vel.set(0, 0, 0); player.sit = 0;
  camYaw = c.heading;
}
function pullDriver(c) {
  if (c.driver !== 'ai') return;
  const side = new THREE.Vector3(Math.cos(c.heading), 0, -Math.sin(c.heading));
  if (c.type === 'police') { raiseWanted(Math.max(2, wanted)); }
  else if (c.ai && c.ai.mode === 'traffic') {
    const p = spawnPed(c.pos.x + side.x * 2.2, c.pos.z + side.z * 2.2, { lot: [0, 0] });
    p.state = 'flee'; p.fleeT = 8; p.threat.copy(player.pos);
    if (nearestPoliceDist() < 60) raiseWanted(1);
  }
  c.ai = null; c.driver = null; c.parked = true;
}
function enterExit(instant = false) {
  if (player.dead || transit) return;
  if (player.car) {
    const c = player.car;
    if (Math.abs(c.speed) > 8) return;
    c.driver = null; c.input.throttle = 0; c.input.steer = 0; c.input.brake = 1; c.parked = true;
    player.car = null;
    if (instant) {
      player.pos.copy(doorSpot(c)); resolveCircle(player.pos, 0.4);
      player.parts.group.visible = true; camYaw = c.heading; return;
    }
    transit = { type: 'exit', car: c, t: 0, stage: 'open' };
    player.pos.copy(seatSpot(c)); player.facing = c.heading;
    c.doorTarget = 1;
    return;
  }
  let best = null, bd = 4.5;
  for (const c of cars) {
    if (c.dead) continue;
    const d = c.pos.distanceTo(player.pos);
    if (d < bd) { bd = d; best = c; }
  }
  if (!best) return;
  if (best.driver === 'ai' && best.ai && best.ai.mode !== 'traffic' && best.type !== 'police') return; // سيارات المهمة المتحركة
  if (instant) { pullDriver(best); takeSeat(best); return; }
  if (best.driver === 'ai') { best.input.throttle = 0; best.input.brake = 1; if (best.ai) best.ai.held = 2.5; }
  transit = { type: 'enter', car: best, t: 0, stage: 'walk' };
}
function cancelTransit() {
  if (!transit) return;
  transit.car.doorTarget = 0; transit = null; player.sit = 0;
  if (!player.car) player.parts.group.visible = true;
}
function updateTransit(dt) {
  const tr = transit, c = tr.car;
  tr.t += dt;
  const vel = player.vel;
  if (c.dead) { cancelTransit(); return; }
  if (tr.type === 'enter') {
    if (tr.stage === 'walk') {
      // نلتف حول السيارة إذا كنا في الجهة الأخرى (لا نمشي عبرها)
      const L = toLocal(c, player.pos.x, player.pos.z);
      const hw = c.T.wid / 2 + 0.6, hl = c.T.len / 2 + 0.7, zc = Math.sign(L.lz || 1) * hl;
      let tgt, final = false;
      if (L.lx > c.T.wid / 2 + 0.25) { tgt = doorSpot(c); final = true; }
      else if (Math.abs(L.lz) < hl - 0.2) tgt = carToWorld(c, L.lx < 0 ? -hw : L.lx, zc);
      else tgt = carToWorld(c, hw, zc);
      const dx = tgt.x - player.pos.x, dz = tgt.z - player.pos.z, d = Math.hypot(dx, dz);
      // نلغي إذا تحرّكت السيارة أو طال المشي (عائق)
      if (Math.abs(c.speed) > 3 || tr.t > 8 || c.pos.distanceTo(player.pos) > 9) { cancelTransit(); return; }
      if (final && d < 0.12) { tr.stage = 'open'; tr.t = 0; vel.set(0, 0, 0); return; }
      const want = final ? Math.min(d > 2.5 ? 4.2 : 1.8, d * 3 + 0.4) : 3.2;
      const tvx = dx / d * want, tvz = dz / d * want;
      const acc = 10 * dt, ddx = tvx - vel.x, ddz = tvz - vel.z, dd = Math.hypot(ddx, ddz);
      if (dd > acc) { vel.x += ddx * acc / dd; vel.z += ddz * acc / dd; } else { vel.x = tvx; vel.z = tvz; }
      player.pos.addScaledVector(vel, dt);
      pushOutOfCar(player.pos, 0.4, c);
      resolveCircle(player.pos, 0.4);
      const f = Math.atan2(vel.x, vel.z);
      if (Math.hypot(vel.x, vel.z) > 0.3) player.facing += wrap(f - player.facing) * Math.min(1, dt * 10);
      player.moveSpeed = Math.hypot(vel.x, vel.z);
    } else if (tr.stage === 'open') {
      // يلتفت نحو الباب ويفتحه (ويُنزل السائق إن وُجد)
      const faceCar = Math.atan2(-Math.cos(c.heading), Math.sin(c.heading));
      player.facing += wrap(faceCar - player.facing) * Math.min(1, dt * 10);
      c.doorTarget = 1;
      if (tr.t > 0.2 && c.driver === 'ai') pullDriver(c);
      if (tr.t > 0.5) { tr.stage = 'in'; tr.t = 0; tr.from = player.pos.clone(); }
    } else if (tr.stage === 'in') {
      // يدخل ويجلس: ينتقل إلى المقعد ويلتفت للأمام وينخفض
      const k = Math.min(1, tr.t / 0.6), e = k * k * (3 - 2 * k);
      player.pos.copy(tr.from).lerp(seatSpot(c), e);
      player.facing += wrap(c.heading - player.facing) * Math.min(1, dt * 8);
      player.sit = e * 0.45;
      vel.set(0, 0, 0); player.moveSpeed = 0;
      if (k >= 1) { takeSeat(c); c.doorTarget = 0; transit = null; }
    }
  } else {
    if (tr.stage === 'open') {
      player.pos.copy(seatSpot(c)); player.facing = c.heading; player.sit = 0.45;
      player.parts.group.visible = false;
      if ((tr.t > 0.35 && Math.abs(c.speed) < 1) || tr.t > 1.6) { tr.stage = 'out'; tr.t = 0; player.parts.group.visible = true; }
    } else if (tr.stage === 'out') {
      const k = Math.min(1, tr.t / 0.6), e = k * k * (3 - 2 * k);
      player.pos.copy(seatSpot(c)).lerp(doorSpot(c), e);
      const faceOut = Math.atan2(Math.cos(c.heading), -Math.sin(c.heading));
      player.facing += wrap((k < 0.6 ? faceOut : c.heading + 0.4) - player.facing) * Math.min(1, dt * 7);
      player.sit = 0.45 * (1 - e);
      vel.set(0, 0, 0); player.moveSpeed = 0;
      if (k >= 1) { resolveCircle(player.pos, 0.4); c.doorTarget = 0; transit = null; player.sit = 0; camYaw = c.heading; }
    }
  }
}

function shoot() {
  const cd = weapon === 'smg' ? 0.09 : 0.3, dmg = weapon === 'smg' ? 16 : 34;
  player.shootCd = cd; player.aimT = 1.2;
  sfx('shot', weapon === 'smg' ? 0.6 : 1);
  const origin = camera.position.clone();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  // تشتّت بسيط
  if (weapon === 'smg') dir.add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.015)).normalize();
  const minT = camDistNow * 0.9;
  let bestT = rayBuildings(origin, dir, 160), hit = null, head = false;
  const sphereT = (c, r) => {
    const ox = origin.x - c.x, oy = origin.y - c.y, oz = origin.z - c.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z, cc = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - cc; if (disc < 0) return Infinity;
    const t = -b - Math.sqrt(disc); return t > minT ? t : Infinity;
  };
  for (const p of peds) {
    if (p.dead || p.pos.distanceTo(origin) > 170) continue;
    const t1 = sphereT({ x: p.pos.x, y: 1.1, z: p.pos.z }, 0.5), t2 = sphereT({ x: p.pos.x, y: 1.74, z: p.pos.z }, 0.24);
    const t = Math.min(t1, t2);
    if (t < bestT) { bestT = t; hit = p; head = t2 < t1; }
  }
  for (const c of cars) {
    if (c === player.car || c.pos.distanceTo(origin) > 170) continue;
    // شعاع ضد صندوق السيارة المحلي
    const o = toLocal(c, origin.x, origin.z), cs = Math.cos(c.heading), sn = Math.sin(c.heading);
    const dl = { x: dir.x * cs - dir.z * sn, z: dir.x * sn + dir.z * cs };
    const lo = [-c.T.wid / 2, 0, -c.T.len / 2], hi = [c.T.wid / 2, 1.8, c.T.len / 2];
    const O = [o.lx, origin.y, o.lz], D = [dl.x, dir.y, dl.z];
    let tmin = minT, tmax = bestT, ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(D[a]) < 1e-9) { if (O[a] < lo[a] || O[a] > hi[a]) { ok = false; break; } continue; }
      let t1 = (lo[a] - O[a]) / D[a], t2 = (hi[a] - O[a]) / D[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin < bestT) { bestT = tmin; hit = c; head = false; }
  }
  const end = origin.clone().addScaledVector(dir, Math.min(bestT, 160));
  const hand = new THREE.Vector3(player.pos.x + Math.sin(player.facing) * 0.6 - Math.cos(player.facing) * 0.35, 1.45 + groundY(player.pos.x, player.pos.z), player.pos.z + Math.cos(player.facing) * 0.6 + Math.sin(player.facing) * 0.35);
  tracer(hand, end);
  if (hit && hit.kind === 'ped') damagePed(hit, head ? dmg * 3 : dmg, true);
  else if (hit && hit.kind === 'car') { spark(end); damageCar(hit, dmg * 0.35, true); if (hit.driver === 'ai' && hit.ai?.mode === 'traffic') hit.ai.cruise = 24; }
  else if (bestT < 160) spark(end);
  scarePeds(player.pos, 35);
  if (nearestPoliceDist() < 55) raiseWanted(1);
}

const _move = new THREE.Vector3();
function updatePlayer(dt) {
  if (player.dead) { cancelTransit(); return; }
  player.shootCd -= dt; player.aimT -= dt; player.hurtT -= dt;
  if (transit) { player.aiming = false; updateTransit(dt); if (actx) { engineGain.gain.value = 0; skidGain.gain.value = 0; } return; }
  if (player.car) {
    const c = player.car;
    c.input.throttle = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    c.input.steer = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
    c.input.handbrake = keys.Space ? 1 : 0;
    c.input.brake = 0;
    player.pos.copy(c.pos);
    if (c.dead && c.burnTime < 5.5) { /* الانفجار عالجناه */ }
    if (actx) {
      // صوت المحرك يتبع دورات المحرك (يرتفع ثم ينخفض مع كل غيار)
      const rpm = c.dead ? 0 : c.rpm || 900, load = c.input.throttle > 0 ? 1 : 0.35;
      const t = actx.currentTime;
      engineOsc.frequency.setTargetAtTime(rpm / 30, t, 0.05);
      engineSub.frequency.setTargetAtTime(rpm / 60, t, 0.05);
      engineFilter.frequency.setTargetAtTime(250 + rpm * 0.18 * load + 200 * load, t, 0.08);
      engineGain.gain.setTargetAtTime(rpm ? 0.025 + 0.025 * load : 0, t, 0.08);
      skidGain.gain.setTargetAtTime(Math.min(0.12, (c.skid || 0) * 0.03), t, 0.06);
    }
    return;
  }
  if (actx) { engineGain.gain.value = 0; skidGain.gain.value = 0; }
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const r = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
  _move.set(fx * f + rx * r, 0, fz * f + rz * r);
  const aiming = !holstered && (rightDown || mouseDown || player.aimT > 0);
  // حركة واقعية: تسارع وتباطؤ تدريجي، وسرعة دوران محدودة
  // مشي (C) ١٫٧ م/ث — هرولة ٤٫٦ — ركض سريع (Shift) ٧٫٢ — مع التصويب ٢٫٢
  const walkKey = keys.KeyC || keys.ControlLeft;
  let want = 0;
  if (_move.lengthSq() > 0) {
    _move.normalize();
    want = keys.ShiftLeft || keys.ShiftRight ? 7.2 : walkKey ? 1.5 : 4.6;
    if (aiming) want = Math.min(want, walkKey ? 1.2 : 2.2);
  }
  const vel = player.vel;
  const tvx = _move.x * want, tvz = _move.z * want;
  let dvx = tvx - vel.x, dvz = tvz - vel.z;
  const dv = Math.hypot(dvx, dvz);
  // التسارع أقل من التوقف، والانعطاف الحاد أثناء الركض يحتاج تباطؤاً
  const accel = want > Math.hypot(vel.x, vel.z) ? (want > 5 ? 7 : 9) : 13;
  if (dv > accel * dt) { dvx *= accel * dt / dv; dvz *= accel * dt / dv; }
  vel.x += dvx; vel.z += dvz;
  const sp = Math.hypot(vel.x, vel.z);
  if (aiming) player.facing += wrap(camYaw - player.facing) * Math.min(1, dt * 18);
  else if (_move.lengthSq() > 0) {
    const turnRate = 11 - Math.min(6, sp);              // أبطأ في الدوران عند الركض
    const d = wrap(Math.atan2(_move.x, _move.z) - player.facing);
    player.facing += Math.sign(d) * Math.min(Math.abs(d), turnRate * dt);
  }
  player.pos.addScaledVector(vel, dt);
  player.pos.addScaledVector(player.knock, dt); player.knock.multiplyScalar(Math.max(0, 1 - dt * 5));
  const wall = resolveCircle(player.pos, 0.4);
  if (wall) { const into = vel.x * wall.x + vel.z * wall.z; if (into < 0) { vel.x -= wall.x * into; vel.z -= wall.z * into; } }
  for (const c of cars) {
    if (Math.abs(c.pos.x - player.pos.x) > 5 || Math.abs(c.pos.z - player.pos.z) > 5) continue;
    const { lx, lz } = toLocal(c, player.pos.x, player.pos.z);
    if (Math.abs(lx) < c.T.wid / 2 + 0.4 && Math.abs(lz) < c.T.len / 2 + 0.4 && Math.abs(c.speed) > 6) {
      damagePlayer(Math.abs(c.speed) * 1.6);
      player.knock.set(Math.sin(c.heading) * c.speed * 0.8, 0, Math.cos(c.heading) * c.speed * 0.8);
      c.speed *= 0.6;
    }
    pushOutOfCar(player.pos, 0.4, c);
  }
  player.moveSpeed = sp;
  player.aiming = aiming; player.aimPitch = camPitch;
  if (!holstered && mouseDown && player.shootCd <= 0 && state === 'playing') shoot();
}

function wasted() {
  player.dead = true; player.health = 0;
  bigMessage('قُتلت', '#c0392b');
  if (player.car) { player.parts.group.visible = true; player.pos.copy(player.car.pos).add(new THREE.Vector3(2, 0, 0)); player.car.driver = null; player.car = null; }
  failMission('قُتلت', true);
  setTimeout(() => respawn(world.landmarks.hospital, Math.min(money, 200), 'دفعت فاتورة المستشفى'), 3200);
}
function busted() {
  if (player.dead) return;
  player.dead = true; bustT = 0;
  bigMessage('تم القبض عليك', '#2e86c1');
  failMission('قُبض عليك', true);
  setTimeout(() => respawn(world.landmarks.police, Math.min(money, Math.floor(money * 0.1) + 100), 'دفعت كفالة'), 3200);
}
function respawn(at, cost, why) {
  money -= cost; if (cost > 0) toast(`${why}: -${fmt(cost)}`);
  cancelTransit();
  if (player.car) { player.car.driver = null; player.car = null; }
  player.parts.group.visible = true;
  player.pos.copy(at); player.health = 100; player.dead = false;
  player.parts.body.rotation.x = 0; player.parts.body.position.y = 0;
  setWanted(0);
  for (const c of [...cars]) if (c.type === 'police' && c.pos.distanceTo(at) < 200) removeCar(c);
  writeSave();
}

// ================= نظام المهام =================
let markerMesh = null, beaconMesh = null;
const markerMat = new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
const cpMat = new THREE.MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
function makeMarker(r, mat, h = 2.5) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true), mat);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.85, r, 32), mat); ring.rotation.x = -Math.PI / 2; ring.position.y = -h / 2 + 0.05;
  m.add(ring); return m;
}
function setBeacon() {
  if (beaconMesh) { scene.remove(beaconMesh); beaconMesh = null; }
  if (mission || save.next >= MISSIONS.length) return;
  beaconMesh = makeMarker(2.2, markerMat, 3);
  const p = MISSIONS[save.next].start();
  beaconMesh.position.set(p.x, 1.5, p.z);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
  star.position.y = 2.8; beaconMesh.add(star);
  scene.add(beaconMesh);
}

function newMissionCtx(def, index) {
  const m = {
    def, index, step: -1, vars: {}, spawned: [], hint: '', target: null, timer: 0, timerOn: false,
    blipEnt: null, blipKind: 'target', blips: [], racerFinished: false, cp: 0,
    marker(pos, r = 5, kind) {
      if (markerMesh) scene.remove(markerMesh);
      markerMesh = makeMarker(r, kind === 'cp' ? cpMat : markerMat, kind === 'cp' ? 6 : 2.5);
      markerMesh.position.set(pos.x, kind === 'cp' ? 3 : 1.25, pos.z);
      scene.add(markerMesh); m.target = pos;
    },
    clearMarker() { if (markerMesh) scene.remove(markerMesh); markerMesh = null; m.target = null; },
    blipEntity(e, kind = 'target') { m.blipEnt = e; m.blipKind = kind; },
    blipList(list) { m.blips = list; },
    setTimer(s) { m.timer = s; m.timerOn = s > 0; },
  };
  return m;
}
function showCard(title, text, cb) {
  state = 'card';
  const el = document.getElementById('card');
  el.querySelector('h2').textContent = title;
  el.querySelector('p').textContent = text;
  el.classList.remove('hidden');
  cardCb = cb;
}
let cardCb = null;
function closeCard() {
  document.getElementById('card').classList.add('hidden');
  state = 'playing';
  const cb = cardCb; cardCb = null; cb && cb();
}
function startMission(i) {
  const def = MISSIONS[i];
  beaconArmed = false;
  showCard(`المهمة ${i + 1}: ${def.title}`, def.intro, () => {
    mission = newMissionCtx(def, i);
    setBeacon();
    nextStep();
  });
}
function nextStep() {
  const m = mission;
  if (m.step >= 0) m.def.steps[m.step].end(m, G);
  m.step++;
  if (m.step >= m.def.steps.length) return completeMission();
  const s = m.def.steps[m.step];
  s.start(m, G);
  if (s.text) objective(s.text);
}
function cleanupMission() {
  const m = mission; if (!m) return;
  if (markerMesh) { scene.remove(markerMesh); markerMesh = null; }
  for (const e of m.spawned) {
    if (e.kind === 'ped') { if (!e.dead) removePed(e); else e.mission = false; }
    else if (e.kind === 'car') {
      if (e.ai && e.ai.mode === 'race') removeCar(e);
      else { e.mission = false; if (e.ai && e.ai.mode === 'flee') e.ai.mode = 'traffic', e.ai.cruise = 14; }
    } else if (e.mesh && !e.taken) removePickup(e);
  }
  mission = null;
  objective('');
}
function completeMission() {
  const m = mission;
  money += m.def.reward;
  const idx = m.index;
  cleanupMission();
  sfx('cash');
  bigMessage('المهمة نجحت!', '#f1c40f', `+${fmt(m.def.reward)}`);
  if (m.def.unlock === 'smg' && !save.smg) { save.smg = true; setTimeout(() => toast('حصلت على رشّاش! اضغط Q للتبديل'), 2500); }
  if (idx === save.next) save.next++;
  writeSave();
  if (m.def.outro) setTimeout(() => showCard('النهاية… أو البداية', m.def.outro, () => {}), 2800);
  setBeacon();
}
function failMission(reason, silent) {
  if (!mission) return;
  cleanupMission();
  if (!silent) bigMessage('فشلت المهمة', '#c0392b', reason);
  else setTimeout(() => toast('فشلت المهمة: ' + reason), 3300);
  setBeacon();
}
function updateMission(dt) {
  if (!mission) {
    if (save.next < MISSIONS.length && state === 'playing' && !player.dead) {
      const p = MISSIONS[save.next].start();
      const dB = Math.hypot(playerPos().x - p.x, playerPos().z - p.z);
      if (dB > 6) beaconArmed = true;
      if (dB < 3.2 && beaconArmed) {
        if (wanted > 0) { if (!toastBox.textContent) toast('تخلّص من الشرطة لبدء المهمة'); }
        else if (player.car && Math.abs(player.car.speed) > 3) {}
        else startMission(save.next);
      }
    }
    return;
  }
  const m = mission;
  if (m.timerOn) {
    m.timer -= dt;
    if (m.timer <= 0) return failMission('انتهى الوقت');
  }
  const s = m.def.steps[m.step];
  const r = s.update(m, G, dt);
  if (r === 'done') nextStep();
  else if (r && r.fail) failMission(r.fail);
}

// واجهة للمهام
const G = {
  get player() { return player; }, get wanted() { return wanted; },
  playerPos, sfx, toast, heal, setWanted,
  spawnCar(type, x, z, h, opts) { return spawnCar(type, x, z, h, opts); },
  spawnEnemy, spawnPickup,
  addMoneyFx() { sfx('cash'); },
  makeFleeing(c) {
    const from = nearestNode(c.pos.x, c.pos.z);
    c.driver = 'ai'; c.ai = { mode: 'flee', from, to: nodeNeighbors(from)[0] };
    const nbs = nodeNeighbors(from); c.ai.to = nbs.find((n) => nodeXZ(n).x > nodeXZ(from).x) ?? nbs[0];
  },
  spawnRacers(m, points) {
    const start = points[points.length - 1];
    m.vars.racers = [];
    for (let k = 0; k < 2; k++) {
      const c = spawnCar('sports', start.x + 6 + k * 7, start.z + (k ? -3.6 : 3.6), Math.PI / 2, { mission: true, color: k ? 0x2ecc71 : 0x8e44ad });
      c.driver = 'ai'; c.ai = { mode: 'race', points, idx: 0 };
      m.vars.racers.push(c);
    }
    m.racePos = (cp) => 1 + m.vars.racers.filter((r) => r.ai && (r.ai.idx > cp || (r.ai.idx === cp && r.pos.distanceTo(points[Math.min(cp, points.length - 1)]) < playerPos().distanceTo(points[Math.min(cp, points.length - 1)])))).length;
  },
};

// ================= التصادمات بين السيارات =================
const carMass = (c) => c.T.len * c.T.wid * (0.9 + c.T.h * 0.5) * 140;
function carCollisions() {
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
    const rr = A.T.len * 0.42 + B.T.len * 0.42;
    if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
    const d = Math.hypot(dx, dz);
    if (d >= rr || d < 0.01) continue;
    // اختبار أدق بالصناديق
    const la = toLocal(A, B.pos.x, B.pos.z), lb = toLocal(B, A.pos.x, A.pos.z);
    if (Math.abs(la.lx) > A.T.wid / 2 + B.T.wid * 0.6 && Math.abs(lb.lx) > B.T.wid / 2 + A.T.wid * 0.6) continue;
    const nx = dx / d, nz = dz / d, push = (rr - d) / 2;
    A.pos.x -= nx * push; A.pos.z -= nz * push; B.pos.x += nx * push; B.pos.z += nz * push;
    // تصادم بزخم حقيقي: كتلة كل سيارة، ارتداد بسيط، ودوران من الضربة الجانبية
    const vel = (c) => { const sh = Math.sin(c.heading), ch = Math.cos(c.heading); return { x: sh * c.speed + ch * (c.slip || 0), z: ch * c.speed - sh * (c.slip || 0) }; };
    const va = vel(A), vb = vel(B);
    const rel = (va.x - vb.x) * nx + (va.z - vb.z) * nz;
    if (rel > 0) {
      const now = performance.now();
      if (rel > 7 && now - A.lastHit > 300) {
        A.lastHit = B.lastHit = now;
        const dmg = (rel - 5) * 3.2;
        const byP = A === player.car || B === player.car;
        damageCar(A, B === player.car ? dmg * 1.4 : dmg, B === player.car);
        damageCar(B, A === player.car ? dmg * 1.4 : dmg, A === player.car);
        sfx('hit', Math.min(1, rel / 20));
        if (byP && (A.type === 'police' || B.type === 'police')) raiseWanted(Math.max(1, wanted));
      }
      const mA = carMass(A), mB = carMass(B);
      const j = (1 + 0.2) * rel / (1 / mA + 1 / mB);
      va.x -= j / mA * nx; va.z -= j / mA * nz; vb.x += j / mB * nx; vb.z += j / mB * nz;
      const setVel = (c, v) => { const sh = Math.sin(c.heading), ch = Math.cos(c.heading); c.speed = v.x * sh + v.z * ch; c.slip = v.x * ch - v.z * sh; };
      setVel(A, va); setVel(B, vb);
      // عزم الدوران: نقطة التلامس على حافة كل سيارة
      const spin = (c, ox, oz, Fx, Fz, m) => {
        const { lx, lz } = toLocal(c, ox, oz);
        const cx = clamp(lx, -c.T.wid / 2, c.T.wid / 2), cz = clamp(lz, -c.T.len / 2, c.T.len / 2);
        const sh = Math.sin(c.heading), ch = Math.cos(c.heading);
        const rx = cx * ch + cz * sh, rz = -cx * sh + cz * ch;
        const I = m * (c.T.len * c.T.len + c.T.wid * c.T.wid) / 12;
        if (c.yawRate !== undefined) c.yawRate = clamp(c.yawRate + (Fx * rz - Fz * rx) / I * 0.6, -4, 4);
      };
      spin(A, B.pos.x, B.pos.z, -j * nx, -j * nz, mA);
      spin(B, A.pos.x, A.pos.z, j * nx, j * nz, mB);
    }
    syncCar(A); syncCar(B);
  }
}

function updateCars(dt) {
  for (const c of [...cars]) {
    if (c.driver === 'ai' && c.ai && !c.dead) updateAICar(c, dt);
    else if (c.driver !== 'player') { c.input.throttle = 0; c.input.steer = 0; c.input.brake = 1; c.input.handbrake = 0; }
    const impact = stepCar(c, dt);
    // باب السائق يُفتح ويُغلق بنعومة (مع ارتداد خفيف عند الإغلاق)
    if (c.doors && (c.doorOpen || c.doorTarget)) {
      const tgt = c.doorTarget || 0;
      c.doorOpen = (c.doorOpen || 0) + Math.sign(tgt - (c.doorOpen || 0)) * Math.min(Math.abs(tgt - (c.doorOpen || 0)), dt / 0.35);
      const e = c.doorOpen * c.doorOpen * (3 - 2 * c.doorOpen);
      if (c.doors.L) c.doors.L.rotation.y = -1.05 * e;
      if (tgt === 0 && c.doorOpen === 0 && c.doorWasOpen) { c.doorWasOpen = false; if (c === player.car || c === transit?.car || c.pos.distanceTo(player.pos) < 15) sfx('hit', 0.35); }
      if (c.doorOpen > 0.5) c.doorWasOpen = true;
    }
    const gy = groundY(c.pos.x, c.pos.z);
    c.mesh.position.y = gy > 0.3 ? gy : gy * 0.5;
    // ميلان السيارة على المنحدر
    const fx = Math.sin(c.heading) * c.T.len * 0.4, fz = Math.cos(c.heading) * c.T.len * 0.4;
    const slope = (groundY(c.pos.x + fx, c.pos.z + fz) - groundY(c.pos.x - fx, c.pos.z - fz)) / (c.T.len * 0.8);
    c.mesh.rotation.order = 'YXZ'; c.mesh.rotation.x = (Math.abs(slope) < 0.5 ? -Math.atan(slope) : 0) + (c.visPitch || 0); c.mesh.rotation.z = c.visRoll || 0;
    if (impact > 9) { damageCar(c, (impact - 8) * 2.5, false); if (c === player.car) { sfx('hit', 0.7); shake = Math.min(1, impact / 30); } }
    // دهس المشاة
    if (Math.abs(c.speed) > 3.5) {
      for (const p of peds) {
        if (p.dead || Math.abs(p.pos.x - c.pos.x) > 4 || Math.abs(p.pos.z - c.pos.z) > 4) continue;
        const { lx, lz } = toLocal(c, p.pos.x, p.pos.z);
        if (Math.abs(lx) < c.T.wid / 2 + 0.3 && Math.abs(lz) < c.T.len / 2 + 0.3) {
          if (c === player.car || Math.abs(c.speed) > 8) killPed(p, c === player.car);
          else pushOutOfCar(p.pos, 0.35, c);
        }
      }
    }
    if (c.skid > 1.5 && Math.abs(c.speed) > 4 && Math.random() < dt * 10 * Math.min(3, c.skid)) {
      const sh = Math.sin(c.heading), ch = Math.cos(c.heading), side = Math.random() < 0.5 ? 1 : -1;
      smoke(c.pos.x - sh * c.T.len * 0.35 + ch * side * c.T.wid * 0.4, 0.3 + Math.max(0, groundY(c.pos.x, c.pos.z)), c.pos.z - ch * c.T.len * 0.35 - sh * side * c.T.wid * 0.4, 0xdddddd, 0.7);
    }
    if (c.health < 35 && !c.dead && Math.random() < dt * 6) smoke(c.pos.x + Math.sin(c.heading) * c.T.len * 0.4, 1.2, c.pos.z + Math.cos(c.heading) * c.T.len * 0.4, 0x666666, 0.6);
    if (c.dead && c.burnTime > 0) { c.burnTime -= dt; if (Math.random() < dt * 14) smoke(c.pos.x + rnd(-1, 1), 1.2, c.pos.z + rnd(-1, 1), Math.random() < 0.5 ? 0xff7a1a : 0x333333, 0.8); }
  }
  carCollisions();
  if (player.car && player.car.dead && !player.dead) damagePlayer(500);
}

// ================= الكاميرا =================
let camDistNow = 6;
function updateCamera(dt) {
  const target = playerPos();
  let dist, height, shoulder = 0;
  if (player.car) {
    const c = player.car;
    if (performance.now() - lastMouseMove > 1400 && Math.abs(c.speed) > 2) {
      const want = c.heading + Math.atan2(c.slip || 0, Math.max(4, Math.abs(c.speed))) * 0.6;
      camYaw += wrap(want - camYaw) * Math.min(1, dt * 2.5);
      camPitch += (0.2 - camPitch) * Math.min(1, dt * 2);
    }
    dist = 9 + Math.abs(c.speed) * 0.07 + (c.type === 'van' ? 2 : 0); height = 1.6 + Math.max(0, groundY(c.pos.x, c.pos.z));
  } else {
    const aiming = !holstered && (rightDown || mouseDown || player.aimT > 0);
    dist = aiming ? 3.4 : 5.2; height = 1.65 + groundY(target.x, target.z); shoulder = aiming ? 0.75 : 0.35;
  }
  camDistNow += (dist - camDistNow) * Math.min(1, dt * 6);
  // اتساع زاوية الرؤية مع السرعة (إحساس بالسرعة)
  const fovT = player.car ? 65 + Math.min(14, Math.max(0, Math.abs(player.car.speed) - 10) * 0.45) : 65;
  if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  const pivot = new THREE.Vector3(target.x, height, target.z);
  const dir = new THREE.Vector3(Math.sin(camYaw) * Math.cos(camPitch), -Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch));
  const right = new THREE.Vector3(-Math.cos(camYaw), 0, Math.sin(camYaw));
  pivot.addScaledVector(right, shoulder);
  // تفادي المباني
  let d = camDistNow;
  for (let s = 1; s <= 10; s++) {
    const t = camDistNow * s / 10;
    const p = pivot.clone().addScaledVector(dir, -t);
    if (pointBlocked(p.x, p.y, p.z, 2.5) || p.y < 0.3) { d = Math.max(player.car ? 3.5 : 1.2, t - 0.6); break; }
  }
  camera.position.copy(pivot).addScaledVector(dir, -d);
  if (shake > 0) { camera.position.x += rnd(-1, 1) * shake * 0.3; camera.position.y += rnd(-1, 1) * shake * 0.3; shake = Math.max(0, shake - dt * 2.5); }
  camera.lookAt(pivot.clone().addScaledVector(dir, 10));
}

// ================= الليل والنهار =================
const cDay = new THREE.Color(0x9fd3f0), cSet = new THREE.Color(0xf2a65a), cNight = new THREE.Color(0x0b1830);
function updateSky(dt) {
  dayT = (dayT + dt / 600) % 1;
  const ang = (dayT - 0.25) * Math.PI * 2;           // 0 شروق, PI غروب
  const elev = Math.sin(ang);
  const pp = playerPos();
  sun.position.set(pp.x + Math.cos(ang) * 120, Math.max(10, elev * 160), pp.z + 60);
  sun.target.position.set(pp.x, 0, pp.z);
  const day = clamp(elev * 3, 0, 1), dusk = clamp(1 - Math.abs(elev) * 4, 0, 1);
  sun.intensity = 1.7 * day;
  hemi.intensity = 0.35 + 0.65 * day;
  const col = cNight.clone().lerp(cDay, day).lerp(cSet, dusk * 0.6);
  scene.background.copy(col); scene.fog.color.copy(col);
  const night = 1 - day;
  for (const m of world.buildingMats) m.emissiveIntensity = night * 0.9;
  if (world.glassMat) world.glassMat.emissiveIntensity = 0.15 + night * 1.1;
  const hours = (dayT * 24 + 24) % 24;
  hud.clock.textContent = `${String(Math.floor(hours)).padStart(2, '0')}:${String(Math.floor((hours % 1) * 60)).padStart(2, '0')}`;
  world.foam.material.opacity = 0.5 + Math.sin(performance.now() / 700) * 0.25;
}

// ================= الواجهة =================
const $ = (id) => document.getElementById(id);
const hud = {
  money: $('money'), stars: $('stars'), health: $('healthBar'), carHealth: $('carHealthBar'), carBox: $('carBox'),
  objective: $('objective'), hint: $('hint'), timer: $('timer'), speed: $('speed'), weapon: $('weapon'), clock: $('clock'),
  crosshair: $('crosshair'), prompt: $('prompt'), hurt: $('hurt'),
};
const toastBox = $('toast');
let toastT = 0;
function toast(t) { toastBox.textContent = t; toastBox.classList.add('show'); toastT = 3.2; }
function objective(t) { hud.objective.textContent = t; hud.objective.style.display = t ? 'block' : 'none'; }
function bigMessage(t, color, sub = '') {
  const el = $('big'); el.querySelector('h1').textContent = t; el.querySelector('h1').style.color = color;
  el.querySelector('p').textContent = sub; el.classList.add('show');
  clearTimeout(bigMessage.t); bigMessage.t = setTimeout(() => el.classList.remove('show'), 3000);
}
let shownMoney = money;
function updateHUD(dt) {
  shownMoney += (money - shownMoney) * Math.min(1, dt * 6);
  hud.money.textContent = fmt(Math.round(shownMoney));
  const flash = wanted > 0 && wantedUnseen > 0.5 && Math.floor(performance.now() / 300) % 2;
  hud.stars.innerHTML = [1, 2, 3, 4, 5].map((i) => `<span class="${i <= wanted ? (flash ? 'on flash' : 'on') : ''}">★</span>`).join('');
  hud.health.style.width = Math.max(0, player.health) + '%';
  hud.carBox.style.display = player.car ? 'block' : 'none';
  if (player.car) {
    hud.carHealth.style.width = Math.max(0, player.car.health / player.car.T.hp * 100) + '%';
    hud.speed.textContent = Math.round(Math.abs(player.car.speed) * 3.6) + ' كم/س';
  }
  hud.speed.style.display = player.car ? 'block' : 'none';
  hud.crosshair.style.display = !player.car && !holstered && state === 'playing' ? 'block' : 'none';
  hud.weapon.textContent = player.car ? '' : (holstered ? 'بدون سلاح (X)' : (weapon === 'smg' ? 'رشّاش' : 'مسدّس'));
  hud.hint.textContent = mission ? mission.hint || '' : '';
  if (mission && mission.timerOn) { hud.timer.style.display = 'block'; const t = Math.max(0, mission.timer); hud.timer.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; hud.timer.classList.toggle('low', t < 15); }
  else hud.timer.style.display = 'none';
  // تلميح الركوب
  let near = false;
  if (!player.car && !player.dead) for (const c of cars) if (!c.dead && c.pos.distanceTo(player.pos) < 4.5) { near = true; break; }
  hud.prompt.style.display = near ? 'block' : 'none';
  hud.hurt.style.opacity = player.hurtT > 0 ? 0.5 : (player.health < 30 ? 0.25 : 0);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) { toastBox.classList.remove('show'); toastBox.textContent = ''; } }
}

// الخريطة المصغّرة
const mm = $('minimap'), mctx = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, R = W / 2, zoom = 0.55, S = world.mapScale;
  const pp = playerPos();
  mctx.save();
  mctx.clearRect(0, 0, W, W);
  mctx.beginPath(); mctx.arc(R, R, R - 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#b59a6a'; mctx.fillRect(0, 0, W, W);
  mctx.translate(R, R);
  mctx.rotate(camYaw + Math.PI);
  mctx.scale(zoom, zoom);
  mctx.drawImage(world.mapCanvas, -(pp.x - world.mapOrigin.x) * S, -(pp.z - world.mapOrigin.z) * S);
  mctx.restore();
  const rot = camYaw + Math.PI, c = Math.cos(rot), s = Math.sin(rot);
  const blip = (x, z, color, size = 5, shape = 'dot', clampEdge = true) => {
    let dx = (x - pp.x) * S * zoom, dz = (z - pp.z) * S * zoom;
    let bx = dx * c - dz * s, by = dx * s + dz * c;
    const L = Math.hypot(bx, by), maxL = R - 10;
    if (L > maxL) { if (!clampEdge) return; bx *= maxL / L; by *= maxL / L; }
    mctx.fillStyle = color; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
    mctx.beginPath();
    if (shape === 'square') mctx.rect(R + bx - size, R + by - size, size * 2, size * 2);
    else mctx.arc(R + bx, R + by, size, 0, Math.PI * 2);
    mctx.fill(); mctx.stroke();
  };
  for (const car of cars) if (car.type === 'police' && car.ai?.mode === 'chase') blip(car.pos.x, car.pos.z, Math.floor(performance.now() / 200) % 2 ? '#ff3030' : '#3060ff', 4, 'dot', true);
  for (const p of peds) if (p.hostile && !p.dead) blip(p.pos.x, p.pos.z, '#e74c3c', 3.5, 'dot', false);
  for (const p of pickups) if (p.type === 'package' && Math.hypot(p.pos.x - pp.x, p.pos.z - pp.z) < 60) blip(p.pos.x, p.pos.z, '#c8a24a', 3, 'square', false);
  if (!mission && save.next < MISSIONS.length) { const p = MISSIONS[save.next].start(); blip(p.x, p.z, '#ffd400', 6, 'square'); }
  if (mission) {
    if (mission.target) blip(mission.target.x, mission.target.z, '#ffd400', 6);
    if (mission.blipEnt && !mission.blipEnt.dead) blip(mission.blipEnt.pos.x, mission.blipEnt.pos.z, mission.blipKind === 'enemy' ? '#e74c3c' : '#3fa9f5', 6);
    for (const b of mission.blips) blip(b.pos.x, b.pos.z, '#f39c12', 5);
    if (mission.vars.racers) for (const r of mission.vars.racers) blip(r.pos.x, r.pos.z, '#9b59b6', 4, 'dot', false);
  }
  // سهم اللاعب
  const heading = player.car ? player.car.heading : player.facing;
  const a = wrap(heading - camYaw);
  mctx.save(); mctx.translate(R, R); mctx.rotate(-a);
  mctx.fillStyle = '#fff'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  // شمال
  const nb = { x: (0 * c - (-1) * s), y: (0 * s + (-1) * c) };
  mctx.fillStyle = '#fff'; mctx.font = 'bold 12px sans-serif'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle';
  mctx.fillText('N', R + nb.x * (R - 12), R + nb.y * (R - 12));
}

// القائمة
function renderMissionList() {
  const ul = $('missionList'); ul.innerHTML = '';
  MISSIONS.forEach((m, i) => {
    const li = document.createElement('li');
    li.className = i < save.next ? 'done' : (i === save.next ? 'current' : 'locked');
    li.innerHTML = `<span>${i + 1}. ${m.title}</span><em>${i < save.next ? '✔ تمت' : (i === save.next ? 'التالية' : '🔒')}</em>`;
    ul.appendChild(li);
  });
  $('pkgCount').textContent = `${save.packages.length} / ${PACKAGE_SPOTS.length}`;
}

// ================= الإدخال =================
addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (state === 'card' && (e.code === 'Enter' || e.code === 'Space')) { closeCard(); return; }
  if (state !== 'playing') return;
  if (e.code === 'KeyF' || e.code === 'Enter') enterExit();
  if (e.code === 'KeyX') { holstered = !holstered; player.aimT = 0; toast(holstered ? 'أخفيت السلاح' : 'أخرجت السلاح'); }
  if (e.code === 'KeyQ' && save.smg) { holstered = false; weapon = weapon === 'smg' ? 'pistol' : 'smg'; toast(weapon === 'smg' ? 'رشّاش' : 'مسدّس'); }
  if (e.code === 'KeyH') $('help').classList.toggle('hidden');
  if (e.code === 'KeyP') pause();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
let lockFailed = false;
function lockPointer() {
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch (e) { lockFailed = true; }
}
document.addEventListener('pointerlockerror', () => { lockFailed = true; });
addEventListener('mousemove', (e) => {
  // بدون قفل المؤشر: حرّك الكاميرا بالسحب
  if (document.pointerLockElement !== canvas && !(lockFailed && e.buttons && state === 'playing')) return;
  camYaw -= e.movementX * 0.0026;
  camPitch = clamp(camPitch + e.movementY * 0.0022, -0.35, 1.1);
  lastMouseMove = performance.now();
});
canvas.addEventListener('mousedown', (e) => {
  if (state === 'card') { closeCard(); return; }
  if (state !== 'playing') return;
  if (document.pointerLockElement !== canvas && !lockFailed) { lockPointer(); return; }
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) rightDown = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) rightDown = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
$('card').addEventListener('click', () => { if (state === 'card') closeCard(); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && state === 'playing') pause();
});
function pause() {
  if (state !== 'playing') return;
  state = 'paused'; mouseDown = rightDown = false;
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement) document.exitPointerLock();
  renderMissionList();
  $('pause').classList.remove('hidden');
  if (actx) { engineGain.gain.value = 0; sirenGain.gain.value = 0; skidGain.gain.value = 0; }
}
function resume() {
  $('pause').classList.add('hidden');
  $('menu').classList.add('hidden');
  state = 'playing';
  initAudio(); if (actx && actx.state === 'suspended') actx.resume();
  lockPointer();
}
$('resumeBtn').onclick = resume;
$('startBtn').onclick = () => { resume(); if (save.next === 0) toast('اذهب إلى العلامة الصفراء على الخريطة لبدء القصة'); };
let resetArmed = false;
$('resetBtn').onclick = () => {
  if (!resetArmed) { resetArmed = true; $('resetBtn').textContent = 'متأكد؟ اضغط مرة ثانية'; return; }
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  location.reload();
};
$('startBtn').textContent = save.next > 0 || save.packages.length ? 'متابعة اللعب' : 'ابدأ اللعب';
$('menuProgress').textContent = save.next > 0 ? `التقدّم: ${save.next} / ${MISSIONS.length} مهام` : '';

// ================= الحلقة =================
const clock = new THREE.Clock();
let popT = 0;
setBeacon();
objective('');
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, clock.getDelta());
  const t = performance.now() / 1000;
  if (state === 'playing') {
    updatePlayer(dt);
    updateCars(dt);
    for (const p of [...peds]) updatePed(p, dt);
    updatePolice(dt);
    updatePickups(dt, t);
    updateMission(dt);
    popT -= dt; if (popT <= 0) { popT = 0.25; populate(dt); }
    updateSky(dt);
    if (!lmVisited && bridgeY(playerPos().x, playerPos().z) === LM.deckY) { lmVisited = true; toast('جسر أبراج الماسة'); }
  }
  // اللاعب (رسم)
  const gy = groundY(player.pos.x, player.pos.z);
  player.parts.group.position.set(player.pos.x, gy - (player.sit || 0), player.pos.z);
  player.parts.group.rotation.y = player.facing;
  if (player.parts.gun) player.parts.gun.visible = !holstered;
  if (state === 'playing') animatePed(player, dt);
  if (player.dead && !player.car) { player.parts.body.rotation.x = Math.min(Math.PI / 2, player.parts.body.rotation.x + dt * 5); }
  // المؤثرات
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i]; e.t += dt; const k = e.t / e.life;
    if (k >= 1) { scene.remove(e.mesh); effects.splice(i, 1); continue; }
    e.update(e, k, dt);
  }
  if (markerMesh) markerMesh.rotation.y += dt;
  if (beaconMesh) { beaconMesh.rotation.y += dt; beaconMesh.children[1] && (beaconMesh.children[1].position.y = 2.8 + Math.sin(t * 3) * 0.3); }
  if (world.boat) world.boat.position.y = Math.sin(t * 1.3) * 0.15;
  updateCamera(dt);
  updateHUD(dt);
  drawMinimap();
  renderer.render(scene, camera);
}
// تعبئة أولية للمدينة
for (let k = 0; k < 120; k++) populate(0);
camYaw = 0.3; player.facing = 0;
loop();
window.__game = { G, camera, renderer, scene, get camDist() { return camDistNow; }, player, cars, peds, get mission() { return mission; }, get state() { return state; }, set state(v) { state = v; }, startMission, enterExit: (inst = true) => enterExit(inst), get transit() { return transit; }, setWanted, save, shoot, get camYaw() { return camYaw; }, set camYaw(v) { camYaw = v; } };
