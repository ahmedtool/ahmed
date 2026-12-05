// نماذج السيارات والمشاة وفيزياء القيادة
import * as THREE from '../vendor/three.module.js';
import { resolveCircle } from './world.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { buildRig, animateRig } from './rig.js';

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
    // الأبواب الأمامية: ننقل محورها إلى المفصّلة (الحافة الأمامية) حتى تُفتح كباب حقيقي
    // نضع كل باب أمامي داخل محور عند المفصّلة (قد يكون الباب مجموعة من عدة أجزاء)
    const doorObjs = [];
    t.traverse((o) => { if (/Door_F[LR]$/.test(o.name) && o.parent) doorObjs.push(o); });
    for (const o of doorObjs) {
      const parent = o.parent;
      parent.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(o);
      // من إحداثيات العالم إلى إحداثيات الأب
      const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
      bb.applyMatrix4(inv);
      const hinge = new THREE.Vector3((bb.min.x + bb.max.x) / 2, 0, bb.max.z - 0.02 * (bb.max.z - bb.min.z));
      const pivot = new THREE.Group(); pivot.name = o.name + '_pivot';
      pivot.position.copy(hinge); pivot.userData.side = hinge.x > 0 ? 'L' : 'R';
      parent.add(pivot); pivot.add(o); o.position.sub(hinge);
    }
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
  const wheels = [], front = [], doors = {};
  let red = null, blue = null, body = null;
  model.traverse((o) => {
    if (o.userData.side) doors[o.userData.side] = o;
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
  return { group, lightbar, wheels, front, doors };
}

export function upgradeCarMesh(car, scene) {
  if (car.model || !hasCarModel(car.type)) return;
  const m = makeModelCar(car.type, car.color);
  scene.remove(car.mesh);
  scene.add(m.group);
  car.mesh = m.group; car.lightbar = m.lightbar; car.wheels = m.wheels; car.frontWheels = m.front; car.doors = m.doors; car.model = true;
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
    color, model: useModel, wheels: built.wheels || null, frontWheels: built.front || null, doors: built.doors || null, doorOpen: 0, doorTarget: 0,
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
// ---------- فيزياء القيادة ----------
// السرعة الأمامية car.speed والانزلاق الجانبي car.slip (م/ث) في إطار السيارة.
// توجيه بنموذج الدراجة (زاوية عجلات تقل مع السرعة)، حدّ تماسك الإطارات μg،
// قصور ذاتي في الدوران، فرامل يد تفقد تماسك الخلف (درفت)، وناقل حركة بستة غيارات.
const G = 9.81;
const GEARS = [0.2, 0.36, 0.52, 0.68, 0.84, 1.02];
function springTo(car, key, target, dt, k = 70, c = 10) {
  const v = key + 'V';
  const vel = car[v] || 0;
  car[v] = vel + ((target - car[key]) * k - vel * c) * dt;
  car[key] += car[v] * dt;
}
export function stepCar(car, dt) {
  const T = car.T, inp = car.input;
  if (car.dead) { inp.throttle = 0; inp.steer = 0; inp.brake = 1; inp.handbrake = 0; }
  if (car.slip === undefined) { car.slip = 0; car.yawRate = 0; car.visPitch = 0; car.visRoll = 0; car.gear = 1; car.rpm = 900; car.shiftT = 0; car.skid = 0; car.steerAng = 0; }
  const v0 = car.speed, absV = Math.abs(v0);
  const wheelbase = T.len * 0.6;
  const mu = (T.max > 44 ? 1.08 : 0.98) * G;            // تماسك الإطارات
  let ax = 0;                                             // تسارع طولي

  // ---- ناقل الحركة ----
  const ratio = Math.max(0, v0) / T.max;
  // تبديل بتخلّف (hysteresis) حتى لا يتذبذب بين غيارين
  if (car.gear < GEARS.length && ratio > GEARS[car.gear - 1]) { car.gear++; if (inp.throttle > 0) car.shiftT = 0.22; }
  else if (car.gear > 1 && ratio < GEARS[car.gear - 2] * 0.85) car.gear--;
  const gi = car.gear - 1;
  car.shiftT = Math.max(0, car.shiftT - dt);
  const lo = gi ? GEARS[gi - 1] : 0, hi = GEARS[gi];
  car.rpm = v0 < 0 ? 1200 + absV / T.max * 9000 : 900 + Math.min(1, (ratio - lo) / (hi - lo)) * (gi ? 4600 : 5600) + (gi ? 1500 : 0);

  // ---- محرك وفرامل ----
  const braking = inp.brake || (inp.throttle < 0 && v0 > 0.6) || (inp.throttle > 0 && v0 < -0.6);
  if (braking) {
    const dec = 10.5 * (inp.brake && inp.throttle >= 0 ? 0.9 : 1);
    ax = -Math.sign(v0) * Math.min(dec, absV / dt);
  } else if (inp.throttle > 0) {
    // عزم أكبر في الغيارات المنخفضة ويقل قرب السرعة القصوى
    const torque = T.acc * (0.78 - gi * 0.06) * Math.max(0, 1 - Math.pow(Math.max(0, v0) / T.max, 2.2));
    ax = inp.throttle * torque * (car.shiftT > 0 ? 0.15 : 1);
  } else if (inp.throttle < 0) {
    ax = v0 > -T.max * 0.3 ? inp.throttle * T.acc * 0.55 : 0;  // رجوع
  }
  // مقاومة الهواء والتدحرج + فرملة المحرك عند رفع القدم
  const resist = 0.25 + 0.00045 * v0 * v0 * (36 / T.max) + (inp.throttle === 0 && !braking ? 1.1 : 0);
  if (inp.handbrake) ax -= Math.sign(v0) * 4.5;
  let nv = v0 + ax * dt;
  const r = resist * dt;
  nv = Math.abs(nv) <= r ? 0 : nv - Math.sign(nv) * r;
  if (braking && Math.sign(nv) !== Math.sign(v0)) nv = 0;
  car.speed = Math.max(-T.max * 0.3, Math.min(T.max, nv));
  const realAx = (car.speed - v0) / dt;

  // ---- التوجيه ----
  // المقود يلف بسرعة محدودة ويرجع أسرع، وزاوية العجلات تقل مع السرعة
  const sRate = Math.abs(inp.steer) < Math.abs(car.steerVis) ? 5 : 3.2;
  car.steerVis += Math.max(-sRate * dt, Math.min(sRate * dt, inp.steer - car.steerVis));
  const maxAng = 0.6 * (T.turn / 2.1) / (1 + absV / 16);
  car.steerAng = car.steerVis * maxAng;
  let yawT = car.speed * Math.tan(car.steerAng) / wheelbase;
  const yawGrip = mu / Math.max(absV, 1);                // قصور التوجيه عند تجاوز حد التماسك
  if (!inp.handbrake) yawT = Math.max(-yawGrip, Math.min(yawGrip, yawT));
  else yawT *= 1.5;                                       // الخلف ينفلت
  const yk = inp.handbrake ? 3.5 : 7;
  car.yawRate += (yawT - car.yawRate) * Math.min(1, dt * yk);
  // الانزلاق الجانبي يعيد توجيه السيارة جزئياً (تصحيح ذاتي)
  car.yawRate -= car.slip * 0.04 * dt * Math.sign(car.speed || 1);
  const dh = car.yawRate * dt;
  car.heading += dh;

  // ---- الانزلاق: السرعة لا تلحق الاتجاه فوراً ----
  const c = Math.cos(dh), s = Math.sin(dh);
  const f = car.speed * c + car.slip * s;
  let l = car.slip * c - car.speed * s;
  // الإطار المنزلق أقل تماسكاً من الثابت، فالدرفت يستمر قليلاً بعد ترك فرامل اليد
  const sliding = Math.abs(car.slip) > 3;
  const grip = inp.handbrake ? 1.3 : car.dead ? 3 : sliding ? (inp.throttle > 0 ? 2.6 : 3.8) : 9;
  const lost = l * (1 - Math.exp(-grip * dt));
  l -= lost;
  car.speed = f - Math.sign(f) * Math.min(Math.abs(f), Math.abs(lost) * 0.35); // الاحتكاك الجانبي يأكل من السرعة
  car.slip = l;
  car.skid = Math.max(0, Math.abs(car.slip) - 2.2) + (braking && absV > 14 ? 1.5 : 0) + (inp.handbrake && absV > 6 ? 2 : 0);

  // ---- الحركة ----
  const sh = Math.sin(car.heading), ch = Math.cos(car.heading);
  car.pos.x += (sh * car.speed + ch * car.slip) * dt;
  car.pos.z += (ch * car.speed - sh * car.slip) * dt;

  // ---- التصادم ----
  const before = Math.hypot(car.speed, car.slip);
  const hit = resolveCircle(car.pos, T.wid * 0.62);
  const fx = sh * T.len * 0.32, fz = ch * T.len * 0.32;
  const front = { x: car.pos.x + fx, z: car.pos.z + fz };
  const back = { x: car.pos.x - fx, z: car.pos.z - fz };
  const h1 = resolveCircle(front, T.wid * 0.55);
  const h2 = resolveCircle(back, T.wid * 0.55);
  if (h1) { car.pos.x += front.x - (car.pos.x + fx); car.pos.z += front.z - (car.pos.z + fz); }
  if (h2) { car.pos.x += back.x - (car.pos.x - fx); car.pos.z += back.z - (car.pos.z - fz); }
  let impact = 0;
  if (hit || h1 || h2) {
    const n = hit || h1 || h2;
    const vx = sh * car.speed + ch * car.slip, vz = ch * car.speed - sh * car.slip;
    const into = -(vx * n.x + vz * n.z);
    if (into > 0) {
      impact = into;
      // نحذف مركّبة السرعة الداخلة في الجدار ونُبقي الانزلاق على امتداده
      const rx = vx + n.x * into * 1.15, rz = vz + n.z * into * 1.15;
      car.speed = (rx * sh + rz * ch) * 0.8;
      car.slip = (rx * ch - rz * sh) * 0.6;
      if (h1 || h2) car.yawRate += (h1 ? 1 : -1) * (n.x * ch - n.z * sh) * Math.min(1.5, into * 0.06);
    }
  }
  syncCar(car);

  // ---- حركة الهيكل (تمايل وغطس) ----
  const latAcc = car.speed * car.yawRate;
  springTo(car, 'visPitch', Math.max(-0.07, Math.min(0.07, -realAx * 0.0055)), dt);
  springTo(car, 'visRoll', Math.max(-0.075, Math.min(0.06, latAcc * 0.006)), dt, 60, 8);

  // ---- العجلات ----
  const spin = inp.handbrake ? 0 : car.speed * dt / 0.34;
  if (car.wheels) {
    for (const w of car.wheels) w.rotation.x += car.frontWheels.includes(w) ? car.speed * dt / 0.34 : spin;
    for (const w of car.frontWheels) w.rotation.y = car.steerAng * 1.1;
  } else car.mesh.children.forEach((ch2) => { if (ch2.geometry === wheelGeo) ch2.rotation.x += car.speed * dt / 0.34; });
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
  if (m.rig) { if (!p.dead) animateRig(p, dt); return; }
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
      // نطبّع الإحداثيات (الطول من -1 إلى 1) ونبني هيكلاً عظمياً بأوزان جلد ناعمة
      const geo = src.geometry.clone();
      geo.computeBoundingBox();
      const bb = geo.boundingBox, k = 2 / (bb.max.y - bb.min.y), cy0 = (bb.max.y + bb.min.y) / 2;
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) * k, (pos.getY(i) - cy0) * k, pos.getZ(i) * k);
      geo.deleteAttribute('normal'); geo.computeVertexNormals();
      const mat = src.material;
      mat.metalness = 0; mat.roughness = 0.9;
      if (geo.attributes.color) mat.vertexColors = true;
      const rig = buildRig(geo, mat);
      const g = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group();
      g.add(body); body.add(model);
      const s = height / 2;
      model.scale.setScalar(s); model.position.y = s;
      model.add(rig.mesh);
      const parts = { group: g, body, model, rig, scale: s };
      // المسدس في اليد اليمنى على امتداد الساعد
      const gun = new THREE.Group();
      const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.08), gunMat); barrel.position.y = -0.1;
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.13), gunMat); grip.position.set(0, -0.02, -0.07);
      gun.add(barrel, grip);
      gun.position.set(-0.03, -0.07, 0.02);
      rig.bones.handR.add(gun); parts.gun = gun;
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
