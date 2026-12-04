// المهام التسع. كل مهمة = قائمة خطوات، كل خطوة لها start / update / end
// update تعيد: 'done' أو {fail:'سبب'} أو لا شيء
import * as THREE from '../vendor/three.module.js';
import { world, lotPos, nodePos, nodeIndex, BEACH_X, HALF } from './world.js';

const V = (x, z) => new THREE.Vector3(x, 0, z);

// ---------- خطوات جاهزة ----------
export function goTo(text, getPos, opts = {}) {
  return {
    text,
    start(m, G) { m.target = typeof getPos === 'function' ? getPos(m) : getPos; m.marker(m.target, opts.radius || 5); },
    update(m, G) {
      if (opts.needCar && !G.player.car) { m.hint = 'تحتاج سيارة'; }
      if (opts.car && G.player.car !== m.vars[opts.car]) {
        m.hint = 'ارجع إلى السيارة المطلوبة';
        if (m.vars[opts.car] && m.vars[opts.car].dead) return { fail: 'تحطّمت السيارة' };
        return;
      }
      if (opts.needCar && !G.player.car) return;
      if (opts.onFoot && G.player.car) { m.hint = 'انزل من السيارة'; return; }
      m.hint = '';
      if (opts.noWanted && G.wanted > 0) { m.hint = 'تخلّص من الشرطة أولاً'; return; }
      if (G.playerPos().distanceTo(m.target) < (opts.radius || 5)) return 'done';
    },
    end(m) { m.clearMarker(); },
  };
}

export function getInCar(text, carKey) {
  return {
    text,
    start(m, G) { m.blipEntity(m.vars[carKey]); },
    update(m, G) {
      const c = m.vars[carKey];
      if (!c || c.dead) return { fail: 'تحطّمت السيارة' };
      if (G.player.car === c) return 'done';
    },
    end(m) { m.blipEntity(null); },
  };
}

export function killAll(text, key) {
  return {
    text,
    start(m) {},
    update(m, G) {
      const list = m.vars[key];
      const alive = list.filter((e) => !e.dead).length;
      m.hint = `المتبقي: ${alive}`;
      if (alive === 0) return 'done';
    },
    end(m) { m.hint = ''; },
  };
}

export function waitThere(text, seconds, getPos, onStart) {
  return {
    text,
    start(m, G) { m.t = 0; m.target = typeof getPos === 'function' ? getPos(m) : getPos; m.marker(m.target, 5); onStart && onStart(m, G); },
    update(m, G, dt) {
      if (G.playerPos().distanceTo(m.target) < 6) m.t += dt;
      else m.hint = 'ارجع إلى العلامة!';
      if (G.playerPos().distanceTo(m.target) < 6) m.hint = `جارٍ... ${Math.max(0, seconds - m.t).toFixed(0)} ث`;
      if (m.t >= seconds) return 'done';
    },
    end(m) { m.clearMarker(); m.hint = ''; },
  };
}

export function loseWanted(text) {
  return {
    text,
    start() {},
    update(m, G) { if (G.wanted === 0) return 'done'; },
    end() {},
  };
}

export function action(fn) { return { text: '', start(m, G) { fn(m, G); }, update() { return 'done'; }, end() {} }; }

export function checkpoints(text, points, opts = {}) {
  return {
    text,
    start(m, G) {
      m.cp = 0; m.target = points[0]; m.marker(m.target, 7, 'cp');
      if (opts.time) m.setTimer(opts.time);
      if (opts.racers) opts.racers(m, G, points);
    },
    update(m, G) {
      if (opts.needCar && !G.player.car) { m.hint = 'اركب سيارة!'; return; }
      m.hint = `نقطة ${m.cp + 1} / ${points.length}` + (opts.racers ? `   —   ترتيبك: ${m.racePos ? m.racePos(m.cp) : 1}` : '');
      if (opts.racers && m.racerFinished) return { fail: 'سبقك أحد المتسابقين' };
      if (G.playerPos().distanceTo(m.target) < 9) {
        G.sfx('ding');
        m.cp++;
        if (m.cp >= points.length) return 'done';
        m.target = points[m.cp]; m.marker(m.target, 7, 'cp');
      }
    },
    end(m) { m.clearMarker(); m.setTimer(0); m.hint = ''; },
  };
}

// ---------- القصة ----------
// مواقع بدء المهام
const garageDoor = () => world.landmarks.garage.clone();

export const MISSIONS = [
  // 1
  {
    title: 'البداية',
    intro: 'وصلت إلى ساحل الريم بلا شيء. منصور صاحب الكراج يحتاج سائقاً يثق فيه. أوّل اختبار: أحضر له سيارة الزبون من الكورنيش.',
    start: () => lotPos('safehouse', -10, 22),
    reward: 300,
    steps: [
      action((m, G) => { m.vars.car = G.spawnCar('sedan', HALF + 20, -60, Math.PI, { mission: true, color: 0x1a5276 }); }),
      goTo('اذهب إلى الكورنيش حيث تقف السيارة', () => V(HALF + 20, -52), { radius: 5 }),
      getInCar('اركب السيارة الزرقاء', 'car'),
      goTo('أوصل السيارة إلى كراج منصور', garageDoor, { car: 'car', radius: 6 }),
    ],
  },
  // 2
  {
    title: 'توصيل سريع',
    intro: 'منصور عنده ثلاث طرود لازم توصل قبل ما يسكّر السوق. الوقت ضيق، لا تتأخر.',
    start: garageDoor,
    reward: 600,
    steps: [
      action((m, G) => { m.vars.van = G.spawnCar('van', world.landmarks.garage.x + 10, world.landmarks.garage.z + 2, 0, { mission: true, color: 0xffffff }); }),
      getInCar('اركب فان التوصيل', 'van'),
      action((m) => m.setTimer(170)),
      goTo('الطرد ١: أوصله إلى المول', () => lotPos('mall', 0, 27), { car: 'van', radius: 7 }),
      goTo('الطرد ٢: أوصله إلى محطة الوقود', () => lotPos('gas', 0, 4), { car: 'van', radius: 7 }),
      goTo('الطرد ٣: أوصله إلى الميناء', () => lotPos('port1', -30, 0), { car: 'van', radius: 7 }),
      action((m) => m.setTimer(0)),
    ],
  },
  // 3
  {
    title: 'سباق الكورنيش',
    intro: 'شباب الحي يتحدّونك في سباق على طرق المدينة. اختر سيارة سريعة واسبقهم إلى خط النهاية.',
    start: () => lotPos('park2', 0, -35),
    reward: 1000,
    steps: [
      action((m, G) => { m.vars.car = G.spawnCar('sports', lotPos('park2').x + 6, lotPos('park2').z - 35, Math.PI / 2, { mission: true, color: 0xe74c3c }); }),
      getInCar('اركب السيارة الرياضية الحمراء', 'car'),
      goTo('اذهب إلى خط البداية', () => nodePos(4, 4), { car: 'car', radius: 8 }),
      checkpoints('السباق! مرّ بكل النقاط قبل المنافسين', [
        nodePos(8, 4), nodePos(8, 0), nodePos(4, 0), nodePos(4, 2), nodePos(0, 2), nodePos(0, 7), nodePos(5, 7), nodePos(5, 4), nodePos(4, 4),
      ].map((p) => p), {
        needCar: true, time: 200,
        racers(m, G, points) { G.spawnRacers(m, points); },
      }),
    ],
  },
  // 4
  {
    title: 'دَين قديم',
    intro: 'عصابة الحي الغربي مديونة لمنصور. روح المستودع واسترجع الحقيبة. خذ حذرك، ما راح يسلّمونها بسهولة.',
    start: garageDoor,
    reward: 1500,
    unlock: 'smg',
    steps: [
      goTo('اذهب إلى المستودع ٧', () => world.landmarks.warehouse.clone(), { radius: 10 }),
      action((m, G) => {
        const w = world.landmarks.warehouse;
        m.vars.enemies = [[-8, -3], [6, -5], [12, 2], [-14, 4], [0, 6]].map(([dx, dz]) => G.spawnEnemy(w.x + dx, w.z + dz - 4));
        G.toast('العصابة فتحت النار!');
      }),
      killAll('اقضِ على أفراد العصابة', 'enemies'),
      action((m, G) => { const w = world.landmarks.warehouse; m.vars.bag = G.spawnPickup(w.x + 2, w.z + 3, 'bag'); }),
      { text: 'خذ الحقيبة', start(m) { m.target = m.vars.bag.pos; m.marker(m.target, 2); }, update(m) { if (m.vars.bag.taken) return 'done'; }, end(m) { m.clearMarker(); } },
      goTo('رجّع الحقيبة لمنصور', garageDoor, { radius: 6, noWanted: true }),
    ],
  },
  // 5
  {
    title: 'المطاردة',
    intro: 'واحد من العصابة سرق شحنة منصور وهارب بسيارة سوداء. لاحقه ودمّر سيارته قبل ما يختفي.',
    start: () => lotPos('safehouse', -10, 22),
    reward: 1800,
    steps: [
      action((m, G) => {
        const p = lotPos('safehouse', -10, 22);
        m.vars.car = G.spawnCar('suv', p.x + 8, p.z + 6, Math.PI / 2, { mission: true, color: 0x7b7d7d });
      }),
      getInCar('اركب السيارة', 'car'),
      action((m, G) => {
        const s = nodePos(2, 8);
        m.vars.target = G.spawnCar('gang', s.x, s.z + 3.6, Math.PI / 2, { mission: true });
        G.makeFleeing(m.vars.target);
        m.vars.target.health = 220; m.vars.target.maxHealth = 220;
        m.lostT = 0;
      }),
      {
        text: 'دمّر السيارة السوداء (صدم أو إطلاق نار)',
        start(m) { m.blipEntity(m.vars.target, 'enemy'); },
        update(m, G, dt) {
          const t = m.vars.target;
          m.hint = `حالة الهدف: ${Math.max(0, Math.round(t.health / 2.2))}%`;
          if (t.dead) return 'done';
          const d = G.playerPos().distanceTo(t.pos);
          if (d > 170) { m.lostT += dt; m.hint = `الهدف يبتعد! ${Math.ceil(8 - m.lostT)}`; } else m.lostT = 0;
          if (m.lostT > 8) return { fail: 'هرب الهدف' };
        },
        end(m) { m.blipEntity(null); m.hint = ''; },
      },
      loseWanted('تخلّص من الشرطة إن كانت تلاحقك'),
    ],
  },
  // 6
  {
    title: 'السيارة الذهبية',
    intro: 'زبون كبير يبغى السيارة الرياضية الذهبية الواقفة عند الميناء. أول ما تركبها بتنطلق صفّارات الإنذار. ضيّع الشرطة ووصّلها للكراج.',
    start: () => lotPos('port1', -32, 30),
    reward: 2500,
    steps: [
      action((m, G) => { const p = lotPos('port2'); m.vars.car = G.spawnCar('sports', p.x - 31, p.z - 2, 0, { mission: true, color: 0xd4ac0d }); }),
      getInCar('اسرق السيارة الذهبية', 'car'),
      action((m, G) => { G.setWanted(3); G.toast('الإنذار انطلق! ★★★'); }),
      { text: 'ضيّع الشرطة', start() {}, update(m, G) { if (G.player.car !== m.vars.car) m.hint = 'لا تترك السيارة!'; else m.hint = ''; if (m.vars.car.dead) return { fail: 'تحطّمت السيارة' }; if (G.wanted === 0) return 'done'; }, end() {} },
      goTo('أوصل السيارة إلى الكراج', garageDoor, { car: 'car', radius: 6, noWanted: true }),
    ],
  },
  // 7
  {
    title: 'الصمود',
    intro: 'العصابة عرفت مين وراء كل اللي صار، وجايين للكراج. ساعد منصور واصمد أمام هجماتهم.',
    start: garageDoor,
    reward: 3000,
    steps: [
      goTo('اتخذ موقعك أمام الكراج', garageDoor, { radius: 5, onFoot: true }),
      action((m, G) => {
        const g = world.landmarks.garage;
        m.vars.wave1 = [[30, 30], [-30, 34], [10, 40], [-12, 42]].map(([dx, dz]) => G.spawnEnemy(g.x + dx, g.z + dz));
        G.toast('الموجة الأولى!');
      }),
      killAll('اصمد: الموجة الأولى', 'wave1'),
      action((m, G) => {
        const g = world.landmarks.garage;
        m.vars.wave2 = [[40, 10], [-36, 14], [30, 40], [-30, 40], [0, 46], [44, 30]].map(([dx, dz]) => G.spawnEnemy(g.x + dx, g.z + dz));
        G.heal(40);
        G.toast('الموجة الثانية! (+٤٠ صحة)');
      }),
      killAll('اصمد: الموجة الثانية', 'wave2'),
    ],
  },
  // 8
  {
    title: 'قطع الغيار',
    intro: 'منصور يجهّز سيارة للضربة الكبيرة. يحتاج ٦ قطع مخبّأة في أنحاء المدينة. عندك وقت محدود.',
    start: garageDoor,
    reward: 3500,
    steps: [
      action((m, G) => {
        const spots = [lotPos('hospital', 0, 24), lotPos('bank', 22, -26), nodePos(0, 0), nodePos(8, 8), V(HALF + 45, 60), lotPos('police', -26, 26)];
        m.vars.parts = spots.map((p) => G.spawnPickup(p.x, p.z, 'part'));
        m.setTimer(300);
      }),
      {
        text: 'اجمع قطع الغيار (أي ترتيب)',
        start(m) { m.blipList(m.vars.parts); },
        update(m) {
          const left = m.vars.parts.filter((p) => !p.taken).length;
          m.hint = `القطع المتبقية: ${left}`;
          m.blipList(m.vars.parts.filter((p) => !p.taken));
          if (left === 0) return 'done';
        },
        end(m) { m.blipList([]); m.hint = ''; },
      },
      action((m) => m.setTimer(0)),
      goTo('أرجع القطع إلى الكراج', garageDoor, { radius: 6 }),
    ],
  },
  // 9
  {
    title: 'الضربة الكبيرة',
    intro: 'كل شيء جاهز. بنك الساحل، خزنة مفتوحة لعشرين ثانية، وقارب ينتظرك في المرسى. هذي آخر مهمة… وبعدها الحرية.',
    start: garageDoor,
    reward: 25000,
    steps: [
      action((m, G) => { const g = world.landmarks.garage; m.vars.car = G.spawnCar('sports', g.x + 10, g.z + 2, 0, { mission: true, color: 0x111111 }); }),
      getInCar('اركب سيارة الهروب', 'car'),
      goTo('اذهب إلى بنك الساحل', () => world.landmarks.bank.clone(), { radius: 7 }),
      waitThere('اسرق الخزنة: ابقَ عند العلامة', 20, () => world.landmarks.bank.clone().add(V(0, -2)), (m, G) => {
        G.setWanted(2);
        const b = world.landmarks.bank;
        m.vars.guards = [[-14, 8], [14, 8], [0, 14]].map(([dx, dz]) => G.spawnEnemy(b.x + dx, b.z + dz, { guard: true }));
      }),
      action((m, G) => { G.setWanted(4); G.addMoneyFx(); G.toast('معك الفلوس! اهرب إلى المرسى ★★★★'); }),
      goTo('اهرب إلى القارب في المرسى', () => world.landmarks.pier.clone(), { radius: 7 }),
    ],
    outro: 'ركبت القارب والمدينة تصغر خلفك… لكن ساحل الريم ما زال مفتوحاً لك. استمر في اللعب الحر!',
  },
];
