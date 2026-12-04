// نماذج السيارات والمشاة وفيزياء القيادة
import * as THREE from '../vendor/three.module.js';
import { resolveCircle } from './world.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';

export const CAR_TYPES = {
  sedan:  { name: 'سيدان',    len: 4.4, wid: 2.0, h: 0.7, cab: 0.62, max: 34, acc: 14, turn: 2.1, hp: 100, colors: [0xecf0f1, 0x7f8c8d, 0x2c3e50, 0x922b21, 0x1a5276, 0xd4ac0d] },
  suv:    { name: 'دفع رباعي', len: 4.8, wid: 2.2, h: 1.0, cab: 0.8,  max: 30, acc: 12, turn: 1.8, hp: 140, colors: [0xffffff, 0x17202a, 0x7b7d7d, 0xb9770e] },
  sports: { name: 'رياضية',   len: 4.5, wid: 2.0, h: 0.55, cab: 0.5, max: 48, acc: 22, turn: 2.5, hp: 85,  colors: [0xe74c3c, 0xf1c40f, 0x2ecc71, 0x8e44ad] },
  van:    { name: 'فان',      len: 5.2, wid: 2.2, h: 1.6, cab: 0,    max: 26, acc: 10, turn: 1.6, hp: 160, colors: [0xffffff, 0xd5d8dc, 0x2874a6] },
  police: { name: 'شرطة',     len: 4.6, wid: 2.05, h: 0.75, cab: 0.62, max: 42, acc: 18, turn: 2.2, hp: 130, colors: [0xffffff] },
  taxi:   { name: 'تاكسي',    len: 4.6, wid: 1.9, h: 0.7, cab: 0.62, max: 34, acc: 14, turn: 2.1, hp: 110, colors: [0xffffff] },
  gang:   { name: 'سيدان',    len: 4.4, wid: 2.0, h: 0.7, cab: 0.62, max: 40, acc: 16, turn: 2.1, hp: 120, colors: [0x111111] },
};

const glassMat = new THREE.MeshLambertMaterial({ color: 0x1c2833 });
const wheelMat = new THREE.MeshLambertMaterial({ color: 0x151515 });
const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6d5 });
const tailMat = new THREE.MeshBasicMaterial({ color: 0xc0392b });
const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 12); wheelGeo.rotateZ(Math.PI / 2);
const burntMat = new THREE.MeshLambertMaterial({ color: 0x1b1b1b });

export function makeCarMesh(typeKey, color) {
  const T = CAR_TYPES[typeKey];
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  const lower = 0.35;
  const body = new THREE.Mesh(new THREE.BoxGeometry(T.wid, T.h, T.len), bodyMat);
  body.position.y = lower + T.h / 2; body.castShadow = true; g.add(body);
  if (T.cab > 0) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(T.wid * 0.86, T.cab, T.len * 0.48), glassMat);
    cab.position.set(0, lower + T.h + T.cab / 2, -T.len * 0.06); cab.castShadow = true; g.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(T.wid * 0.88, 0.08, T.len * 0.42), bodyMat);
    roof.position.set(0, lower + T.h + T.cab, -T.len * 0.06); g.add(roof);
  } else {
    const wind = new THREE.Mesh(new THREE.BoxGeometry(T.wid * 0.9, T.h * 0.4, 0.05), glassMat);
    wind.position.set(0, lower + T.h * 0.75, T.len / 2 + 0.01); g.add(wind);
  }
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(x * (T.wid / 2 - 0.1), 0.42, z * T.len * 0.32); g.add(w);
  }
  for (const x of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.05), headMat);
    hl.position.set(x * T.wid * 0.33, lower + T.h * 0.6, T.len / 2 + 0.02); g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.05), tailMat);
    tl.position.set(x * T.wid * 0.33, lower + T.h * 0.6, -T.len / 2 - 0.02); g.add(tl);
  }
  let lightbar = null;
  if (typeKey === 'police') {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(T.wid + 0.02, 0.25, T.len * 0.6), new THREE.MeshLambertMaterial({ color: 0x1b4f72 }));
    stripe.position.y = lower + T.h * 0.45; g.add(stripe);
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: 0x2255ff }));
    const y = lower + T.h + T.cab + 0.12;
    red.position.set(-0.35, y, -T.len * 0.06); blue.position.set(0.35, y, -T.len * 0.06);
    g.add(red, blue); lightbar = { red, blue };
  }
  g.userData.bodyMat = bodyMat;
  return { group: g, lightbar };
}

// ---------- مجسّمات السيارات الحقيقية (سيدان / شرطة / تاكسي) ----------
const MODEL_OF = { sedan: 'Car', gang: 'Car', police: 'Police', taxi: 'Taxi' };
const carTemplates = {};
export async function loadCarModels(url) {
  const j = await (await fetch(url)).json();
  const bin = atob(j.data), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer, '', res, rej));
  for (const name of ['Car', 'Police', 'Taxi']) {
    const t = gltf.scene.getObjectByName(name);
    if (!t) continue;
    t.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        m.roughness = m.name === 'Glass' ? 0.15 : 0.55; m.metalness = m.name === 'Glass' ? 0.4 : 0.1;
        if (m.name === 'Car_LightForward') { m.emissive.setHex(0xfff3d0); m.emissiveIntensity = 0.8; }
        if (m.name === 'Car_stopLight') { m.emissive.setHex(0xff2020); m.emissiveIntensity = 0.6; }
      }
    });
    const box = new THREE.Box3().setFromObject(t);
    carTemplates[name] = { obj: t, len: box.max.z - box.min.z, minY: box.min.y };
  }
  return Object.keys(carTemplates).length;
}
export const hasCarModel = (type) => !!carTemplates[MODEL_OF[type]];

function makeModelCar(typeKey, color) {
  const T = CAR_TYPES[typeKey], tpl = carTemplates[MODEL_OF[typeKey]];
  const group = new THREE.Group();
  const model = tpl.obj.clone(true);
  const sc = T.len / tpl.len;
  model.scale.setScalar(sc); model.position.y = -tpl.minY * sc;
  group.add(model);
  const wheels = [], front = [];
  let red = null, blue = null, body = null;
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (/wheel/i.test(o.name)) { o.rotation.order = 'YXZ'; wheels.push(o); if (/F[LR]$/.test(o.name)) front.push(o); }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const out = mats.map((m) => {
      if (m.name === 'Car_base_color' && typeKey !== 'taxi') { body = body || Object.assign(m.clone(), { color: new THREE.Color(color) }); return body; }
      if (m.name === 'Police_light_red') { red = red || new THREE.MeshBasicMaterial({ color: 0x551111 }); return red; }
      if (m.name === 'Police_light_blue') { blue = blue || new THREE.MeshBasicMaterial({ color: 0x111155 }); return blue; }
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  const lightbar = red && blue ? { red: { material: red }, blue: { material: blue } } : null;
  return { group, lightbar, wheels, front };
}

export function upgradeCarMesh(car, scene) {
  if (car.model || !hasCarModel(car.type)) return;
  const m = makeModelCar(car.type, car.color);
  scene.remove(car.mesh);
  scene.add(m.group);
  car.mesh = m.group; car.lightbar = m.lightbar; car.wheels = m.wheels; car.frontWheels = m.front; car.model = true;
  syncCar(car);
  if (car.dead) car.mesh.traverse((o) => { if (o.isMesh) o.material = burntMat; });
}

export function createCar(scene, typeKey, x, z, heading = 0, color = null) {
  const T = CAR_TYPES[typeKey];
  if (color == null) color = T.colors[Math.floor(Math.random() * T.colors.length)];
  const useModel = hasCarModel(typeKey);
  const built = useModel ? makeModelCar(typeKey, color) : makeCarMesh(typeKey, color);
  const { group, lightbar } = built;
  scene.add(group);
  const car = {
    kind: 'car', type: typeKey, T, mesh: group, lightbar,
    pos: new THREE.Vector3(x, 0, z), heading, speed: 0, steerVis: 0,
    health: T.hp, dead: false, burnTime: 0,
    driver: null,          // 'player' | 'ai' | null
    ai: null,              // متحكم الذكاء الاصطناعي
    input: { throttle: 0, brake: 0, steer: 0, handbrake: 0 },
    radius: T.len * 0.45, mission: false, stuck: 0, reverseT: 0, lastHit: 0,
    color, model: useModel, wheels: built.wheels || null, frontWheels: built.front || null,
  };
  syncCar(car);
  return car;
}

export function syncCar(car) {
  car.mesh.position.set(car.pos.x, 0, car.pos.z);
  car.mesh.rotation.y = car.heading;
}

export function burnCar(car) {
  car.dead = true; car.health = 0; car.speed *= 0.3;
  car.mesh.traverse((o) => { if (o.isMesh) o.material = burntMat; });
}

// فيزياء سيارة بسيطة (آركيد). تعيد سرعة الاصطدام إن وُجد
export function stepCar(car, dt) {
  const T = car.T, inp = car.input;
  if (car.dead) { inp.throttle = 0; inp.steer = 0; inp.brake = 1; }
  const fwdSpeed = car.speed;
  if (inp.throttle > 0) {
    car.speed += inp.throttle * T.acc * dt * (car.speed < 0 ? 2.5 : 1);
  } else if (inp.throttle < 0) {
    if (car.speed > 0.5) car.speed -= T.acc * 2 * dt;              // فرامل
    else car.speed += inp.throttle * T.acc * 0.6 * dt;             // رجوع
  }
  if (inp.brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), T.acc * 2.2 * dt);
  // احتكاك
  const drag = (inp.handbrake ? 2.2 : 0.35) + Math.abs(car.speed) * 0.012;
  car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), drag * dt * (inp.throttle === 0 ? 4 : 1));
  car.speed = Math.max(-T.max * 0.35, Math.min(T.max, car.speed));

  const speedFactor = Math.min(1, Math.abs(car.speed) / 8) * (1 - Math.min(0.45, Math.abs(car.speed) / T.max * 0.45));
  car.steerVis += (inp.steer - car.steerVis) * Math.min(1, dt * 8);
  car.heading += car.steerVis * T.turn * speedFactor * Math.sign(car.speed) * dt * (inp.handbrake ? 1.6 : 1);

  car.pos.x += Math.sin(car.heading) * car.speed * dt;
  car.pos.z += Math.cos(car.heading) * car.speed * dt;
  const before = Math.abs(car.speed);
  const hit = resolveCircle(car.pos, car.T.wid * 0.62);
  // نقطة أمامية وخلفية لتصادم أدق
  const fx = Math.sin(car.heading) * T.len * 0.32, fz = Math.cos(car.heading) * T.len * 0.32;
  const front = { x: car.pos.x + fx, z: car.pos.z + fz };
  const back = { x: car.pos.x - fx, z: car.pos.z - fz };
  const h1 = resolveCircle(front, car.T.wid * 0.55);
  const h2 = resolveCircle(back, car.T.wid * 0.55);
  if (h1) { car.pos.x += front.x - (car.pos.x + fx); car.pos.z += front.z - (car.pos.z + fz); }
  if (h2) { car.pos.x += back.x - (car.pos.x - fx); car.pos.z += back.z - (car.pos.z - fz); }
  let impact = 0;
  if (hit || h1 || h2) {
    const n = hit || h1 || h2;
    const vx = Math.sin(car.heading) * car.speed, vz = Math.cos(car.heading) * car.speed;
    const into = -(vx * n.x + vz * n.z);
    if (into > 0) {
      impact = into;
      car.speed *= h1 && car.speed > 0 ? 0.25 : (h2 && car.speed < 0 ? 0.25 : 0.75);
    }
  }
  syncCar(car);
  // دوران العجلات (للعرض)
  if (car.wheels) {
    for (const w of car.wheels) w.rotation.x += car.speed * dt * 2.4;
    for (const w of car.frontWheels) w.rotation.y = car.steerVis * 0.45;
  } else car.mesh.children.forEach((c) => { if (c.geometry === wheelGeo) c.rotation.x += car.speed * dt * 2.4; });
  return before > 3 ? impact : 0;
}

// ---------- المشاة ----------
const skinTones = [0xe0b48a, 0xc68c5a, 0x8d5a34, 0xf1c9a5];
const shirtCols = [0xffffff, 0x2e86c1, 0x27ae60, 0xf39c12, 0x8e44ad, 0x34495e, 0xe6e6e6, 0xd35400];
const pantsCols = [0x2c3e50, 0x34495e, 0x5d4037, 0x1c2833, 0x7f8c8d];
const limbGeo = new THREE.BoxGeometry(0.22, 0.8, 0.22); limbGeo.translate(0, -0.4, 0);
const armGeo = new THREE.BoxGeometry(0.17, 0.7, 0.17); armGeo.translate(0, -0.35, 0);
const torsoGeo = new THREE.BoxGeometry(0.56, 0.72, 0.3);
const headGeo = new THREE.BoxGeometry(0.32, 0.34, 0.32);
const gunGeo = new THREE.BoxGeometry(0.08, 0.14, 0.4);
const gunMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
const matCache = new Map();
const cm = (c) => { if (!matCache.has(c)) matCache.set(c, new THREE.MeshLambertMaterial({ color: c })); return matCache.get(c); };

export function makePedMesh(opts = {}) {
  const r = (a) => a[Math.floor(Math.random() * a.length)];
  const skin = opts.skin ?? r(skinTones), shirt = opts.shirt ?? r(shirtCols), pants = opts.pants ?? r(pantsCols);
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const legL = new THREE.Mesh(limbGeo, cm(pants)); legL.position.set(-0.14, 0.82, 0);
  const legR = new THREE.Mesh(limbGeo, cm(pants)); legR.position.set(0.14, 0.82, 0);
  const torso = new THREE.Mesh(torsoGeo, cm(shirt)); torso.position.y = 1.18;
  const head = new THREE.Mesh(headGeo, cm(skin)); head.position.y = 1.74;
  const armL = new THREE.Mesh(armGeo, cm(shirt)); armL.position.set(-0.37, 1.5, 0);
  const armR = new THREE.Mesh(armGeo, cm(shirt)); armR.position.set(0.37, 1.5, 0);
  for (const m of [legL, legR, torso, head, armL, armR]) { m.castShadow = true; body.add(m); }
  if (opts.headwear) {
    const hw = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.36), cm(opts.headwear)); hw.position.y = 1.94; body.add(hw);
  }
  let gun = null;
  if (opts.gun) { gun = new THREE.Mesh(gunGeo, gunMat); gun.position.set(0, -0.62, 0.15); armR.add(gun); }
  const parts = { group: g, body, legL, legR, armL, armR, gun };
  if (opts.style === 'saudi') addSaudiOutfit(parts, torso, head, skin);
  return parts;
}

// زيّ الشخصية الرئيسية: ثوب أبيض، جاكيت داكن، شماغ أحمر وعقال، ولحية
let shemaghTex = null;
function shemaghMat() {
  if (!shemaghTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#f4efe9'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#b3202a';
    for (let i = 0; i < 64; i += 8) { g.fillRect(i, 0, 4, 64); g.fillRect(0, i, 64, 4); }
    g.fillStyle = '#7d1219';
    for (let i = 0; i < 64; i += 8) for (let j = 0; j < 64; j += 8) g.fillRect(i, j, 4, 4);
    shemaghTex = new THREE.CanvasTexture(c);
    shemaghTex.colorSpace = THREE.SRGBColorSpace;
    shemaghTex.wrapS = shemaghTex.wrapT = THREE.RepeatWrapping;
    shemaghTex.magFilter = THREE.NearestFilter;
    shemaghTex.repeat.set(2, 2);
  }
  return new THREE.MeshLambertMaterial({ map: shemaghTex });
}
function addSaudiOutfit(p, torso, head, skin) {
  const thobe = cm(0xf2f2ee), dark = cm(0x2a2a30), black = cm(0x111111), sm = shemaghMat();
  const add = (parent, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // الأرجل بلون الثوب + تنّورة الثوب حتى الكاحل
  p.legL.material = thobe; p.legR.material = thobe;
  add(p.body, new THREE.CylinderGeometry(0.3, 0.36, 0.78, 10), thobe, 0, 0.52, 0);
  // صندل
  for (const leg of [p.legL, p.legR]) add(leg, new THREE.BoxGeometry(0.2, 0.06, 0.3), cm(0x4a3426), 0, -0.79, 0.04);
  // الجاكيت الداكن على الجذع والأكمام، وطرف الثوب تحته
  torso.material = dark;
  p.armL.material = dark; p.armR.material = dark;
  add(p.body, new THREE.BoxGeometry(0.5, 0.18, 0.28), thobe, 0, 0.82, 0);
  // اليدان
  for (const arm of [p.armL, p.armR]) add(arm, new THREE.BoxGeometry(0.14, 0.14, 0.14), cm(skin), 0, -0.76, 0);
  // اللحية والشارب
  add(head, new THREE.BoxGeometry(0.26, 0.09, 0.05), cm(0x1c1a18), 0, -0.13, 0.16);
  add(head, new THREE.BoxGeometry(0.16, 0.03, 0.03), black, 0, -0.02, 0.17);
  // العيون
  for (const x of [-0.07, 0.07]) add(head, new THREE.BoxGeometry(0.05, 0.04, 0.02), black, x, 0.05, 0.165);
  // الشماغ: غطاء الرأس + الجانبان + الطرف الخلفي على الأكتاف
  add(head, new THREE.BoxGeometry(0.38, 0.12, 0.38), sm, 0, 0.2, 0);
  add(head, new THREE.BoxGeometry(0.05, 0.42, 0.34), sm, -0.2, -0.04, -0.02);
  add(head, new THREE.BoxGeometry(0.05, 0.42, 0.34), sm, 0.2, -0.04, -0.02);
  add(head, new THREE.BoxGeometry(0.42, 0.5, 0.06), sm, 0, -0.12, -0.2);
  add(p.body, new THREE.BoxGeometry(0.62, 0.06, 0.34), sm, 0, 1.52, -0.02);
  // العقال
  const agal = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 16), black);
  agal.rotation.x = Math.PI / 2; agal.position.y = 0.26; head.add(agal);
  const agal2 = agal.clone(); agal2.position.y = 0.21; agal2.scale.setScalar(1.04); head.add(agal2);
}

export function animatePed(p, dt) {
  const m = p.parts;
  if (p.dead) {
    p.deadT += dt;
    m.body.rotation.x = Math.min(Math.PI / 2, m.body.rotation.x + dt * 6);
    m.body.position.y = Math.max(0.15, 0.15);
    return;
  }
  const sp = p.moveSpeed || 0;
  p.phase += dt * (2 + sp * 1.9);
  const sw = Math.min(1, sp / 3) * 0.7;
  m.legL.rotation.x = Math.sin(p.phase) * sw;
  m.legR.rotation.x = -Math.sin(p.phase) * sw;
  m.armL.rotation.x = -Math.sin(p.phase) * sw * 0.8;
  if (p.aiming) { m.armR.rotation.x = -Math.PI / 2; m.armR.rotation.z = m.armR.userData.aimZ || 0; }
  else { m.armR.rotation.x = Math.sin(p.phase) * sw * 0.8; m.armR.rotation.z = 0; }
}

// ---------- شخصية من ملف GLB (بدون هيكل عظمي) ----------
// نقسّم المجسّم إلى جذع وذراعين وساقين حسب موضع كل مثلث، ونحرّك كل جزء حول مفصله.
export function loadCharacter(url, height = 1.85) {
  return new Promise((resolve, reject) => {
    const onLoad = (gltf) => {
      let src = null;
      gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
      if (!src) return reject(new Error('no mesh'));
      const geo = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry;
      geo.computeBoundingBox();
      const bb = geo.boundingBox, mh = bb.max.y - bb.min.y, cy0 = (bb.max.y + bb.min.y) / 2;
      // إحداثيات مُطبَّعة: الطول من -1 إلى 1 (نفس مقاييس النموذج الأصلي)
      const k = 2 / mh;
      const pos = geo.attributes.position, col = geo.attributes.color;
      const pivots = { body: [0, 0], armR: [-0.3, 0.42], armL: [0.3, 0.42], legR: [-0.13, -0.17], legL: [0.13, -0.17] };
      const buckets = { body: [], armR: [], armL: [], legR: [], legL: [] };
      const cbuckets = { body: [], armR: [], armL: [], legR: [], legL: [] };
      for (let t = 0; t < pos.count; t += 3) {
        let cx = 0, cy = 0;
        for (let v = 0; v < 3; v++) { cx += pos.getX(t + v); cy += (pos.getY(t + v) - cy0) * k; }
        cx = cx * k / 3; cy /= 3;
        let part = 'body';
        if (cy > -0.2 && cy < 0.42 && Math.abs(cx) > 0.25 + Math.max(0, cy - 0.25) * 0.5) part = cx < 0 ? 'armR' : 'armL';
        else if (cy < -0.2) part = cx < 0 ? 'legR' : 'legL';
        const [px, py] = pivots[part];
        for (let v = 0; v < 3; v++) {
          buckets[part].push(pos.getX(t + v) * k - px, (pos.getY(t + v) - cy0) * k - py, pos.getZ(t + v) * k);
          if (col) cbuckets[part].push(col.getX(t + v), col.getY(t + v), col.getZ(t + v));
        }
      }
      const mat = src.material;
      mat.metalness = 0; mat.roughness = 0.9;
      if (col) mat.vertexColors = true;
      const g = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
      g.add(body); body.add(model);
      const s = height / 2;
      model.scale.setScalar(s); model.position.y = s;
      const parts = { group: g, body };
      for (const name of Object.keys(buckets)) {
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.Float32BufferAttribute(buckets[name], 3));
        if (col) bg.setAttribute('color', new THREE.Float32BufferAttribute(cbuckets[name], 3));
        bg.computeVertexNormals();
        const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = true;
        const pivot = new THREE.Group(); pivot.position.set(pivots[name][0], pivots[name][1], 0);
        pivot.add(mesh); model.add(pivot);
        parts[name] = pivot;
      }
      // الذراع اليمنى (جهة -X) مائلة للخارج؛ زاوية تعديلها عند التصويب
      parts.armR.userData.aimZ = 0.45;
      const gun = new THREE.Group();
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.08), gunMat); barrel.position.y = -0.08;
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.13), gunMat); grip.position.set(0, 0.02, -0.06);
      gun.add(barrel, grip);
      gun.position.set(-0.27, -0.6, 0.05); gun.rotation.z = -0.45;
      parts.armR.add(gun); parts.gun = gun;
      resolve(parts);
    };
    // الملف محفوظ كـ JSON فيه GLB بترميز base64 (لأن بعض الاستضافات لا تخدم .glb)
    fetch(url).then((r) => r.json()).then((j) => {
      const bin = atob(j.data), buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new GLTFLoader().parse(buf.buffer, '', onLoad, reject);
    }).catch(reject);
  });
}
