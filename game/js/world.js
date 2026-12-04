// بناء المدينة: الطرق، المباني، الشاطئ، التصادم، شبكة الطرق والخريطة المصغّرة
import * as THREE from '../vendor/three.module.js';

export const N = 8;            // عدد البلوكات في كل اتجاه
export const BLOCK = 70;       // مسافة البلوك (مع الطريق)
export const ROAD = 16;        // عرض الطريق
export const HALF = N * BLOCK / 2;   // 280
export const LOT = BLOCK - ROAD;     // 54
export const LANE = 3.6;       // إزاحة المسار عن منتصف الطريق
export const BEACH_X = HALF + 70;    // بداية البحر
// أبراج الماسة: برجان وجسر مرتفع فوق البحر يوصل لجزيرة (من ملف dia1.fbx)
export const LM = {
  ox: 436, oz: -150, s: 1.2,            // موضع البرج الغربي ومقياس المجسّم
  deckY: 6.15, half: 4.0, ramp: 30,      // ارتفاع سطح الجسر، نصف عرضه، طول المنحدر
  x0: 436 - 76 * 1.2, x1: 436 + 315 * 1.2,
  island: { minX: 800, maxX: 935, minZ: -235, maxZ: -65 },
};
export const BOUNDS = { minX: -HALF - 14, maxX: LM.island.maxX, minZ: -HALF - 14, maxZ: HALF + 14 };
// ارتفاع سطح الجسر والمنحدرات، أو null خارجه
export function bridgeY(x, z) {
  if (Math.abs(z - LM.oz) > LM.half + 0.3) return null;
  if (x < LM.x0 - LM.ramp || x > LM.x1 + LM.ramp) return null;
  if (x < LM.x0) return LM.deckY * (x - (LM.x0 - LM.ramp)) / LM.ramp;
  if (x > LM.x1) return LM.deckY * ((LM.x1 + LM.ramp) - x) / LM.ramp;
  return LM.deckY;
}
export const onIsland = (x, z) => x > LM.island.minX && x < LM.island.maxX && z > LM.island.minZ && z < LM.island.maxZ;

export const roadLine = (i) => -HALF + i * BLOCK;
export const lotCenter = (i) => -HALF + i * BLOCK + BLOCK / 2;

// ---------- مواقع مميزة ----------
export const LOTS = {
  garage: [1, 1], hospital: [6, 1], police: [3, 6], bank: [4, 3],
  park: [3, 3], park2: [4, 4], gas: [5, 5], port1: [7, 6], port2: [7, 7],
  safehouse: [2, 5], mall: [5, 2], warehouse: [0, 6],
};
export const lotPos = (key, dx = 0, dz = 0) => new THREE.Vector3(lotCenter(LOTS[key][0]) + dx, 0, lotCenter(LOTS[key][1]) + dz);
export const nodePos = (i, j) => new THREE.Vector3(roadLine(i), 0, roadLine(j));

// ---------- التصادم ----------
export const colliders = [];
const CELL = 35;
const grid = new Map();
const key = (cx, cz) => cx * 1000 + cz;

export function addCollider(minX, maxX, minZ, maxZ, h = 20) {
  const c = { minX, maxX, minZ, maxZ, h };
  colliders.push(c);
  for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++)
    for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
      const k = key(cx, cz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(c);
    }
  return c;
}

const _q = new Set();
export function queryColliders(x, z, r) {
  _q.clear();
  for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
      const l = grid.get(key(cx, cz));
      if (l) for (const c of l) _q.add(c);
    }
  return _q;
}

// يدفع دائرة خارج المباني، ويعيد متجه الاصطدام أو null
export function resolveCircle(pos, r) {
  let hit = null;
  for (const c of queryColliders(pos.x, pos.z, r)) {
    const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
    const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
    let dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      dx /= d; dz /= d;
      pos.x += dx * (r - d); pos.z += dz * (r - d);
    } else {
      // داخل الصندوق: أخرجه من أقرب حافة
      const pens = [[pos.x - c.minX + r, -1, 0], [c.maxX - pos.x + r, 1, 0], [pos.z - c.minZ + r, 0, -1], [c.maxZ - pos.z + r, 0, 1]];
      pens.sort((a, b) => a[0] - b[0]);
      const p = pens[0];
      pos.x += p[1] * p[0]; pos.z += p[2] * p[0];
      dx = p[1]; dz = p[2];
    }
    hit = { x: dx, z: dz };
  }
  // حدود العالم
  if (pos.x < BOUNDS.minX) { pos.x = BOUNDS.minX; hit = { x: 1, z: 0 }; }
  if (pos.x > BOUNDS.maxX) { pos.x = BOUNDS.maxX; hit = { x: -1, z: 0 }; }
  if (pos.z < BOUNDS.minZ) { pos.z = BOUNDS.minZ; hit = { x: 0, z: 1 }; }
  if (pos.z > BOUNDS.maxZ) { pos.z = BOUNDS.maxZ; hit = { x: 0, z: -1 }; }
  return hit;
}

export function pointBlocked(x, y, z, minSize = 0) {
  for (const c of queryColliders(x, z, 0)) {
    if (minSize && (c.maxX - c.minX < minSize || c.maxZ - c.minZ < minSize)) continue;
    if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ && y < c.h) return true;
  }
  return false;
}

// هل يوجد مبنى بين نقطتين؟ (خط الرؤية)
export function segmentBlocked(a, b, ya = 1.5, yb = 1.5) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(len / 3));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    if (pointBlocked(a.x + dx * t, ya + (yb - ya) * t, a.z + dz * t)) return true;
  }
  return false;
}

// تقاطع شعاع مع المباني: يعيد أقرب مسافة
export function rayBuildings(origin, dir, maxDist) {
  let best = maxDist;
  for (const c of colliders) {
    let tmin = 0, tmax = best;
    const lo = [c.minX, 0, c.minZ], hi = [c.maxX, c.h, c.maxZ];
    const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo[a] || o[a] > hi[a]) { ok = false; break; } continue; }
      let t1 = (lo[a] - o[a]) / d[a], t2 = (hi[a] - o[a]) / d[a];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin < best) best = tmin;
  }
  return best;
}

// ---------- شبكة الطرق ----------
export const nodeIndex = (i, j) => i * (N + 1) + j;
export function nodeIJ(idx) { return [Math.floor(idx / (N + 1)), idx % (N + 1)]; }
export function nodeNeighbors(idx) {
  const [i, j] = nodeIJ(idx), out = [];
  if (i > 0) out.push(nodeIndex(i - 1, j));
  if (i < N) out.push(nodeIndex(i + 1, j));
  if (j > 0) out.push(nodeIndex(i, j - 1));
  if (j < N) out.push(nodeIndex(i, j + 1));
  return out;
}
export function nearestNode(x, z) {
  const i = Math.max(0, Math.min(N, Math.round((x + HALF) / BLOCK)));
  const j = Math.max(0, Math.min(N, Math.round((z + HALF) / BLOCK)));
  return nodeIndex(i, j);
}
export function nodeXZ(idx) { const [i, j] = nodeIJ(idx); return { x: roadLine(i), z: roadLine(j) }; }
// الخطوة التالية في مسار مانهاتن نحو العقدة الهدف
export function stepToward(from, to) {
  const [i, j] = nodeIJ(from), [ti, tj] = nodeIJ(to);
  if (i === ti && j === tj) return from;
  if (Math.abs(ti - i) >= Math.abs(tj - j)) return nodeIndex(i + Math.sign(ti - i), j);
  return nodeIndex(i, j + Math.sign(tj - j));
}
export function randomRoadPoint(rand = Math.random) {
  // نقطة عشوائية على طريق مع اتجاه
  const horizontal = rand() < 0.5;
  const line = Math.floor(rand() * (N + 1));
  const seg = Math.floor(rand() * N);
  const forward = rand() < 0.5;
  let from, to;
  if (horizontal) { from = nodeIndex(seg, line); to = nodeIndex(seg + 1, line); }
  else { from = nodeIndex(line, seg); to = nodeIndex(line, seg + 1); }
  if (!forward) [from, to] = [to, from];
  return { from, to, t: 0.2 + rand() * 0.6 };
}
export function laneOffset(from, to) {
  const a = nodeXZ(from), b = nodeXZ(to);
  const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
  return { x: -dz * LANE, z: dx * LANE, dx, dz };
}

// ---------- مولّد عشوائي ثابت ----------
function mulberry(seed) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ---------- القوام (Textures) ----------
function windowTexture(lit) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const r = mulberry(lit ? 7 : 3);
  g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    if (lit) g.fillStyle = r() < 0.45 ? `rgb(255,${200 + r() * 40 | 0},${120 + r() * 60 | 0})` : '#000';
    else g.fillStyle = '#6f8aa6';
    g.fillRect(x * 32 + 7, y * 32 + 8, 18, 17);
  }
  // البلاطة السفلية على الزاوية (للأسطح)
  g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, 4, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function roadTexture() {
  const S = 2048, span = N * BLOCK + ROAD, k = S / span;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#3a3c40'; g.fillRect(0, 0, S, S);
  const toPx = (v) => (v + span / 2) * k;
  g.lineWidth = 0.35 * k;
  for (let i = 0; i <= N; i++) {
    const p = toPx(roadLine(i));
    // خطوط منتصف صفراء متقطعة
    g.strokeStyle = '#e8c547'; g.setLineDash([3 * k, 3 * k]);
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, S); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(S, p); g.stroke();
  }
  g.setLineDash([]);
  // ممرات المشاة عند التقاطعات
  g.fillStyle = '#d9d9d9';
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = toPx(roadLine(i)), z = toPx(roadLine(j));
    for (let s = -3; s <= 3; s++) {
      g.fillRect(x + s * 1.8 * k - 0.5 * k, z - ROAD / 2 * k - 2.5 * k, 1 * k, 2.2 * k);
      g.fillRect(x + s * 1.8 * k - 0.5 * k, z + ROAD / 2 * k + 0.3 * k, 1 * k, 2.2 * k);
      g.fillRect(x - ROAD / 2 * k - 2.5 * k, z + s * 1.8 * k - 0.5 * k, 2.2 * k, 1 * k);
      g.fillRect(x + ROAD / 2 * k + 0.3 * k, z + s * 1.8 * k - 0.5 * k, 2.2 * k, 1 * k);
    }
    // إخفاء خطوط الوسط داخل التقاطع
    g.fillStyle = '#3a3c40'; g.fillRect(x - ROAD / 2 * k, z - ROAD / 2 * k, ROAD * k, ROAD * k);
    g.fillStyle = '#d9d9d9';
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// يغيّر إحداثيات UV لصندوق لتكرار النوافذ حسب الحجم
function scaleBoxUV(geo, w, h, d) {
  const uv = geo.attributes.uv;
  const faces = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) {
    const i = f * 4 + v;
    const [fw, fh] = faces[f];
    if (fw === 0) { uv.setXY(i, 0.01, 0.99); continue; }
    uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(fw / 7)), uv.getY(i) * Math.max(1, Math.round(fh / 5)));
  }
}

// ---------- بناء العالم ----------
export const world = { buildingMats: [], water: null, landmarks: {}, mapCanvas: null, treesPos: [] };

export function buildWorld(scene) {
  const rand = mulberry(2026);
  const span = N * BLOCK + ROAD;

  // الأرض (رمل)
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshLambertMaterial({ color: 0xd9c494 }));
  sand.rotation.x = -Math.PI / 2; sand.position.y = -0.05; sand.receiveShadow = true;
  scene.add(sand);

  // الطرق
  const road = new THREE.Mesh(new THREE.PlaneGeometry(span, span), new THREE.MeshLambertMaterial({ map: roadTexture() }));
  road.rotation.x = -Math.PI / 2; road.position.y = 0.01; road.receiveShadow = true;
  scene.add(road);

  // البحر
  const water = new THREE.Mesh(new THREE.PlaneGeometry(1200, 3000, 1, 1),
    new THREE.MeshPhongMaterial({ color: 0x1f8fb0, shininess: 90, specular: 0x99ddff, transparent: true, opacity: 0.92 }));
  water.rotation.x = -Math.PI / 2; water.position.set(BEACH_X + 600, 0.05, 0);
  scene.add(water); world.water = water;
  // شريط موج
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(3, 3000), new THREE.MeshBasicMaterial({ color: 0xeaf6f6, transparent: true, opacity: 0.7 }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(BEACH_X + 1, 0.07, 0); scene.add(foam);
  world.foam = foam;

  // مواد المباني
  const wallTex = windowTexture(false), litTex = windowTexture(true);
  const palette = [0xf1e6d0, 0xe3d3b5, 0xffffff, 0xc9d6df, 0xb8c9c4, 0xe8c9a8, 0x9fb7c9, 0xd7b899];
  for (const col of palette) {
    const m = new THREE.MeshLambertMaterial({ color: col, map: wallTex, emissive: 0xffffff, emissiveMap: litTex, emissiveIntensity: 0 });
    world.buildingMats.push(m);
  }
  const sidewalkMat = new THREE.MeshLambertMaterial({ color: 0xb9b4aa });
  const grassMat = new THREE.MeshLambertMaterial({ color: 0x6f9e4c });
  const plazaMat = new THREE.MeshLambertMaterial({ color: 0xd8cbb0 });
  const sidewalkGeo = new THREE.BoxGeometry(LOT, 0.25, LOT);

  const addBuilding = (x, z, w, d, h, mat, extra = {}) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    scaleBoxUV(geo, w, h, d);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true;
    scene.add(m);
    addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
    if (extra.roof) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w * 0.4, 2.5, d * 0.4), new THREE.MeshLambertMaterial({ color: 0x8a8a8a }));
      r.position.set(x, h + 1.25, z); scene.add(r);
    }
    return m;
  };
  const sign = (text, x, y, z, rotY = 0, color = '#c0392b', w = 14) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = color; g.fillRect(0, 0, 512, 128);
    g.fillStyle = '#fff'; g.font = 'bold 64px Tahoma, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.direction = 'rtl'; g.fillText(text, 256, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.y = rotY; scene.add(m);
    return m;
  };

  const special = {};
  for (const [k, v] of Object.entries(LOTS)) special[v[0] + ',' + v[1]] = k;

  const trees = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const cx = lotCenter(i), cz = lotCenter(j);
    const sw = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sw.position.set(cx, 0.125, cz); sw.receiveShadow = true; scene.add(sw);
    const kind = special[i + ',' + j];
    const inner = LOT - 8;
    const distC = Math.hypot(cx, cz) / HALF;
    const mat = () => world.buildingMats[Math.floor(rand() * world.buildingMats.length)];

    if (kind === 'park' || kind === 'park2') {
      const g = new THREE.Mesh(new THREE.BoxGeometry(inner + 4, 0.3, inner + 4), grassMat);
      g.position.set(cx, 0.2, cz); g.receiveShadow = true; scene.add(g);
      for (let t = 0; t < 10; t++) trees.push([cx + (rand() - 0.5) * inner, cz + (rand() - 0.5) * inner, 0.8 + rand() * 0.5]);
      if (kind === 'park') {
        // نافورة
        const f = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.5, 1, 24), plazaMat); f.position.set(cx, 0.6, cz); scene.add(f);
        const w = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 0.2, 24), new THREE.MeshPhongMaterial({ color: 0x3fb0d0 })); w.position.set(cx, 1.05, cz); scene.add(w);
        addCollider(cx - 4.5, cx + 4.5, cz - 4.5, cz + 4.5, 1.2);
      }
      continue;
    }
    if (kind === 'gas') {
      const p = new THREE.Mesh(new THREE.BoxGeometry(inner, 0.3, inner), plazaMat); p.position.set(cx, 0.2, cz); scene.add(p);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(24, 1, 14), new THREE.MeshLambertMaterial({ color: 0x1f7a3d })); roof.position.set(cx, 6, cz + 4); roof.castShadow = true; scene.add(roof);
      for (const dx of [-8, 8]) for (const dz of [0, 8]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, 6, 0.8), sidewalkMat); col.position.set(cx + dx, 3, cz + dz); scene.add(col);
        addCollider(cx + dx - 0.4, cx + dx + 0.4, cz + dz - 0.4, cz + dz + 0.4, 6);
      }
      addBuilding(cx, cz - 16, 20, 10, 5, world.buildingMats[2]);
      sign('محطة الريم', cx, 7.6, cz - 3, 0, '#1f7a3d', 12);
      world.landmarks.gas = new THREE.Vector3(cx, 0, cz + 4);
      continue;
    }
    if (kind === 'port1' || kind === 'port2') {
      const p = new THREE.Mesh(new THREE.BoxGeometry(inner + 4, 0.3, inner + 4), new THREE.MeshLambertMaterial({ color: 0x8d8d86 })); p.position.set(cx, 0.2, cz); scene.add(p);
      const cols = [0xc0392b, 0x2471a3, 0x1e8449, 0xd68910, 0x7d3c98];
      for (let a = 0; a < 6; a++) {
        const w = 12, d = 5, h = 5 * (1 + Math.floor(rand() * 2));
        const x = cx - 14 + (a % 2) * 26, z = cz - 16 + Math.floor(a / 2) * 15;
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: cols[Math.floor(rand() * cols.length)] }));
        m.position.set(x, h / 2, z); m.castShadow = true; scene.add(m);
        addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, h);
      }
      continue;
    }

    // مبانٍ عادية أو مميّزة
    if (kind === 'garage') {
      addBuilding(cx - 8, cz - 10, 30, 22, 9, world.buildingMats[5], { roof: true });
      const door = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), new THREE.MeshLambertMaterial({ color: 0x555555 }));
      door.position.set(cx - 8, 3, cz + 1.05); scene.add(door);
      sign('كراج منصور', cx - 8, 10.5, cz + 1.1, 0, '#d35400');
      addBuilding(cx + 16, cz + 14, 14, 14, 14, mat());
      world.landmarks.garage = new THREE.Vector3(cx - 8, 0, cz + 8);
      continue;
    }
    if (kind === 'hospital') {
      addBuilding(cx, cz - 4, 40, 30, 26, world.buildingMats[2], { roof: true });
      sign('مستشفى الريم', cx, 22, cz + 11.1, 0, '#2e86c1');
      const cross = sign('+', cx, 29, cz + 11.1, 0, '#e74c3c', 4); cross.scale.y = 4;
      world.landmarks.hospital = new THREE.Vector3(cx, 0, cz + 18);
      continue;
    }
    if (kind === 'police') {
      addBuilding(cx, cz + 4, 38, 26, 16, world.buildingMats[3], { roof: true });
      sign('مركز الشرطة', cx, 13, cz - 9.1, Math.PI, '#1b4f72');
      world.landmarks.police = new THREE.Vector3(cx, 0, cz - 18);
      continue;
    }
    if (kind === 'bank') {
      addBuilding(cx, cz, 36, 30, 34, world.buildingMats[6], { roof: true });
      sign('بنك الساحل', cx, 8, cz + 15.1, 0, '#b7950b');
      for (const dx of [-12, -4, 4, 12]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 7, 12), world.buildingMats[2]); col.position.set(cx + dx, 3.5, cz + 17); scene.add(col);
        addCollider(cx + dx - 0.9, cx + dx + 0.9, cz + 16.1, cz + 17.9, 7);
      }
      world.landmarks.bank = new THREE.Vector3(cx, 0, cz + 21);
      continue;
    }
    if (kind === 'mall') {
      addBuilding(cx, cz, 44, 40, 14, world.buildingMats[0], { roof: true });
      sign('مول الريم', cx, 11, cz + 20.1, 0, '#8e44ad');
      continue;
    }
    if (kind === 'warehouse') {
      addBuilding(cx, cz, 40, 28, 11, new THREE.MeshLambertMaterial({ color: 0x7f8c8d }));
      sign('مستودع ٧', cx, 9, cz - 14.1, Math.PI, '#566573');
      world.landmarks.warehouse = new THREE.Vector3(cx, 0, cz - 21);
      continue;
    }
    if (kind === 'safehouse') {
      addBuilding(cx - 10, cz - 8, 22, 22, 10, world.buildingMats[7]);
      addBuilding(cx + 14, cz + 10, 18, 20, 22, mat());
      trees.push([cx + 8, cz - 14, 1], [cx - 18, cz + 14, 1.1]);
      world.landmarks.safehouse = new THREE.Vector3(cx - 10, 0, cz + 8);
      continue;
    }

    // بلوك عادي
    const hScale = 1.4 - distC * 0.9;
    if (rand() < 0.28) {
      const w = inner - rand() * 10, d = inner - rand() * 10;
      addBuilding(cx, cz, w, d, 18 + rand() * 50 * hScale + 10, mat(), { roof: rand() < 0.5 });
    } else {
      const half = inner / 2;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (rand() < 0.15) { trees.push([cx + (a - 0.5) * half, cz + (b - 0.5) * half, 1]); continue; }
        const w = half - 3 - rand() * 4, d = half - 3 - rand() * 4;
        addBuilding(cx + (a - 0.5) * half, cz + (b - 0.5) * half, w, d, 6 + rand() * 30 * hScale + 4, mat(), { roof: rand() < 0.3 });
      }
    }
    // أشجار على الرصيف
    if (rand() < 0.6) trees.push([cx - LOT / 2 + 2, cz + (rand() - 0.5) * LOT * 0.8, 0.8]);
  }

  // الشاطئ: نخيل ومظلات وكورنيش
  for (let z = -HALF; z <= HALF; z += 22) { const tz = z + rand() * 6; if (Math.abs(tz - LM.oz) > 8) trees.push([HALF + 14, tz, 1.1]); }
  const umbrellaCols = [0xe74c3c, 0xf1c40f, 0x3498db, 0x1abc9c];
  for (let k = 0; k < 14; k++) {
    const x = HALF + 30 + rand() * 30, z = -HALF + rand() * 2 * HALF;
    if (Math.abs(z - LM.oz) < 9) continue;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3), sidewalkMat); pole.position.set(x, 1.5, z); scene.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(2, 0.8, 10), new THREE.MeshLambertMaterial({ color: umbrellaCols[k % 4] }));
    top.position.set(x, 3.1, z); top.castShadow = true; scene.add(top);
  }
  // رصيف المرسى والقارب
  const pier = new THREE.Mesh(new THREE.BoxGeometry(40, 0.6, 6), new THREE.MeshLambertMaterial({ color: 0x8b5a2b }));
  pier.position.set(BEACH_X + 14, 0.5, 210); scene.add(pier);
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(12, 1.6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff })); hull.position.y = 0.6; boat.add(hull);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 3), new THREE.MeshLambertMaterial({ color: 0x2c3e50 })); cab.position.set(-1, 2, 0); boat.add(cab);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(12.05, 0.3, 4.05), new THREE.MeshLambertMaterial({ color: 0xc0392b })); stripe.position.y = 0.9; boat.add(stripe);
  boat.position.set(BEACH_X + 30, 0, 216); scene.add(boat);
  world.boat = boat;
  world.landmarks.pier = new THREE.Vector3(BEACH_X + 2, 0, 210);
  world.landmarks.beach = new THREE.Vector3(HALF + 40, 0, -120);

  // جبال على الحدود (غرب/شمال/جنوب)
  const hillMat = new THREE.MeshLambertMaterial({ color: 0xb59a6a, flatShading: true });
  for (let k = 0; k < 40; k++) {
    const side = k % 3, t = (Math.floor(k / 3) / 13) * 2 - 1;
    const r = 30 + rand() * 30;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, 25 + rand() * 50, 6), hillMat);
    if (side === 0) m.position.set(-HALF - 50 - rand() * 30, 10, t * HALF * 1.2);
    if (side === 1) m.position.set(t * HALF * 1.2, 10, -HALF - 50 - rand() * 30);
    if (side === 2) m.position.set(t * HALF * 1.2, 10, HALF + 50 + rand() * 30);
    scene.add(m);
  }

  buildLandmarkBase(scene, trees, rand);

  // أشجار النخيل (Instanced)
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 7, 6); trunkGeo.translate(0, 3.5, 0);
  const leafGeo = new THREE.ConeGeometry(3.2, 1.6, 7); leafGeo.translate(0, 7.3, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x8b6b3d }), trees.length);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0x3d8b37, flatShading: true }), trees.length);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  trees.forEach(([x, z, sc], idx) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6);
    s.set(sc, sc, sc);
    mtx.compose(new THREE.Vector3(x, 0, z), q, s);
    trunks.setMatrixAt(idx, mtx); leaves.setMatrixAt(idx, mtx);
    addCollider(x - 0.4, x + 0.4, z - 0.4, z + 0.4, 7);
  });
  trunks.castShadow = leaves.castShadow = true;
  scene.add(trunks, leaves);
  world.treesPos = trees;

  buildMapCanvas();
}

// صورة الخريطة المصغّرة
function buildMapCanvas() {
  const S = 2; // بكسل لكل وحدة
  const W = (BOUNDS.maxX - BOUNDS.minX + 80) * S, H = (BOUNDS.maxZ - BOUNDS.minZ) * S;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const tx = (x) => (x - BOUNDS.minX) * S, tz = (z) => (z - BOUNDS.minZ) * S;
  g.fillStyle = '#c9b88a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#2d86a8'; g.fillRect(tx(BEACH_X), 0, W, H);
  g.fillStyle = '#4a4d52';
  const span = N * BLOCK + ROAD;
  g.fillRect(tx(-span / 2), tz(-span / 2), span * S, span * S);
  g.fillStyle = '#a7a299';
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++)
    g.fillRect(tx(lotCenter(i) - LOT / 2), tz(lotCenter(j) - LOT / 2), LOT * S, LOT * S);
  g.fillStyle = '#6f9e4c';
  for (const k of ['park', 'park2']) g.fillRect(tx(lotCenter(LOTS[k][0]) - LOT / 2 + 2), tz(lotCenter(LOTS[k][1]) - LOT / 2 + 2), (LOT - 4) * S, (LOT - 4) * S);
  // الجزيرة والجسر والأبراج
  const I = LM.island;
  g.fillStyle = '#d9c494'; g.fillRect(tx(I.minX), tz(I.minZ), (I.maxX - I.minX) * S, (I.maxZ - I.minZ) * S);
  g.fillStyle = '#d8d8d8'; g.fillRect(tx(LM.x0 - LM.ramp), tz(LM.oz - LM.half), (LM.x1 - LM.x0 + 2 * LM.ramp) * S, LM.half * 2 * S);
  g.fillStyle = '#31506b';
  for (const x of [LM.ox, LM.ox + 239 * LM.s]) g.fillRect(tx(x - 17), tz(LM.oz - 15), 34 * S, 37 * S);
  g.fillStyle = '#7b7f86';
  for (const c2 of colliders) if (c2.h > 3) g.fillRect(tx(c2.minX), tz(c2.minZ), (c2.maxX - c2.minX) * S, (c2.maxZ - c2.minZ) * S);
  world.mapCanvas = c; world.mapScale = S; world.mapOrigin = { x: BOUNDS.minX, z: BOUNDS.minZ };
}

// أرضية الجزيرة والمنحدرات ومنصّات الأبراج، والبحر كحواجز غير مرئية
function buildLandmarkBase(scene, trees, rand) {
  const I = LM.island, concrete = new THREE.MeshLambertMaterial({ color: 0xd6d2c8 });
  const island = new THREE.Mesh(new THREE.BoxGeometry(I.maxX - I.minX, 2, I.maxZ - I.minZ), new THREE.MeshLambertMaterial({ color: 0xd9c494 }));
  island.position.set((I.minX + I.maxX) / 2, -0.88, (I.minZ + I.maxZ) / 2); island.receiveShadow = true; scene.add(island);
  for (let k = 0; k < 16; k++) trees.push([I.minX + 12 + rand() * (I.maxX - I.minX - 24), I.minZ + 10 + rand() * (I.maxZ - I.minZ - 20), 0.9 + rand() * 0.4]);
  trees.splice(trees.length - 16, 16, ...trees.slice(-16).filter(([x, z]) => Math.abs(z - LM.oz) > 8 || x > LM.x1 + LM.ramp + 6));
  // منصّتا البرجين في البحر
  for (const x of [LM.ox, LM.ox + 239 * LM.s]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(44, 1.6, 46), concrete);
    p.position.set(x, -0.5, LM.oz + 3.5); p.receiveShadow = true; scene.add(p);
  }
  // المنحدران
  const len = Math.hypot(LM.ramp, LM.deckY), ang = Math.atan2(LM.deckY, LM.ramp), w = LM.half * 2 + 0.6;
  const railMat = new THREE.MeshLambertMaterial({ color: 0x555555 });
  for (const side of [-1, 1]) {
    const xs = side < 0 ? LM.x0 - LM.ramp / 2 : LM.x1 + LM.ramp / 2;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(len, 0.6, w), concrete);
    ramp.position.set(xs, LM.deckY / 2 - 0.3, LM.oz); ramp.rotation.z = side < 0 ? ang : -ang;
    ramp.castShadow = ramp.receiveShadow = true; scene.add(ramp);
    for (const dz of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.9, 0.15), railMat);
      rail.position.set(xs, LM.deckY / 2 + 0.45, LM.oz + dz * (LM.half + 0.25)); rail.rotation.z = ramp.rotation.z; scene.add(rail);
      // حاجز جانبي حتى لا يُصعد للمنحدر من الجنب
      addCollider(xs - LM.ramp / 2 + 4, xs + LM.ramp / 2, LM.oz + dz * (LM.half + 0.25) - 0.2, LM.oz + dz * (LM.half + 0.25) + 0.2, 1.2);
    }
  }
  // البحر: صناديق تصادم منخفضة تمنع المشي على الماء، إلا على الجسر والجزيرة
  const W0 = BEACH_X + 8, zA = BOUNDS.minZ - 5, zB = BOUNDS.maxZ + 5, h = 0.4;
  const zc0 = LM.oz - LM.half - 0.3, zc1 = LM.oz + LM.half + 0.3;
  addCollider(W0, I.maxX + 5, zA, I.minZ, h);
  addCollider(W0, I.maxX + 5, I.maxZ, zB, h);
  addCollider(W0, I.minX, I.minZ, zc0, h);
  addCollider(W0, I.minX, zc1, I.maxZ, h);
}

// تحميل مجسّم الأبراج والجسر (GLB محفوظ كـ JSON بترميز base64)
export async function loadLandmark(scene, GLTFLoader, url) {
  const j = await (await fetch(url)).json();
  const bin = atob(j.data), buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer, '', res, rej));
  const root = gltf.scene;
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    const m = o.material; m.flatShading = true; m.needsUpdate = true;
    if (m.name === 'BLUE GLASS') { m.color.setHex(0x5f9cc9); m.roughness = 0.35; m.emissive = new THREE.Color(0x2a6aa0); m.emissiveIntensity = 0.15; world.glassMat = m; }
    if (m.name === 'STAINLESS STEEL') m.color.setHex(0x8e99a3);
    if (m.name === 'Light Grey') m.color.setHex(0xb8bcc0);
  });
  root.scale.setScalar(LM.s);
  root.position.set(LM.ox, 0, LM.oz);
  scene.add(root);
  world.landmark = root;
  return root;
}
