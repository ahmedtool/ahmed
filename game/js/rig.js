// هيكل عظمي تلقائي لشخصية اللاعب + حركة إجرائية واقعية
// المجسّم الأصلي بلا عظام، فنبني له هيكلاً من نسبه (الطول مُطبَّع من -1 إلى 1،
// الوجه نحو +Z، اليسار نحو +X)، ونوزّع أوزان الجلد حسب البعد عن كل عظمة ثم ننعّمها
// على شبكة المجسّم حتى لا تظهر شقوق عند المفاصل.
import * as THREE from '../vendor/three.module.js';

// مواضع المفاصل بالإحداثيات المُطبَّعة (الجهة اليسرى، واليمنى مرآتها)
const J = {
  hips: [0, -0.1, 0], spine: [0, 0.08, -0.01], chest: [0, 0.34, -0.02], neck: [0, 0.68, -0.03], head: [0, 0.8, -0.01], headTop: [0, 1.0, 0],
  clav: [0.1, 0.6, -0.04], upperArm: [0.275, 0.56, -0.05], foreArm: [0.398, 0.26, -0.025], hand: [0.5, 0.06, 0.05], handEnd: [0.54, -0.12, 0.09],
  thigh: [0.1, -0.09, 0.0], shin: [0.175, -0.51, -0.02], foot: [0.21, -0.87, -0.06], toe: [0.235, -0.97, 0.15],
};
const side = (p, s) => [p[0] * s, p[1], p[2]];
// تعريف العظام: الاسم، المفصل، الطرف (لحساب المسافة)، الأب
function boneDefs() {
  const d = [
    ['hips', J.hips, J.spine, null], ['spine', J.spine, J.chest, 'hips'], ['chest', J.chest, J.neck, 'spine'],
    ['neck', J.neck, J.head, 'chest'], ['head', J.head, J.headTop, 'neck'],
  ];
  for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
    d.push(['clav' + n, side(J.clav, s), side(J.upperArm, s), 'chest'],
      ['upperArm' + n, side(J.upperArm, s), side(J.foreArm, s), 'clav' + n],
      ['foreArm' + n, side(J.foreArm, s), side(J.hand, s), 'upperArm' + n],
      ['hand' + n, side(J.hand, s), side(J.handEnd, s), 'foreArm' + n],
      ['thigh' + n, side(J.thigh, s), side(J.shin, s), 'hips'],
      ['shin' + n, side(J.shin, s), side(J.foot, s), 'thigh' + n],
      ['foot' + n, side(J.foot, s), side(J.toe, s), 'shin' + n]);
  }
  return d;
}

function segDist(px, py, pz, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / (abx * abx + aby * aby + abz * abz)));
  const dx = px - a[0] - abx * t, dy = py - a[1] - aby * t, dz = pz - a[2] - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// geo: هندسة مفهرسة بإحداثيات مُطبَّعة
export function buildRig(geo, material) {
  const defs = boneDefs();
  const idx = Object.fromEntries(defs.map((d, i) => [d[0], i]));
  const NB = defs.length;
  const pos = geo.attributes.position, n = pos.count;
  const W = new Float32Array(n * NB);
  // جيران كل رأس (للتنعيم ولفصل الذراع عن الجذع)
  const nb = Array.from({ length: n }, () => []);
  if (geo.index) {
    const I = geo.index.array;
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { nb[I[t + k]].push(I[t + (k + 1) % 3], I[t + (k + 2) % 3]); }
  }
  // الذراع = المكوّن المتصل باليد تحت مستوى الإبط (الذراع منفصلة عن الجذع هناك)
  const armOf = new Int8Array(n);
  for (const sgn of [1, -1]) {
    let seed = 0;
    for (let v = 0; v < n; v++) if (pos.getX(v) * sgn > pos.getX(seed) * sgn) seed = v;
    const stack = [seed]; armOf[seed] = sgn;
    while (stack.length) {
      const v = stack.pop();
      for (const u of nb[v]) if (!armOf[u] && pos.getY(u) < 0.38) { armOf[u] = sgn; stack.push(u); }
    }
  }
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v), ax = Math.abs(x);
    const S = x >= 0 ? 'L' : 'R';
    // العظام المسموحة حسب المنطقة (حتى لا تسحب الذراع جانب الصدر أو الساق الأخرى)
    let cand;
    if (y < -0.19) cand = [['thigh' + S, 1], ['shin' + S, 1], ['foot' + S, 1], ['hips', 0.6]];
    else if (armOf[v]) cand = [['upperArm' + S, 1], ['foreArm' + S, 1], ['hand' + S, 1]];
    else if (y >= 0.38 && y < 0.66 && ax > 0.25) cand = [['upperArm' + S, 1], ['clav' + S, 0.8], ['chest', 0.5]];
    else {
      cand = [['hips', 1], ['spine', 1], ['chest', 1], ['neck', 1], ['head', 1], ['clav' + S, 0.7]];
      if (y > 0.42 && ax > 0.2) cand.push(['upperArm' + S, 0.3]);
      if (y < -0.02) cand.push(['thigh' + S, 0.5]);
    }
    let sum = 0;
    for (const [name, f] of cand) {
      const d = defs[idx[name]];
      const dist = segDist(x, y, z, d[1], d[2]) + 0.02;
      const w = f / (dist * dist * dist * dist);
      W[v * NB + idx[name]] = w; sum += w;
    }
    for (const [name] of cand) W[v * NB + idx[name]] /= sum;
  }
  // تنعيم الأوزان على الشبكة (يمنع التشقق عند الكتف والورك)
  if (geo.index) {
    const T = new Float32Array(W.length);
    for (let it = 0; it < 3; it++) {
      for (let v = 0; v < n; v++) {
        const o = v * NB; let c = 1;
        for (let b = 0; b < NB; b++) T[o + b] = W[o + b];
        for (const u of nb[v]) { const ou = u * NB; for (let b = 0; b < NB; b++) T[o + b] += W[ou + b]; c++; }
        for (let b = 0; b < NB; b++) T[o + b] /= c;
      }
      W.set(T);
    }
  }
  // أعلى ٤ عظام لكل رأس
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const o = v * NB, best = [];
    for (let b = 0; b < NB; b++) if (W[o + b] > 0.002) best.push([W[o + b], b]);
    best.sort((a, b) => b[0] - a[0]);
    let s = 0;
    for (let k = 0; k < 4 && k < best.length; k++) s += best[k][0];
    for (let k = 0; k < 4; k++) { if (k < best.length) { si[v * 4 + k] = best[k][1]; sw[v * 4 + k] = best[k][0] / s; } }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));

  const bones = defs.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  defs.forEach(([name, j, , parent], i) => {
    const b = bones[i];
    if (parent) { const pj = defs[idx[parent]][1]; b.position.set(j[0] - pj[0], j[1] - pj[1], j[2] - pj[2]); bones[idx[parent]].add(b); }
    else b.position.set(j[0], j[1], j[2]);
  });
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.castShadow = true; mesh.frustumCulled = false;
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const B = Object.fromEntries(bones.map((b) => [b.name, b]));
  // أطوال العظام وطرفها (لحل IK)
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const info = {
    thigh: len(J.thigh, J.shin), shin: len(J.shin, J.foot), upperArm: len(J.upperArm, J.foreArm), foreArm: len(J.foreArm, J.hand),
    hipY: J.thigh[1], ankleY: J.foot[1], soleY: -1.0, hipsRest: new THREE.Vector3(...J.hips),
    toeLocal: new THREE.Vector3(J.toe[0] - J.foot[0], J.toe[1] - J.foot[1], J.toe[2] - J.foot[2]),
  };
  info.legLen = info.thigh + info.shin;
  return { mesh, bones: B, info };
}

// ================= الحركة =================
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// توجيه عظمة بحيث يشير اتجاهها الأصلي (نحو ابنها) إلى dirWorld
function aimBone(bone, child, dirWorld) {
  bone.parent.getWorldQuaternion(_q1);
  _v1.copy(dirWorld).applyQuaternion(_q1.invert()).normalize();
  _v2.copy(child.position).normalize();
  bone.quaternion.setFromUnitVectors(_v2, _v1);
  bone.updateMatrixWorld(true);
}
// IK بعظمتين: upper → lower → end، الهدف وقطب الانثناء بإحداثيات العالم
function solveIK(upper, lower, end, target, pole, la, lb) {
  upper.getWorldPosition(_v3);
  const scale = upper.parent.getWorldScale(_v4).x;
  const a = la * scale, b = lb * scale;
  const toT = _v1.copy(target).sub(_v3);
  let d = toT.length();
  const u = toT.normalize();
  d = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-4, d));
  const k = _v2.copy(pole).sub(_v3);
  k.addScaledVector(u, -k.dot(u)).normalize();
  const cosA = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);
  const w1 = new THREE.Vector3().copy(u).multiplyScalar(cosA).addScaledVector(k, sinA);
  const knee = new THREE.Vector3().copy(_v3).addScaledVector(w1, a);
  const endP = new THREE.Vector3().copy(_v3).addScaledVector(u, d);
  aimBone(upper, lower, w1);
  aimBone(lower, end, endP.sub(knee));
}

// تحويل نقطة من فضاء الشخصية (model) إلى العالم
function toWorld(model, x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(model.matrixWorld); }

/*
 حالة الحركة في p:
   p.vel (Vector3 بالعالم م/ث) — p.facing — p.aiming — p.aimPitch — p.holstered
 الدورة: phase من 0..1 لخطوتين (يسار ثم يمين)، تتقدّم بالمسافة المقطوعة فلا تنزلق القدم.
*/
export function animateRig(p, dt) {
  const parts = p.parts, B = parts.rig.bones, info = parts.rig.info, model = parts.model;
  parts.group.updateMatrixWorld(true);
  const st = parts.anim || (parts.anim = { phase: 0, run: 0, speed: 0, lean: 0, side: 0, breath: 0, aim: 0, prevFacing: p.facing, turn: 0, bob: 0, fall: 0 });
  const s = parts.scale; // متر لكل وحدة مُطبَّعة
  const vel = p.vel || _v4.set(0, 0, 0);
  const sh = Math.sin(p.facing), ch = Math.cos(p.facing);
  // السرعة في إطار الشخصية: أمامي وجانبي (اليسار +X)
  const vF = vel.x * sh + vel.z * ch, vS = vel.x * ch - vel.z * sh;
  const speed = Math.hypot(vF, vS);
  st.speed = speed;
  st.run += (smooth(2.4, 4.2, speed) - st.run) * Math.min(1, dt * 5);
  const run = st.run;
  const moving = smooth(0.15, 0.6, speed);
  // معدل الالتفاف (للميلان في المنعطفات)
  let dF = p.facing - st.prevFacing; while (dF > Math.PI) dF -= 2 * Math.PI; while (dF < -Math.PI) dF += 2 * Math.PI;
  st.prevFacing = p.facing;
  st.turn += ((dt > 0 ? dF / dt : 0) - st.turn) * Math.min(1, dt * 6);
  st.aim += ((p.aiming ? 1 : 0) - st.aim) * Math.min(1, dt * 12);

  // طول الدورة (خطوتان) يزيد مع السرعة كما عند البشر
  // يتناسب مع طول الساق (ساقا هذه الشخصية أقصر من المعتاد)
  const legM = info.legLen * s, legK = Math.min(1, legM / 0.9);
  const cycle = (0.95 + 0.33 * speed) * legK;          // متر لكل دورة
  st.phase = (st.phase + speed * dt / cycle) % 1;
  const duty = lerp(0.56, lerp(0.34, 0.27, smooth(5, 7, speed)), run); // نسبة ملامسة القدم للأرض
  const stride = cycle * duty / s;                     // طول الملامسة بالوحدات المُطبَّعة
  const lift = lerp(0.07, 0.2, run) / s * moving;
  const dirF = speed > 0.05 ? vF / speed : 1, dirS = speed > 0.05 ? vS / speed : 0;

  // ارتفاع الحوض: ينخفض قليلاً مع الركض، ويتذبذب مرتين في الدورة
  const legLen = info.legLen;
  const ph2 = (st.phase - duty / 2) * 4 * Math.PI;
  const bobAmp = lerp(0.022, 0.045, run) / s * moving;
  const bob = run > 0.5 ? -Math.cos(ph2) * bobAmp : Math.cos(ph2) * bobAmp; // الركض: أدنى نقطة عند منتصف الملامسة
  const breath = Math.sin((st.breath += dt * 1.6)) * 0.006 * (1 - moving);
  const sway = Math.sin(st.phase * 2 * Math.PI) * lerp(0.018, 0.008, run) / s * moving; // انتقال الوزن يميناً ويساراً

  // مواضع القدمين (بإحداثيات الشخصية) قبل تحديد ارتفاع الحوض
  const groundLocalY = info.ankleY;                    // الكاحل فوق الأرض بمسافته الأصلية
  const feet = [];
  for (const [S, sx, off] of [['L', 1, 0], ['R', -1, 0.5]]) {
    const t = (st.phase + off) % 1;
    let along, up = 0, toeDown = 0;
    const stance = t < duty;
    const heelOff = stance ? smooth(0.6, 1, t / duty) * lerp(0.4, 0.6, run) * moving : 0;
    if (stance) { along = 0.5 - t / duty; up = Math.sin(heelOff) * 0.2; } // ملامسة: من الأمام إلى الخلف، والكعب يرتفع قبل الإقلاع
    else {                                               // أرجحة: قوس للأمام مع رفع
      const u = (t - duty) / (1 - duty);
      const e = u * u * (3 - 2 * u);
      along = -0.5 + e;
      up = Math.sin(Math.PI * Math.min(1, u * 1.15)) * lift;
      toeDown = Math.sin(Math.PI * u) * lerp(0.35, 0.8, run);
    }
    along *= stride * moving * (0.55 + 0.45 * Math.abs(dirF)); // الخطوة الجانبية أقصر
    const baseX = J.foot[0] * sx * lerp(1, 0.72, run);   // الأقدام أقرب للخط الأوسط عند الركض
    feet.push({ S, sx, t, stance, heelOff, toeDown, x: baseX + along * dirS, y: groundLocalY + up, z: J.foot[2] + along * dirF });
  }
  // ارتفاع الحوض: أعلى ما تسمح به الساق الملامسة للأرض (فيرتفع في منتصف الخطوة وينخفض عند تبديل القدمين)
  const thighDY = J.thigh[1] - J.hips[1], L99 = legLen * 0.99;
  let hipT = info.hipsRest.y + (run > 0.5 ? bob : 0) - lerp(0, 0.045, run) * moving / s;
  for (const f of feet) {
    if (!f.stance) continue;
    const dx = f.x - (J.thigh[0] * f.sx + sway), dz = f.z - J.thigh[2];
    const h2 = L99 * L99 - dx * dx - dz * dz;
    if (h2 > 0) hipT = Math.min(hipT, f.y + Math.sqrt(h2) - thighDY);
  }
  if (st.hipY === undefined) st.hipY = hipT;
  st.hipY += (hipT - st.hipY) * Math.min(1, dt * 16);
  B.hips.position.set(info.hipsRest.x + sway, st.hipY, info.hipsRest.z);

  // دوران الحوض مع الخطوة + ميلان الجسم للأمام مع السرعة وللداخل في المنعطفات
  const pelvisYaw = -Math.cos(st.phase * 2 * Math.PI) * lerp(0.12, 0.2, run) * moving * (1 - st.aim * 0.5);
  const leanT = (lerp(0.04, 0.2, run) * moving + 0) * dirF * (1 - st.aim * 0.7);
  st.lean += (leanT - st.lean) * Math.min(1, dt * 6);
  const bankT = Math.max(-0.25, Math.min(0.25, -st.turn * speed * 0.035));
  st.side += (bankT - st.side) * Math.min(1, dt * 6);
  B.hips.rotation.set(st.lean * 0.5, pelvisYaw, st.side * 0.6 + Math.sin(st.phase * 2 * Math.PI) * 0.03 * moving);
  // الجذع يدور عكس الحوض (حركة الأكتاف المعاكسة)
  const aimYaw = st.aim * -0.2;
  B.spine.rotation.set(st.lean * 0.4 + breath, -pelvisYaw * 0.9 + aimYaw * 0.5, -st.side * 0.3);
  B.chest.rotation.set(st.lean * 0.3 + breath * 1.5 + (st.aim ? -0.04 * st.aim : 0), -pelvisYaw * 0.5 + aimYaw * 0.5, 0);
  // الرأس يثبّت النظر للأمام / نحو التصويب
  const headPitch = -st.lean * 0.9 + st.aim * (p.aimPitch || 0) * 0.6;
  B.neck.rotation.set(headPitch * 0.4, pelvisYaw * 0.4 - aimYaw * 0.5, st.side * 0.2);
  B.head.rotation.set(headPitch * 0.6, pelvisYaw * 0.3 - aimYaw * 0.4, st.side * 0.2);
  B.hips.updateMatrixWorld(true);
  model.updateMatrixWorld(true);

  // ---- الساقان بـ IK: القدم ثابتة على الأرض أثناء الملامسة ----
  for (const f of feet) {
    const { S, sx, t, heelOff, toeDown } = f;
    const target = toWorld(model, f.x, f.y, f.z);
    const thigh = B['thigh' + S], shin = B['shin' + S], foot = B['foot' + S];
    // قطب الركبة: أمام الركبة قليلاً للخارج
    const kneeP = toWorld(model, J.shin[0] * sx * 1.3 + dirS * 0.3, J.shin[1], J.shin[2] + 1.0 * dirF + 0.2);
    solveIK(thigh, shin, foot, target, kneeP, info.thigh, info.shin);
    // القدم: مسطّحة على الأرض، مع رفع الكعب قبل الإقلاع وثني الأصابع في الأرجحة
    model.getWorldQuaternion(_q2);
    const heelStrike = t < duty ? (1 - smooth(0, 0.15, t / duty)) * -0.2 * moving * (1 - run) : 0;
    _q1.setFromEuler(_e.set(heelOff + toeDown * 0.5 + heelStrike, 0, 0));
    _q2.multiply(_q1);
    shin.getWorldQuaternion(_q1);
    foot.quaternion.copy(_q1.invert().multiply(_q2));
    foot.updateMatrixWorld(true);
  }

  // ---- الذراعان ----
  const armSwing = lerp(0.32, 0.75, run) * moving;
  for (const [S, sx, off] of [['L', 1, 0.5], ['R', -1, 0]]) {
    const ua = B['upperArm' + S], fa = B['foreArm' + S], hd = B['hand' + S], cl = B['clav' + S];
    const sw = Math.cos((st.phase + off) * 2 * Math.PI) * armSwing * dirF;
    // إنزال الذراع من وضعية A إلى جانب الجسم، والأرجحة عكس الساق المقابلة
    const lower = 0.22 + run * 0.05;
    ua.rotation.set(-sw - run * 0.15, 0, -lower * sx - st.side * 0.3);
    fa.rotation.set(-(lerp(0.18, 1.45, run) * moving + 0.08 + Math.max(0, sw) * 0.5), 0, 0);
    hd.rotation.set(0, 0, 0);
    cl.rotation.set(0, 0, (run * 0.05 + breath * 2) * sx);
  }
  // التصويب: الذراع اليمنى ممدودة نحو الهدف واليسرى تسند المسدس
  if (st.aim > 0.01) {
    B.chest.updateMatrixWorld(true);
    const pitch = p.aimPitch || 0;
    const reach = (info.upperArm + info.foreArm) * 0.97;
    const dir = toWorld(model, 0, 0, 0).negate().add(toWorld(model, 0, -Math.sin(pitch), Math.cos(pitch))).normalize();
    // اليدان على مستوى الكتف أمام الجسم، والذراع اليمنى شبه ممدودة
    const center = toWorld(model, -0.1, J.upperArm[1] + 0.02, J.upperArm[2]);
    const off = 0.175;
    const tgtR = center.clone().addScaledVector(dir, Math.sqrt(Math.max(0.01, reach * reach - off * off)) * s);
    const tgtL = tgtR.clone().add(toWorld(model, 0.05, -0.045, -0.05).sub(toWorld(model, 0, 0, 0)));
    const a = st.aim;
    // نخلط بين وضع المشي ووضع التصويب
    const blendIK = (S, tgt, poleX) => {
      const ua = B['upperArm' + S], fa = B['foreArm' + S], hd = B['hand' + S];
      ua.updateMatrixWorld(true);
      const cur = hd.getWorldPosition(new THREE.Vector3());
      const t = cur.lerp(tgt, a);
      const pole = toWorld(model, poleX, -0.6, -0.4);
      solveIK(ua, fa, hd, t, pole, info.upperArm, info.foreArm);
      // اليد على امتداد الساعد
      hd.rotation.set(0, 0, 0);
    };
    blendIK('R', tgtR, -0.9);
    blendIK('L', tgtL, 0.9);
  }
}
