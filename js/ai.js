// Бот TOADBREW — Elements: ходит по одному действию. Для жабы, чья сейчас очередь, перебирает «первое действие × второе действие»
// (зарядка или прыжок) через ту же симуляцию на копии и берёт первое действие лучшей пары. Погрешность прицела — как у человека.
(function () {
  var T = FB.T, Sim = FB.Sim;
  var AI = {};
  FB.AI = AI;

  // Оценка позиции для стороны side (больше — лучше)
  AI.evaluate = function (s, side) {
    if (s.phase !== 'play') return s.winner === side ? 100000 : -100000;
    var v = 0;
    s.frogs.forEach(function (f) {
      var sign = f.side === side ? 1 : -1;
      if (!f.alive) { v -= sign * 60; return; }
      var val = f.hp + 30;
      if (f.mark === 'fire') val -= T.fireMarkTick * f.markTurns * 0.9;
      if (f.mark === 'acid') val -= T.acidMarkTick * f.markTurns * 0.9;
      if (f.mark === 'water') val -= 2;
      if (f.corroded) val -= 8;
      var z = Sim.enemyZoneAt(s, f);
      if (z) val -= z.type === 'fire' ? T.firePuddleBurn + T.fireMarkTick : (z.type === 'acid' ? T.acidMarkTick : 2);
      if (f.charged) val += 7;
      if (Sim.platAt(s, f.x, f.y)) val += 4;
      v += sign * val;
      if (f.side === side) { // тянет сближаться, иначе бот стоит на месте
        var near = 1e9;
        s.frogs.forEach(function (e) { if (e.alive && e.side !== f.side) near = Math.min(near, Sim.dist(e.x, e.y, f.x, f.y)); });
        if (near < 1e9) v -= Math.max(0, near - 120) * 0.03;
      }
    });
    return v;
  };

  function targetsFor(s, f, quick) {
    var range = Sim.rangeFor(s, f), out = [];
    function add(x, y) {
      var dx = x - f.x, dy = y - f.y, l = Math.sqrt(dx * dx + dy * dy);
      if (l < 4) return;
      if (l > range) { dx *= range / l; dy *= range / l; }
      out.push({ frog: f.id, type: 'jump', dx: dx, dy: dy });
    }
    s.frogs.forEach(function (e) {
      if (!e.alive || e.side === f.side) return;
      add(e.x, e.y);
      var d = Sim.norm(e.x - f.x, e.y - f.y); add(e.x - d.x * 12, e.y - d.y * 12); add(e.x + d.x * 14, e.y + d.y * 14);
    });
    s.zones.forEach(function (z) { add(z.x, z.y); });
    s.objects.forEach(function (o) { if (o.state !== 'destroyed' && o.kind === 'barrel') add(o.x, o.y); });
    s.plats.forEach(function (p) { add(p.x, p.y); });
    if (quick) return out;
    var n = 12, pows = [0.5, 1];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      for (var j = 0; j < pows.length; j++) out.push({ frog: f.id, type: 'jump', dx: Math.cos(a) * range * pows[j], dy: Math.sin(a) * range * pows[j] });
    }
    return out;
  }

  function actionsFor(s, f, quick) {
    var out = targetsFor(s, f, quick);
    if (Sim.canCharge(s, f)) out.push({ frog: f.id, type: 'charge' });
    return out;
  }

  // Следующее действие стороны, которая сейчас ходит
  AI.plan = function (s, rand) {
    var side = s.turnSide;
    var best = { score: AI.evaluate(s, side), cmd: { type: 'end' } }, considered = 0;
    s.frogs.forEach(function (f) {
      if (!Sim.canAct(s, f)) return;
      actionsFor(s, f, false).forEach(function (a1) {
        var c1 = Sim.clone(s), r1 = Sim.apply(c1, a1, { noEnd: true });
        if (!r1.ok) return;
        considered++;
        var v = AI.evaluate(c1, side), g = c1.frogs[f.id];
        if (c1.phase === 'play' && g.alive && g.ap > 0) {
          actionsFor(c1, g, true).forEach(function (a2) {
            var c2 = Sim.clone(c1), r2 = Sim.apply(c2, a2, { noEnd: true });
            if (!r2.ok) return;
            var v2 = AI.evaluate(c2, side);
            if (v2 > v) v = v2;
          });
        }
        if (a1.type === 'charge') v += 0.01; // при равенстве — сначала зарядка
        if (v > best.score + 1e-6) best = { score: v, cmd: a1 };
      });
    });
    var cmd = Object.assign({}, best.cmd);
    if (cmd.type === 'jump' && T.botAimNoiseDeg > 0 && rand) { // погрешность прицела
      var ang = ((rand() + rand() - 1) * T.botAimNoiseDeg) * Math.PI / 180;
      var k = 1 + (rand() + rand() - 1) * T.botAimNoisePow, cs = Math.cos(ang), sn = Math.sin(ang);
      var nx = (cmd.dx * cs - cmd.dy * sn) * k, ny = (cmd.dx * sn + cmd.dy * cs) * k;
      cmd.dx = nx; cmd.dy = ny;
    }
    return { cmd: cmd, score: best.score, considered: considered };
  };

  // Команда бота: случайная пара из трёх жаб
  AI.pickTeam = function (rand) {
    var o = FB.FROG_ORDER, pairs = [];
    for (var i = 0; i < o.length; i++) for (var j = i + 1; j < o.length; j++) pairs.push([o[i], o[j]]);
    var p = pairs[Math.floor(rand() * pairs.length)];
    return rand() < 0.5 ? [p[0], p[1]] : [p[1], p[0]];
  };

  AI.makeRand = function (seed) {
    var st = seed >>> 0;
    return function () {
      var t = (st = (st + 0x6D2B79F5) | 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
})();
