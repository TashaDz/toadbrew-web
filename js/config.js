// Тюнинг и данные TOADBREW — Elements (версия Наташи, ветка natasha/toadbrew-v2).
// Все числа — здесь; переопределение без правки кода: ?t={"hp":150}
// Ссылки §N — на docs/GDD-elements.md, Н-x — решения там же.
var FB = window.FB || {};
window.FB = FB;

FB.VERSION = 'E0.2.8';

FB.T = {
  // Арена: мир 400×720, портрет
  W: 400, H: 720, margin: 22,

  // Ход и очки действия (§2)
  apPerTurn: 2,                // очков у жабы на её ход; жабы ходят по одной: твоя, чужая, твоя, чужая (Н-17)
  firstTurnAp: 2,              // в самый первый ход матча; автоплей: при 1 начинающий выигрывает 36–39%, при 2 — 51% на 108 матчах (Н-4)
  roundCap: 20,                // страховка: после — победа по доле HP

  // Жабы (§1): одинаковые, отличаются только элементом
  hp: 200, jump: 230, mass: 2, r: 21,   // 200 HP — около 6 раундов на матч у ботов (Н-13)
  jumpDamage: 10,              // простой прыжок на врага

  // Прыжок
  minPull: 0.12,
  arcBase: 25, arcPerLen: 0.3, // высота параболы: arcBase + длина × arcPerLen
  contactAssist: 5,

  // Отброс
  kbBase: 120, kbMin: 85, kbMax: 280,  // отброс от прыжка: не меньше двух жаб (85) — по слову автора; было 64 / 19 / 240
  kbSpeedMin: 0.7,             // отброс × (kbSpeedMin + (1-kbSpeedMin) × доля дальности)
  wallHitDamage: 5,            // влетел в стену, колонну или борт возвышенности

  // Высота (§5): с возвышенности прыжок дальше и бьёт сильнее, сбили вниз — урон от падения
  platH: 20,                   // визуальная высота (мировые единицы)
  highRangeMul: 1.3,
  highDamageMul: 1.5,
  fallDamage: 10,

  // Элементы (§3). Длительность луж — в ходах жаб (ход одной жабы = 1, в раунде их 4), меток — в ходах помеченной жабы
  puddleR: 50,
  fireBonus: 10, firePuddleBurn: 5, fireMarkTick: 5, fireMarkTurns: 2, firePuddleTurns: 8,
  acidBonus: 0, acidMarkTick: 10, acidMarkTurns: 3, acidPuddleTurns: 12,
  waterKnockMul: 2.2, waterMarkTurns: 2, waterPuddleTurns: 12,
  sameMul: 1.5,                // тот же элемент поверх себя
  ownPuddleHeal: 20,           // раненая жаба прыгнула в лужу своего элемента: +HP, лужа впитывается (Н-24)

  // Реакции (§4)
  reactR: 70,
  explosionDamage: 30, explosionKnock: 85, explosionTerrain: 3,
  steamDamage: 10, steamKnock: 180,
  corrosionDamage: 15, corrodedMul: 1.5, corrodedTurns: 2,

  // Объекты (§5): прочность; CRACKED при hp <= crackAt
  pillarHp: 3, pillarCrackAt: 1, pillarHeight: 90,
  barrelHp: 1, barrelHeight: 22, barrelSpillR: 50,

  // Бот
  botAimNoiseDeg: 3, botAimNoisePow: 0.04,

  animSpeed: 1
};

// Цвета чисел над жабами: любой урон красный, лечение зелёное (Н-25)
FB.COL = { damage: '#ff4a3d', heal: '#5dff7a' };

// Элементы (§3)
FB.ELEMENTS = {
  fire:  { name: 'FIRE',  icon: '🔥', color: '#ff5a2e', glow: '255,100,40',  desc: 'Burns: extra damage now, fire on the ground.' },
  water: { name: 'WATER', icon: '💧', color: '#3fa8ff', glow: '90,170,255',  desc: 'Wave: knocks the target far away.' },
  acid:  { name: 'ACID',  icon: '🧪', color: '#7ddc3a', glow: '125,220,60',  desc: 'Eats away: damage every turn.' }
};
FB.ELEMENT_ORDER = ['fire', 'water', 'acid'];

// Реакции пар (§4); ключ — пара в алфавитном порядке
FB.REACTIONS = {
  'acid+fire':  { name: 'EXPLOSION', color: '255,150,40',  desc: 'Big area damage, breaks pillars.' },
  'fire+water': { name: 'STEAM',     color: '230,240,255', desc: 'Throws everyone around away, clears puddles.' },
  'acid+water': { name: 'CORROSION', color: '170,230,60',  desc: 'Area damage, targets take +50% damage.' }
};
FB.reactionKey = function (a, b) { return a < b ? a + '+' + b : b + '+' + a; };

// Три жабы = три элемента (§1). shape — какая из старых моделей рисуется.
FB.FROGS = {
  fire:  { name: 'Ember Toad', el: 'fire',  shape: 'ram' },
  water: { name: 'Tide Toad',  el: 'water', shape: 'spring' },
  acid:  { name: 'Acid Toad',  el: 'acid',  shape: 'bellows' }
};
FB.FROG_ORDER = ['fire', 'water', 'acid'];

// Арена (§5): нижняя половина, верх — точечное отражение (честный старт)
FB.ARENA_HALF = {
  starts: [{ x: 135, y: 640 }, { x: 265, y: 640 }],
  objects: [
    { kind: 'pillar', x: 95,  y: 455, r: 22 },
    { kind: 'pillar', x: 250, y: 525, r: 22 },
    { kind: 'barrel', x: 52,  y: 565, r: 14, el: 'acid' },
    { kind: 'barrel', x: 345, y: 575, r: 14, el: 'fire' },
    { kind: 'barrel', x: 365, y: 330, r: 14, el: 'water' }
  ],
  plats: [
    { x: 335, y: 445, r: 40 }
  ]
};
// Возвышенность в центре — одна на обе стороны
FB.ARENA_CENTER_PLATS = [{ x: 200, y: 360, r: 58 }];

// ?t={json} — переопределение тюнинга
(function () {
  try {
    var m = /[?&]t=([^&]+)/.exec(location.search);
    if (m) {
      var o = JSON.parse(decodeURIComponent(m[1]));
      for (var k in o) FB.T[k] = o[k];
      console.log('[FB] tuning override', o);
    }
  } catch (e) { console.warn('[FB] bad ?t=', e); }
})();
