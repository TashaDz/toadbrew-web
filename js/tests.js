// Тесты правил TOADBREW — Elements и автоплей бот-против-бота.
// В браузере: tests.html. Без браузера: node tools/test.js [матчей на пару].
(function () {
  var Sim = FB.Sim, AI = FB.AI, T = FB.T;
  var hasDom = typeof document !== 'undefined';
  var out = hasDom ? document.getElementById('tests') : null, results = [];

  function test(name, fn) {
    try { fn(); results.push([name, true]); }
    catch (e) { results.push([name, false, e.message]); console.error(name, e); }
  }
  function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' expected ' + b + ', got ' + a); }
  function ok(v, msg) { if (!v) throw new Error(msg || 'assert'); }

  // Пустая арена (без объектов и возвышенностей), жабы расставлены вручную, ходит жаба 0 с полными очками.
  // Очередь: 0 (моя), 2 (чужая), 1 (моя), 3 (чужая).
  function sandbox(tA, tB) {
    var s = Sim.createMatch(tA || ['fire', 'acid'], tB || ['water', 'fire'], 7);
    Sim.start(s);
    s.objects = []; s.plats = []; s.turnNo = 1;
    put(s, 0, 120, 600); put(s, 1, 280, 600); put(s, 2, 120, 150); put(s, 3, 280, 150);
    turnOf(s, 0);
    return s;
  }
  function put(s, id, x, y) { var f = s.frogs[id]; f.x = x; f.y = y; }
  // Отдать ход жабе id (без эффектов начала хода); дальше очередь идёт как обычно
  function turnOf(s, id) {
    s.queue = [id].concat(Sim.buildQueue(s).filter(function (x) { return x !== id; })); s.qi = 0;
    s.active = id; s.turnSide = s.frogs[id].side;
    s.frogs.forEach(function (f) { f.ap = f.id === id ? T.apPerTurn : 0; });
  }
  var HOLD = { noEnd: true }; // в тестах ход сам не переходит: передаём его явным pass()
  function jumpTo(s, id, x, y) { var f = s.frogs[id]; return Sim.apply(s, { frog: id, type: 'jump', dx: x - f.x, dy: y - f.y }, HOLD); }
  function charge(s, id) { return Sim.apply(s, { frog: id, type: 'charge' }, HOLD); }
  function pass(s) { return Sim.apply(s, { type: 'end' }); }
  function until(s, id) { var n = 0; do { pass(s); } while (s.phase === 'play' && s.active !== id && ++n < 12); } // пропускать ходы, пока не начнёт ходить жаба id
  function has(r, t) { return r.events.some(function (e) { return e.t === t; }); }
  function reaction(r, name) { return r.events.some(function (e) { return e.t === 'reaction' && e.name === name; }); }

  test('match start: 4 frogs, my first frog moves first, queue is mine-theirs-mine-theirs', function () {
    var s = Sim.createMatch(['fire', 'water'], ['acid', 'fire'], 1);
    Sim.start(s);
    eq(s.frogs.length, 4); eq(s.turnSide, 0); eq(s.round, 1); eq(s.active, 0); eq(s.queue.join(','), '0,2,1,3');
    eq(s.frogs[0].ap, T.firstTurnAp); eq(s.frogs[1].ap, 0, 'only one frog has actions'); eq(s.frogs[2].ap, 0);
    eq(s.frogs[0].el, 'fire'); eq(s.frogs[1].el, 'water');
    eq(s.objects.length, 10, '4 pillars + 6 barrels'); eq(s.plats.length, 3, 'centre + 2 ledges');
  });

  test('arena is point-symmetric', function () {
    var s = Sim.createMatch(['fire', 'water'], ['acid', 'fire'], 1); Sim.start(s);
    for (var i = 0; i < s.objects.length; i += 2) ok(Math.abs(s.objects[i].x + s.objects[i + 1].x - T.W) < 1e-6 && s.objects[i].kind === s.objects[i + 1].kind && s.objects[i].el === s.objects[i + 1].el, 'obj ' + i);
    ok(Math.abs(s.plats[1].x + s.plats[2].x - T.W) < 1e-6 && Math.abs(s.plats[1].y + s.plats[2].y - T.H) < 1e-6, 'ledges');
  });

  test('action points: 2 for the frog whose turn it is; jump and charge cost 1; then the next frog moves', function () {
    var s = sandbox();
    ok(!jumpTo(s, 1, 280, 560).ok, 'not this frog\'s turn');
    jumpTo(s, 0, 120, 560); eq(s.frogs[0].ap, 1);
    charge(s, 0); eq(s.frogs[0].ap, 0); ok(!jumpTo(s, 0, 120, 520).ok, 'no AP left');
    // в игре (без «придержать») ход сам переходит следующей жабе в очереди
    var s2 = sandbox();
    Sim.apply(s2, { frog: 0, type: 'charge' }); eq(s2.active, 0, 'one action left');
    Sim.apply(s2, { frog: 0, type: 'jump', dx: 0, dy: -40 });
    eq(s2.active, 2, 'enemy frog is next'); eq(s2.turnSide, 1); eq(s2.frogs[2].ap, T.apPerTurn); eq(s2.frogs[3].ap, 0); eq(s2.frogs[0].ap, 0);
  });

  test('queue: mine, theirs, mine, theirs; end turn passes early; new round after all four; a broken frog drops out', function () {
    var s = sandbox(), order = [];
    for (var i = 0; i < 5; i++) { order.push(s.active); if (i === 3) eq(s.round, 1, 'still round 1'); pass(s); }
    eq(order.join(','), '0,2,1,3,0'); eq(s.round, 2); eq(s.frogs[0].ap, 0, 'unspent AP are lost');
    var s2 = sandbox(); s2.frogs[1].alive = false; s2.frogs[1].hp = 0; var o2 = [];
    for (var j = 0; j < 4; j++) { o2.push(s2.active); pass(s2); }
    eq(o2.join(','), '0,2,3,0');
  });

  test('plain jump on an enemy: small damage, knockback, no element', function () {
    var s = sandbox(); put(s, 2, 120, 450);
    var e = s.frogs[2], hp = e.hp, r = jumpTo(s, 0, 120, 450);
    eq(hp - e.hp, T.jumpDamage, 'jump damage');
    ok(Math.abs(s.frogs[0].y - 450) < 1e-6, 'attacker at landing point');
    ok(e.y < 450 - 20, 'knocked away'); eq(e.mark, null); eq(s.zones.length, 0); ok(!has(r, 'element'));
  });

  test('charge persists across turns, cannot be doubled, is spent by the next jump', function () {
    var s = sandbox();
    ok(charge(s, 0).ok); ok(s.frogs[0].charged); ok(!charge(s, 0).ok, 'no double charge'); eq(s.frogs[0].ap, 1);
    until(s, 0);
    ok(s.frogs[0].charged, 'kept for the next turn');
    jumpTo(s, 0, 120, 560); ok(!s.frogs[0].charged, 'spent'); eq(s.zones.length, 1, 'puddle where it landed'); eq(s.zones[0].type, 'fire');
  });

  test('FIRE: extra damage now, target burns on its turns, fire puddle belongs to the attacker', function () {
    var s = sandbox(); put(s, 2, 120, 450);
    var e = s.frogs[2], hp = e.hp;
    charge(s, 0); jumpTo(s, 0, 120, 450);
    eq(hp - e.hp, T.jumpDamage + T.fireBonus, 'one combined hit'); eq(e.mark, 'fire');
    eq(s.zones[0].type, 'fire'); eq(s.zones[0].side, 0);
    put(s, 2, 120, 100); hp = e.hp; // вне лужи
    pass(s); eq(hp - e.hp, T.fireMarkTick, 'burn tick'); eq(e.markTurns, T.fireMarkTurns - 1);
  });

  test('WATER: no extra damage, much bigger knockback, target is wet', function () {
    var s1 = sandbox(['water', 'acid']); put(s1, 2, 120, 400); jumpTo(s1, 0, 120, 400);
    var s2 = sandbox(['water', 'acid']); put(s2, 2, 120, 400); var hp = s2.frogs[2].hp; charge(s2, 0); jumpTo(s2, 0, 120, 400);
    eq(hp - s2.frogs[2].hp, T.jumpDamage, 'no bonus');
    ok(400 - s2.frogs[2].y > (400 - s1.frogs[2].y) * 1.5, 'wave knocks farther'); eq(s2.frogs[2].mark, 'water');
  });

  test('ACID: damage every turn of the marked frog, then wears off', function () {
    var s = sandbox(['acid', 'fire']); put(s, 2, 120, 450);
    var e = s.frogs[2];
    charge(s, 0); jumpTo(s, 0, 120, 450); eq(e.mark, 'acid');
    put(s, 2, 120, 60); var hp = e.hp;
    for (var i = 0; i < T.acidMarkTurns; i++) until(s, 2);
    eq(hp - e.hp, T.acidMarkTick * T.acidMarkTurns, 'all ticks'); eq(e.mark, null, 'worn off');
  });

  test('EXPLOSION: acid on a burning frog; mark is consumed, area damage', function () {
    var s = sandbox(['fire', 'acid']); put(s, 2, 200, 450); put(s, 0, 200, 600); put(s, 1, 260, 560);
    var e = s.frogs[2];
    charge(s, 0); jumpTo(s, 0, 200, 450); eq(e.mark, 'fire');
    turnOf(s, 1); var hp = e.hp; charge(s, 1);
    var r = jumpTo(s, 1, e.x, e.y);
    ok(reaction(r, 'EXPLOSION'), 'reaction'); eq(hp - e.hp, T.jumpDamage + T.explosionDamage); eq(e.mark, null, 'mark consumed');
  });

  test('STEAM: fire into a water puddle clears puddles and throws everyone away', function () {
    var s = sandbox(['fire', 'acid']);
    s.zones.push({ id: 99, type: 'water', x: 200, y: 400, r: 50, turns: 5, side: 1, plat: -1 });
    put(s, 2, 235, 380); put(s, 1, 165, 430);
    charge(s, 0);
    var r = jumpTo(s, 0, 200, 400);
    ok(reaction(r, 'STEAM')); eq(s.zones.length, 0, 'puddles cleared');
    ok(Sim.dist(s.frogs[2].x, s.frogs[2].y, 200, 400) > 100, 'enemy thrown'); ok(Sim.dist(s.frogs[1].x, s.frogs[1].y, 200, 400) > 100, 'ally thrown too');
    eq(s.frogs[1].hp, T.hp, 'no friendly damage');
  });

  test('CORROSION: water + acid; corroded target takes +50% from the next hits', function () {
    var s = sandbox(['acid', 'water']); put(s, 2, 200, 450); put(s, 0, 200, 600); put(s, 1, 260, 560);
    var e = s.frogs[2];
    charge(s, 0); jumpTo(s, 0, 200, 450);
    turnOf(s, 1); charge(s, 1); var zn = s.zones.length, r = jumpTo(s, 1, e.x, e.y);
    ok(reaction(r, 'CORROSION')); eq(e.corroded, T.corrodedTurns, 'corroded'); eq(e.mark, null, 'mark used up'); ok(s.zones.length <= zn, 'corrosion leaves no new puddle');
    turnOf(s, 0); var hp = e.hp; jumpTo(s, 0, e.x, e.y);
    eq(hp - e.hp, Math.round(T.jumpDamage * T.corrodedMul), 'x1.5');
    turnOf(s, 2); pass(s); eq(e.corroded, T.corrodedTurns - 1, 'wears off by its own turns');
  });

  test('same element on its own puddle is stronger', function () {
    var s = sandbox(); put(s, 2, 120, 450);
    s.zones.push({ id: 99, type: 'fire', x: 120, y: 450, r: 50, turns: 3, side: 0, plat: -1 });
    var hp = s.frogs[2].hp; charge(s, 0); jumpTo(s, 0, 120, 450);
    eq(hp - s.frogs[2].hp, T.jumpDamage + T.fireBonus * T.sameMul);
    ok(!s.zones.some(function (z) { return z.id === 99; }), 'old puddle absorbed'); ok(s.zones[0].r > T.puddleR, 'bigger puddle');
  });

  test('a puddle hurts only the enemies of whoever spilled it', function () {
    var s = sandbox();
    s.zones.push({ id: 99, type: 'fire', x: 120, y: 150, r: 60, turns: 5, side: 0, plat: -1 });
    s.zones.push({ id: 98, type: 'fire', x: 120, y: 600, r: 60, turns: 5, side: 0, plat: -1 });
    pass(s); eq(s.active, 2); eq(T.hp - s.frogs[2].hp, T.firePuddleBurn + T.fireMarkTick, 'enemy burns at the start of its turn'); eq(s.frogs[2].mark, 'fire');
    until(s, 0); ok(s.zones.some(function (z) { return z.id === 98; }), 'puddle still there'); eq(s.frogs[0].hp, T.hp, 'owner is safe in own fire'); eq(s.frogs[0].mark, null);
  });

  test('own element heals: a hurt frog that jumps into a puddle of its element gains HP and soaks the puddle up', function () {
    var s = sandbox(); // жаба 0 — огонь, жаба 1 — кислота
    s.zones.push({ id: 99, type: 'fire', x: 120, y: 520, r: 50, turns: 5, side: 1, plat: -1 }); // лужу разлил враг — всё равно лечит
    s.frogs[0].hp = 100;
    var r = jumpTo(s, 0, 120, 520);
    eq(s.frogs[0].hp, 100 + T.ownPuddleHeal, 'healed'); ok(has(r, 'heal'), 'heal event'); ok(!s.zones.length, 'puddle soaked up');
    // у здоровой жабы лужа остаётся; лечит не больше, чем не хватает
    var s2 = sandbox(); s2.zones.push({ id: 99, type: 'fire', x: 120, y: 520, r: 50, turns: 5, side: 0, plat: -1 });
    jumpTo(s2, 0, 120, 520); eq(s2.frogs[0].hp, T.hp); eq(s2.zones.length, 1, 'full HP: puddle stays');
    var s3 = sandbox(); s3.zones.push({ id: 99, type: 'fire', x: 120, y: 520, r: 50, turns: 5, side: 0, plat: -1 });
    s3.frogs[0].hp = T.hp - 5; jumpTo(s3, 0, 120, 520); eq(s3.frogs[0].hp, T.hp, 'never above max');
    // чужой элемент не лечит
    var s4 = sandbox(); s4.zones.push({ id: 99, type: 'acid', x: 120, y: 520, r: 50, turns: 5, side: 0, plat: -1 });
    s4.frogs[0].hp = 100; jumpTo(s4, 0, 120, 520); eq(s4.frogs[0].hp, 100, 'another element does not heal'); eq(s4.zones.length, 1);
  });

  test('own element heals a charged frog too, and its charge still makes the stronger puddle', function () {
    var s = sandbox(); put(s, 2, 120, 450);
    s.zones.push({ id: 99, type: 'fire', x: 120, y: 450, r: 50, turns: 3, side: 0, plat: -1 });
    s.frogs[0].hp = 100; var hp = s.frogs[2].hp; charge(s, 0); jumpTo(s, 0, 120, 450);
    eq(s.frogs[0].hp, 100 + T.ownPuddleHeal); eq(hp - s.frogs[2].hp, T.jumpDamage + T.fireBonus * T.sameMul, 'still the stronger hit');
    eq(s.zones.length, 1); ok(s.zones[0].id !== 99 && s.zones[0].r > T.puddleR, 'old puddle absorbed into a bigger one');
  });

  test('a puddle of its own element never hurts a frog, even an enemy one', function () {
    var s = sandbox(); // жаба 3 — огонь, сторона 1
    s.zones.push({ id: 99, type: 'fire', x: 280, y: 150, r: 60, turns: 9, side: 0, plat: -1 });
    until(s, 3); eq(s.frogs[3].hp, T.hp, 'fire frog does not burn in fire'); eq(s.frogs[3].mark, null);
  });

  test('barrel: a jump bursts it and spills its element; fire into an acid barrel explodes', function () {
    var s = sandbox();
    s.objects.push({ id: 0, kind: 'barrel', x: 120, y: 480, r: 14, hp: T.barrelHp, maxHp: T.barrelHp, state: 'intact', el: 'acid' });
    var r = jumpTo(s, 0, 120, 480);
    eq(s.objects[0].state, 'destroyed'); ok(r.events.some(function (e) { return e.t === 'zone' && e.zone.type === 'acid' && e.zone.side === 0; }), 'acid spill owned by the jumper');
    var s2 = sandbox(); put(s2, 2, 150, 470);
    s2.objects.push({ id: 0, kind: 'barrel', x: 120, y: 480, r: 14, hp: T.barrelHp, maxHp: T.barrelHp, state: 'intact', el: 'acid' });
    charge(s2, 0); var hp = s2.frogs[2].hp, r2 = jumpTo(s2, 0, 120, 480);
    ok(reaction(r2, 'EXPLOSION'), 'explosion'); eq(hp - s2.frogs[2].hp, T.explosionDamage, 'enemy nearby is hit');
  });

  test('a pillar blocks a low arc; an explosion destroys it', function () {
    var s = sandbox(); put(s, 2, 120, 380);
    s.objects.push({ id: 0, kind: 'pillar', x: 120, y: 480, r: 22, hp: T.pillarHp, maxHp: T.pillarHp, state: 'intact', el: null });
    var r = jumpTo(s, 0, 120, 420);
    ok(has(r, 'bonk'), 'blocked'); ok(s.frogs[0].y > 480, 'stopped before the pillar'); eq(s.objects[0].hp, T.pillarHp - 1);
    s.zones.push({ id: 99, type: 'acid', x: s.frogs[0].x, y: s.frogs[0].y, r: 50, turns: 5, side: 1, plat: -1 });
    var r2 = charge(s, 0); // зарядка в кислотной луже — взрыв на месте
    ok(reaction(r2, 'EXPLOSION')); eq(s.objects[0].state, 'destroyed');
  });

  test('charging inside a puddle of another element reacts on the spot and spends the charge', function () {
    var s = sandbox(); put(s, 2, 150, 600); // враг рядом с огненной жабой 0 (120,600), своя жаба 1 далеко
    s.zones.push({ id: 99, type: 'acid', x: 120, y: 600, r: 50, turns: 5, side: 1, plat: -1 });
    var me = s.frogs[0], e = s.frogs[2], hpMe = me.hp, hpE = e.hp;
    eq(Sim.chargeReaction(s, me), 'acid+fire', 'button knows');
    var r = charge(s, 0);
    ok(reaction(r, 'EXPLOSION'), 'explodes at once'); eq(hpE - e.hp, T.explosionDamage, 'enemy hit'); eq(me.hp, hpMe, 'the charger is not hurt');
    ok(!me.charged, 'charge is spent'); eq(me.ap, T.apPerTurn - 1, 'costs 1 action'); eq(s.zones.filter(function (z) { return z.id === 99; }).length, 0, 'puddle consumed');
    // своя стихия под ногами реакции не даёт — жаба просто заряжена
    var s2 = sandbox(); s2.zones.push({ id: 98, type: 'fire', x: 120, y: 600, r: 50, turns: 5, side: 0, plat: -1 });
    eq(Sim.chargeReaction(s2, s2.frogs[0]), null); var r2 = charge(s2, 0);
    ok(!has(r2, 'reaction')); ok(s2.frogs[0].charged, 'just charged');
    // и предпросмотр зарядки совпадает с результатом
    var s3 = sandbox(); put(s3, 2, 150, 600); s3.zones.push({ id: 97, type: 'acid', x: 120, y: 600, r: 50, turns: 5, side: 1, plat: -1 });
    var pv = Sim.preview(s3, { frog: 0, type: 'charge' }); charge(s3, 0);
    eq(pv.state.frogs[2].hp, s3.frogs[2].hp, 'preview == apply');
  });

  test('height: from high ground the jump is longer and hits harder; no bonus on the same level', function () {
    var s = sandbox(); s.plats = [{ id: 0, x: 120, y: 600, r: 50 }];
    eq(Sim.rangeFor(s, s.frogs[0]), T.jump * T.highRangeMul); eq(Sim.rangeFor(s, s.frogs[1]), T.jump);
    put(s, 2, 120, 600 - T.jump * 1.2);
    var hp = s.frogs[2].hp; jumpTo(s, 0, s.frogs[2].x, s.frogs[2].y);
    eq(hp - s.frogs[2].hp, Math.round(T.jumpDamage * T.highDamageMul), 'x1.5 from above');
    var s2 = sandbox(); s2.plats = [{ id: 0, x: 120, y: 560, r: 150 }]; put(s2, 2, 120, 560);
    hp = s2.frogs[2].hp; jumpTo(s2, 0, 120, 560); eq(hp - s2.frogs[2].hp, T.jumpDamage, 'same level');
  });

  test('knocked off high ground = fall damage; the side of a ledge stops a push like a wall', function () {
    var s = sandbox(['water', 'acid']); s.plats = [{ id: 0, x: 120, y: 400, r: 45 }]; put(s, 2, 120, 400);
    var e = s.frogs[2], hp = e.hp; charge(s, 0);
    var r = jumpTo(s, 0, 120, 400);
    ok(r.events.some(function (x) { return x.t === 'push' && x.fell; }), 'fell'); eq(hp - e.hp, T.jumpDamage + T.fallDamage); ok(!Sim.platAt(s, e.x, e.y), 'on the floor');
    var s2 = sandbox(); s2.plats = [{ id: 0, x: 120, y: 340, r: 45 }]; put(s2, 2, 120, 420);
    hp = s2.frogs[2].hp; var r2 = jumpTo(s2, 0, 120, 420);
    ok(r2.events.some(function (x) { return x.t === 'push' && x.wall; }), 'stopped by the ledge'); eq(hp - s2.frogs[2].hp, T.jumpDamage + T.wallHitDamage);
    ok(!Sim.platAt(s2, s2.frogs[2].x, s2.frogs[2].y), 'still on the floor');
  });

  test('frogs never end up inside each other, even pinned against a wall', function () {
    var s = sandbox();
    put(s, 2, T.W - T.margin - 1, 500); put(s, 0, 300, 500);
    jumpTo(s, 0, T.W - T.margin - 1, 500);
    var a = s.frogs[0], b = s.frogs[2], d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
    ok(d >= a.r + b.r, 'distance ' + d.toFixed(1));
    // и в углу, куда отступать можно только вбок
    s = sandbox();
    put(s, 2, T.W - T.margin, T.margin); put(s, 3, T.W - T.margin - 44, T.margin); put(s, 0, 300, 200);
    jumpTo(s, 0, T.W - T.margin, T.margin);
    for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) {
      var p = s.frogs[i], q = s.frogs[j]; if (!p.alive || !q.alive) continue;
      var dd = Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y));
      ok(dd >= p.r + q.r, 'pair ' + i + '-' + j + ' distance ' + dd.toFixed(1));
    }
  });

  test('the attacker stays where it landed: it is the enemies that get moved out of the way', function () {
    // враг прижат к стене: отбросу некуда, раньше отскакивала прыгнувшая — теперь в сторону уходит враг
    var s = sandbox(); put(s, 2, T.W - T.margin - 1, 500); put(s, 0, 250, 500);
    var r = jumpTo(s, 0, T.W - T.margin - 6, 500), j = r.events.filter(function (x) { return x.t === 'jump'; })[0];
    eq(s.frogs[0].x, j.to.x, 'attacker x'); eq(s.frogs[0].y, j.to.y, 'attacker y');
    ok(!r.events.some(function (x) { return x.t === 'push' && x.id === 0; }), 'attacker is never pushed');
    ok(r.events.some(function (x) { return x.t === 'push' && x.id === 2; }), 'the enemy is');
    // два врага рядом: бьёт одного, второго просто отодвигает, сама остаётся на месте
    s = sandbox(); put(s, 2, 200, 400); put(s, 3, 236, 400); put(s, 0, 218, 560);
    var hp3 = s.frogs[3].hp; r = jumpTo(s, 0, 216, 404); j = r.events.filter(function (x) { return x.t === 'jump'; })[0];
    eq(s.frogs[0].x, j.to.x, 'attacker x (two enemies)'); eq(s.frogs[0].y, j.to.y, 'attacker y (two enemies)');
    eq(s.frogs[2].hp, T.hp - T.jumpDamage, 'one hit'); eq(s.frogs[3].hp, hp3, 'the second enemy is only moved');
    for (var i = 0; i < 4; i++) for (var k = i + 1; k < 4; k++) {
      var p = s.frogs[i], q = s.frogs[k], dd = Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y));
      ok(dd >= p.r + q.r, 'pair ' + i + '-' + k + ' distance ' + dd.toFixed(1));
    }
  });

  test('a puddle on the floor does not reach a frog on high ground', function () {
    var s = sandbox(); s.plats = [{ id: 0, x: 120, y: 150, r: 45 }];
    s.zones.push({ id: 99, type: 'fire', x: 120, y: 150, r: 80, turns: 5, side: 0, plat: -1 });
    pass(s); eq(s.frogs[2].hp, T.hp, 'dry on the ledge');
  });

  test('preview == apply (what you see is what happens)', function () {
    var s = sandbox(); put(s, 2, 150, 450); charge(s, 0);
    var cmd = { frog: 0, type: 'jump', dx: 30, dy: -150 }, pv = Sim.preview(s, cmd);
    Sim.apply(s, cmd, HOLD);
    s.frogs.forEach(function (f, i) { eq(f.hp, pv.state.frogs[i].hp, 'hp ' + i); ok(Math.abs(f.x - pv.state.frogs[i].x) < 1e-6, 'x ' + i); });
  });

  test('KO of both enemy frogs ends the match', function () {
    var s = sandbox(); put(s, 2, 120, 450); put(s, 3, 280, 450); s.frogs[2].hp = 5; s.frogs[3].hp = 5;
    jumpTo(s, 0, 120, 450); eq(s.phase, 'play'); turnOf(s, 1); jumpTo(s, 1, 280, 450);
    eq(s.phase, 'over'); eq(s.winner, 0);
  });

  test('bot plays a whole legal turn', function () {
    var s = Sim.createMatch(['fire', 'water'], ['acid', 'fire'], 3); Sim.start(s);
    var rand = AI.makeRand(5), n = 0;
    while (s.phase === 'play' && s.active === 0 && n < 10) { var p = AI.plan(s, rand); ok(p && p.cmd, 'has plan'); ok(p.cmd.type === 'end' || p.cmd.frog === 0, 'only the frog whose turn it is'); ok(Sim.apply(s, p.cmd).ok, 'legal'); n++; }
    eq(s.active, 2, 'the enemy frog is next'); ok(n <= 2, 'no more than 2 actions');
  });

  var pass_ = results.filter(function (r) { return r[1]; }).length;
  if (out) out.innerHTML = '<p class="' + (pass_ === results.length ? 'ok' : 'fail') + '">Tests: ' + pass_ + '/' + results.length + '</p>' +
    results.map(function (r) { return '<div class="' + (r[1] ? 'ok' : 'fail') + '">' + (r[1] ? '✔ ' : '✘ ') + r[0] + (r[2] ? ' — ' + r[2] : '') + '</div>'; }).join('');
  window.TEST_RESULT = { pass: pass_, total: results.length, failed: results.filter(function (r) { return !r[1]; }) };

  // ---------- Автоплей ----------
  function playMatch(tA, tB, seed) {
    var rand = AI.makeRand(seed * 31 + 7);
    var s = Sim.createMatch(tA, tB, seed);
    Sim.start(s);
    var n = 0, st = { reactions: 0, EXPLOSION: 0, STEAM: 0, CORROSION: 0, charges: 0, jumps: 0, barrels: 0, pillars: 0, falls: 0, highHits: 0, heals: 0, healed: 0, overlaps: 0 };
    while (s.phase === 'play' && n < 600) {
      var plan = AI.plan(s, rand), r = Sim.apply(s, plan.cmd);
      if (!r.ok) break;
      r.events.forEach(function (e) {
        if (e.t === 'reaction') { st.reactions++; st[e.name]++; }
        if (e.t === 'charge') st.charges++;
        if (e.t === 'jump') st.jumps++;
        if (e.t === 'heal') { st.heals++; st.healed += e.amount; }
        if (e.t === 'objState' && e.state === 'destroyed') st[e.kind === 'barrel' ? 'barrels' : 'pillars']++;
        if (e.t === 'push' && e.fell) st.falls++;
        if (e.t === 'impact' && e.high) st.highHits++;
      });
      // сторож: после любого действия жабы не стоят друг в друге
      for (var i = 0; i < 4; i++) for (var j = i + 1; j < 4; j++) {
        var p = s.frogs[i], q = s.frogs[j];
        if (p.alive && q.alive && Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.y - q.y) * (p.y - q.y)) < p.r + q.r - 1) st.overlaps++;
      }
      n++;
    }
    return { winner: s.winner, rounds: s.round, why: s.why, stats: st };
  }
  window.playMatch = playMatch;

  function pairs() { var o = FB.FROG_ORDER, p = []; for (var i = 0; i < o.length; i++) for (var j = i + 1; j < o.length; j++) p.push([o[i], o[j]]); return p; }

  function jobsFor(n) {
    var P = pairs(), jobs = [], seed = 100;
    for (var i = 0; i < P.length; i++) for (var j = 0; j < P.length; j++) for (var k = 0; k < n; k++) jobs.push([P[i], P[j], seed++]);
    return jobs;
  }
  function newAcc() { var a = { frogW: {}, frogG: {}, rounds: [], ko: 0, first: 0, m: 0, st: {} }; FB.FROG_ORDER.forEach(function (k) { a.frogW[k] = 0; a.frogG[k] = 0; }); return a; }
  function addResult(a, jb, r) {
    jb[0].forEach(function (k) { a.frogG[k]++; if (r.winner === 0) a.frogW[k]++; });
    jb[1].forEach(function (k) { a.frogG[k]++; if (r.winner === 1) a.frogW[k]++; });
    a.rounds.push(r.rounds); a.m++; if (r.why === 'ko') a.ko++; if (r.winner === 0) a.first++;
    for (var kk in r.stats) a.st[kk] = (a.st[kk] || 0) + r.stats[kk];
  }
  function summary(a) {
    var rs = a.rounds.slice().sort(function (x, y) { return x - y; }), m = a.m, per = {};
    for (var k in a.st) per[k] = +(a.st[k] / m).toFixed(1);
    var win = {}; FB.FROG_ORDER.forEach(function (k) { win[k] = Math.round(100 * a.frogW[k] / Math.max(1, a.frogG[k])); });
    return { matches: m, roundsMedian: rs[m >> 1], roundsP90: rs[Math.floor(m * 0.9)], koPct: Math.round(100 * a.ko / m), firstMoverWinPct: Math.round(100 * a.first / m), perMatch: per, frogWinPct: win };
  }
  // синхронно — для node
  window.runMatrixSync = function (n) { var a = newAcc(); jobsFor(n).forEach(function (jb) { addResult(a, jb, playMatch(jb[0], jb[1], jb[2])); }); return summary(a); };

  function runMatrix(n, done) {
    var jobs = jobsFor(n), a = newAcc(), idx = 0, t0 = performance.now();
    function step() {
      var until = performance.now() + 40;
      while (idx < jobs.length && performance.now() < until) { var jb = jobs[idx++]; addResult(a, jb, playMatch(jb[0], jb[1], jb[2])); }
      document.getElementById('auto').textContent = 'running ' + idx + '/' + jobs.length;
      if (idx < jobs.length) return setTimeout(step, 0);
      var S = summary(a);
      var html = '<p>' + S.matches + ' matches in ' + Math.round(performance.now() - t0) + ' ms. Rounds: median ' + S.roundsMedian + ', p90 ' + S.roundsP90 +
        '. KO ' + S.koPct + '%. First mover wins ' + S.firstMoverWinPct + '%.</p><p>Per match: ' + Object.keys(S.perMatch).map(function (k) { return k + ' ' + S.perMatch[k]; }).join(', ') + '</p>';
      html += '<table><tr><th>Frog</th><th>Win %</th><th>Games</th></tr>' + FB.FROG_ORDER.map(function (k) {
        return '<tr><td>' + FB.FROGS[k].name + '</td><td>' + S.frogWinPct[k] + '</td><td>' + a.frogG[k] + '</td></tr>';
      }).join('') + '</table>';
      document.getElementById('auto').innerHTML = html;
      window.AUTO_RESULT = S;
      if (done) done();
    }
    step();
  }
  if (hasDom) document.getElementById('run').onclick = function () { runMatrix(+document.getElementById('n').value || 1); };
  window.runMatrix = runMatrix;
})();
