// Симуляция TOADBREW — Elements (версия Наташи). Без DOM и Canvas: состояние — простой объект, действие — команда.
// apply(state, cmd) меняет состояние и возвращает события для анимации. Случайности в правилах нет.
// Ссылки §N — на docs/GDD-elements.md.
//
// Команды:  { frog, type: 'jump', dx, dy }  — прыжок на вектор (мировые единицы), 1 очко
//           { frog, type: 'charge' }        — зарядиться своим элементом, 1 очко
//           { type: 'end' }                 — закончить ход команды
(function () {
  var T = FB.T;
  var Sim = {};
  FB.Sim = Sim;

  // ---------- утилиты ----------
  function dist(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function norm(x, y) { var l = Math.sqrt(x * x + y * y); return l > 1e-6 ? { x: x / l, y: y / l, l: l } : { x: 0, y: 0, l: 0 }; }
  function inside(p) { return p.x >= T.margin && p.x <= T.W - T.margin && p.y >= T.margin && p.y <= T.H - T.margin; }
  function clampXY(p) {
    p.x = Math.max(T.margin, Math.min(T.W - T.margin, p.x));
    p.y = Math.max(T.margin, Math.min(T.H - T.margin, p.y));
    return p;
  }
  function copy(o) { return Object.assign({}, o); }
  Sim.dist = dist;
  Sim.norm = norm;
  // Быстрая копия: возвышенности и команды не меняются — общие
  Sim.clone = function (s) {
    var c = Object.assign({}, s);
    c.frogs = s.frogs.map(copy); c.objects = s.objects.map(copy); c.zones = s.zones.map(copy);
    return c;
  };
  Sim.center = function () { return { x: T.W / 2, y: T.H / 2 }; };

  // ---------- создание ----------
  Sim.createMatch = function (teamA, teamB, seed) {
    return {
      seed: seed >>> 0, teams: [teamA.slice(), teamB.slice()],
      round: 0, turnNo: 0, turnSide: 0, phase: 'init',
      queue: [], qi: 0, active: -1, // очередь раунда: id жаб по порядку, кто сейчас ходит
      frogs: [], objects: [], plats: [], zones: [], zoneSeq: 0, winner: null, why: null
    };
  };

  function mirror(p) { return { x: T.W - p.x, y: T.H - p.y }; }

  function buildArena(s) {
    var A = FB.ARENA_HALF;
    s.objects = []; s.plats = [];
    A.objects.forEach(function (o) {
      [o, Object.assign({}, o, mirror(o))].forEach(function (q) {
        var hp = q.kind === 'pillar' ? T.pillarHp : T.barrelHp;
        s.objects.push({ id: s.objects.length, kind: q.kind, x: q.x, y: q.y, r: q.r, hp: hp, maxHp: hp, state: 'intact', el: q.el || null });
      });
    });
    (FB.ARENA_CENTER_PLATS || []).forEach(function (p) { s.plats.push({ id: s.plats.length, x: p.x, y: p.y, r: p.r }); });
    (A.plats || []).forEach(function (p) {
      [p, Object.assign({}, p, mirror(p))].forEach(function (q) { s.plats.push({ id: s.plats.length, x: q.x, y: q.y, r: q.r }); });
    });
  }

  function makeFrog(side, slot, kind) {
    return {
      id: side * 2 + slot, side: side, slot: slot, kind: kind, el: FB.FROGS[kind].el,
      x: 0, y: 0, r: T.r, hp: T.hp, maxHp: T.hp, mass: T.mass, alive: true,
      ap: 0, charged: false, mark: null, markTurns: 0, corroded: 0
    };
  }

  Sim.start = function (s) {
    buildArena(s);
    s.frogs = [];
    var st = FB.ARENA_HALF.starts;
    for (var side = 0; side < 2; side++) {
      for (var slot = 0; slot < 2; slot++) {
        var f = makeFrog(side, slot, s.teams[side][slot]);
        var p = side === 0 ? st[slot] : mirror(st[slot]);
        f.x = p.x; f.y = p.y;
        s.frogs.push(f);
      }
    }
    s.zones = []; s.round = 1; s.turnNo = 0; s.turnSide = 0; s.phase = 'play'; s.winner = null; s.why = null;
    s.queue = []; s.qi = 0; s.active = -1;
    var events = [{ t: 'matchStart' }];
    beginTurn(s, events);
    return events;
  };

  // ---------- запросы ----------
  // Ходит только одна жаба — та, чья очередь (§2)
  Sim.canAct = function (s, f) { return s.phase === 'play' && !!f && f.alive && f.id === s.active && f.ap > 0; };
  Sim.activeFrog = function (s) { return s.phase === 'play' && s.active >= 0 ? s.frogs[s.active] : null; };
  Sim.canCharge = function (s, f) { return Sim.canAct(s, f) && !f.charged; };
  // Какая реакция случится, если эта жаба зарядится прямо здесь (она в луже другого элемента), или null
  Sim.chargeReaction = function (s, f) {
    if (!f || !f.alive || f.charged) return null;
    var r = Sim.resolveElement(s, f, null);
    return r.kind === 'react' ? r.key : null;
  };
  Sim.sideHasAp = function (s, side) { return s.frogs.some(function (f) { return f.side === side && f.alive && f.ap > 0; }); };

  // Возвышенность под точкой (§5) или null
  Sim.platAt = function (s, x, y) {
    for (var i = 0; i < s.plats.length; i++) { var p = s.plats[i]; if (dist(x, y, p.x, p.y) <= p.r) return p; }
    return null;
  };
  Sim.rangeFor = function (s, f) { return T.jump * (Sim.platAt(s, f.x, f.y) ? T.highRangeMul : 1); };
  Sim.arcHeight = function (len) { return T.arcBase + len * T.arcPerLen; };

  function objHeight(o) { return o.state === 'destroyed' ? 0 : (o.kind === 'pillar' ? T.pillarHeight : T.barrelHeight); }
  function blocking(o) { return o.state !== 'destroyed'; }

  // Лужи в точке — только своего уровня (пол или конкретная возвышенность); свежие в конце
  function zonesAt(s, x, y) {
    var p = Sim.platAt(s, x, y), pid = p ? p.id : -1;
    return s.zones.filter(function (z) { return z.plat === pid && dist(x, y, z.x, z.y) <= z.r; });
  }
  Sim.zoneAt = function (s, x, y) { var l = zonesAt(s, x, y); return l.length ? l[l.length - 1] : null; };
  // Чужая лужа под жабой, которая ей вредит: лужа вредит только врагам того, кто её разлил (Н-6),
  // и никогда — жабе того же элемента (Н-24)
  Sim.enemyZoneAt = function (s, f) {
    var l = zonesAt(s, f.x, f.y).filter(function (z) { return z.side !== f.side && z.type !== f.el; });
    return l.length ? l[l.length - 1] : null;
  };
  // Лужа элемента самой жабы под ней — чья угодно (Н-24)
  Sim.ownZoneAt = function (s, f) {
    var l = zonesAt(s, f.x, f.y).filter(function (z) { return z.type === f.el; });
    return l.length ? l[l.length - 1] : null;
  };
  function enemiesOf(s, f) { return s.frogs.filter(function (e) { return e.alive && e.side !== f.side; }); }
  function markTurnsFor(el) { return T[el + 'MarkTurns']; }
  function puddleTurnsFor(el) { return T[el + 'PuddleTurns']; }

  // Что сделает элемент при приземлении заряженной жабы (§3–§4): реакция, усиление или обычный эффект.
  // Сначала метка на прямой цели, потом лужа под ногами.
  Sim.resolveElement = function (s, f, enemy) {
    var E = f.el;
    if (enemy && enemy.alive && enemy.mark && enemy.mark !== E) return { kind: 'react', key: FB.reactionKey(E, enemy.mark), mark: enemy.id };
    var zs = zonesAt(s, f.x, f.y), other = null, same = null;
    for (var i = zs.length - 1; i >= 0; i--) {
      if (zs[i].type !== E && !other) other = zs[i];
      if (zs[i].type === E && !same) same = zs[i];
    }
    if (other) return { kind: 'react', key: FB.reactionKey(E, other.type), zone: other.id };
    if (same) return { kind: 'over', el: E, zone: same.id };
    if (enemy && enemy.alive && enemy.mark === E) return { kind: 'over', el: E };
    return { kind: 'base', el: E };
  };

  // ---------- урон, метки, физика ----------
  function damage(s, f, amount, events, src) {
    if (!f.alive || amount <= 0) return 0;
    amount = Math.round(amount * (f.corroded ? T.corrodedMul : 1));
    f.hp -= amount;
    events.push({ t: 'hit', id: f.id, dmg: amount, src: src || 'hit' });
    if (f.hp <= 0) {
      f.hp = 0; f.alive = false; f.ap = 0; f.charged = false; f.mark = null; f.markTurns = 0; f.corroded = 0;
      events.push({ t: 'death', id: f.id, x: f.x, y: f.y });
    }
    return amount;
  }

  function heal(s, f, amount, events, src) {
    if (!f.alive) return 0;
    var a = Math.min(amount, f.maxHp - f.hp);
    if (a <= 0) return 0;
    f.hp += a;
    events.push({ t: 'heal', id: f.id, amount: a, src: src || 'heal' });
    return a;
  }

  function setMark(f, el, turns, events) {
    if (!f.alive) return;
    f.mark = el; f.markTurns = turns;
    events.push({ t: 'mark', id: f.id, el: el, turns: turns });
  }
  function clearMark(f, events) {
    if (!f.mark) return;
    f.mark = null; f.markTurns = 0;
    events.push({ t: 'markGone', id: f.id });
  }

  // Бочка лопается — разливает свой элемент; лужа принадлежит тому, кто разбил (Н-6)
  function objectDamage(s, o, lvl, events, side) {
    if (o.state === 'destroyed' || lvl <= 0) return;
    o.hp = Math.max(0, o.hp - lvl);
    var crackAt = o.kind === 'pillar' ? T.pillarCrackAt : 0;
    var prev = o.state;
    o.state = o.hp <= 0 ? 'destroyed' : (o.hp <= crackAt ? 'cracked' : 'intact');
    if (o.state !== prev) events.push({ t: 'objState', id: o.id, state: o.state, kind: o.kind, x: o.x, y: o.y, hp: o.hp });
    if (o.state === 'destroyed' && o.kind === 'barrel' && o.el) addZone(s, o.el, o.x, o.y, T.barrelSpillR, puddleTurnsFor(o.el), side, -1, events);
  }

  function terrainAt(s, x, y, rad, lvl, events, side) {
    s.objects.forEach(function (o) {
      if (o.state === 'destroyed' || dist(x, y, o.x, o.y) > rad + o.r) return;
      objectDamage(s, o, lvl, events, side);
    });
  }

  function addZone(s, type, x, y, r, turns, side, plat, events) {
    var z = { id: ++s.zoneSeq, type: type, x: x, y: y, r: r, turns: turns, side: side, plat: plat };
    s.zones.push(z);
    events.push({ t: 'zone', zone: copy(z) });
    return z;
  }
  function removeZone(s, id, events) {
    s.zones = s.zones.filter(function (z) { return z.id !== id; });
    events.push({ t: 'zoneGone', id: id });
  }

  Sim.knockAmount = function (a, e, speed, mul) {
    var k = T.kbBase * (T.kbSpeedMin + (1 - T.kbSpeedMin) * Math.min(1, speed)) * a.mass / e.mass * (mul || 1);
    return Math.max(T.kbMin, Math.min(T.kbMax, k));
  };

  // Отброс. Стены, колонны и борт возвышенности останавливают (урон), с возвышенности можно упасть (урон) — §5
  function push(s, e, dir, amount, events, src) {
    if (!e.alive || amount <= 0) return;
    var from = { x: e.x, y: e.y }, steps = Math.ceil(amount / 4), hitWall = false, fell = false;
    var cur = Sim.platAt(s, e.x, e.y), px = e.x, py = e.y;
    for (var i = 1; i <= steps; i++) {
      var nx = e.x + dir.x * amount * i / steps, ny = e.y + dir.y * amount * i / steps;
      if (!inside({ x: nx, y: ny })) { hitWall = true; break; }
      var block = false;
      for (var k = 0; k < s.objects.length; k++) { var o = s.objects[k]; if (o.kind === 'pillar' && blocking(o) && dist(nx, ny, o.x, o.y) < o.r + e.r) { block = true; break; } }
      if (block) { hitWall = true; break; }
      var p = Sim.platAt(s, nx, ny);
      if (!cur && p) { hitWall = true; break; }
      if (cur && !p) { fell = true; cur = null; } else if (p) cur = p;
      px = nx; py = ny;
    }
    e.x = px; e.y = py;
    events.push({ t: 'push', id: e.id, from: from, to: { x: e.x, y: e.y }, wall: hitWall, fell: fell, src: src || 'kb' });
    if (fell) damage(s, e, T.fallDamage, events, 'fall');
    if (hitWall && e.alive) damage(s, e, T.wallHitDamage, events, 'wall');
  }

  // Свободно ли место для жабы: в арене, не в объекте, не в другой жабе, на борт снизу не залезть
  function touchesFrog(s, e, x, y) {
    return s.frogs.some(function (q) { return q !== e && q.alive && dist(x, y, q.x, q.y) < e.r + q.r + 1; });
  }
  function freeSpot(s, e, x, y, onPlat) {
    if (!inside({ x: x, y: y })) return false;
    for (var k = 0; k < s.objects.length; k++) { var o = s.objects[k]; if (blocking(o) && dist(x, y, o.x, o.y) < o.r + e.r) return false; }
    if (!onPlat && Sim.platAt(s, x, y)) return false;
    return !touchesFrog(s, e, x, y);
  }
  // После всех отбросов никто не стоит друг в друге. Прыгнувшая жаба остаётся там, куда приземлилась:
  // разносит тех, кто ей мешает, — от неё, на ближайшее свободное место (без урона). Сначала враги, которых
  // она касается, потом остальные задетые, потом те, кого уже отбросило; сама она двигается только если иначе никак.
  function settle(s, f, dir, events) {
    var moved = {}; events.forEach(function (ev) { if (ev.t === 'push') moved[ev.id] = 1; });
    var touchF = function (x) { return x !== f && x.alive && dist(x.x, x.y, f.x, f.y) < x.r + f.r; };
    var rank = function (x) { return x === f ? 9 : (touchF(x) ? (x.side !== f.side ? 0 : 1) : (moved[x.id] ? 2 : 3)); };
    var order = s.frogs.slice().sort(function (a, b) { return rank(a) - rank(b) || a.id - b.id; });
    order.forEach(function (e) {
      if (!e.alive || !touchesFrog(s, e, e.x, e.y)) return;
      var onPlat = !!Sim.platAt(s, e.x, e.y);
      var aw = e === f ? { x: -dir.x, y: -dir.y, l: 1 } : norm(e.x - f.x, e.y - f.y); if (aw.l < 1e-6) aw = dir;
      var a0 = Math.atan2(aw.y, aw.x);
      for (var rad = 4; rad <= 200; rad += 4) for (var k = 0; k < 16; k++) {
        var a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8, x = e.x + Math.cos(a) * rad, y = e.y + Math.sin(a) * rad;
        if (!freeSpot(s, e, x, y, onPlat)) continue;
        events.push({ t: 'push', id: e.id, from: { x: e.x, y: e.y }, to: { x: x, y: y }, wall: false, fell: false, src: 'settle' });
        e.x = x; e.y = y;
        return;
      }
    });
  }

  // Траектория: первая преграда на пути, если дуга ниже её
  Sim.flight = function (s, f, tx, ty) {
    var len = dist(f.x, f.y, tx, ty), H = Sim.arcHeight(len), d = norm(tx - f.x, ty - f.y), n = 40;
    for (var i = 2; i <= n; i++) {
      var u = i / n, x = f.x + (tx - f.x) * u, y = f.y + (ty - f.y) * u, h = Math.sin(Math.PI * u) * H;
      for (var k = 0; k < s.objects.length; k++) {
        var o = s.objects[k];
        if (!blocking(o)) continue;
        if (dist(x, y, o.x, o.y) < o.r + f.r * 0.55 && h < objHeight(o)) {
          var back = norm(x - o.x - d.x * 3, y - o.y - d.y * 3);
          if (back.l < 1e-6) back = { x: -d.x, y: -d.y };
          return { bonk: o, u: u, x: o.x + back.x * (o.r + f.r + 1), y: o.y + back.y * (o.r + f.r + 1) };
        }
      }
    }
    return null;
  };

  // ---------- действие ----------
  Sim.apply = function (s, cmd, opts) {
    opts = opts || {};
    var events = [];
    if (s.phase !== 'play') return { ok: false, events: events, why: 'match over' };
    if (cmd.type === 'end') { endTurn(s, events); return { ok: true, events: events }; }
    var f = s.frogs[cmd.frog];
    if (!Sim.canAct(s, f)) return { ok: false, events: events, why: 'cannot act' };
    if (cmd.type === 'charge') {
      if (f.charged) return { ok: false, events: events, why: 'already charged' };
      f.charged = true; f.ap--;
      events.push({ t: 'charge', id: f.id, el: f.el, ap: f.ap });
      // Зарядилась, сидя в луже другого элемента: реакция сразу, на месте; заряд уходит в неё (§4, Н-15)
      var res = Sim.resolveElement(s, f, null);
      if (res.kind === 'react') {
        var face = { x: 0, y: f.side === 0 ? -1 : 1 };
        events.push({ t: 'element', id: f.id, res: res, x: f.x, y: f.y });
        react(s, f, res, null, face, events);
        f.charged = false; events.push({ t: 'uncharge', id: f.id });
        settle(s, f, face, events);
      }
    } else {
      f.ap--;
      jump(s, f, cmd.dx || 0, cmd.dy || 0, events);
    }
    checkEnd(s, events);
    if (!opts.noEnd && s.phase === 'play' && f.ap <= 0) endTurn(s, events); // очки кончились — ходит следующая жаба в очереди
    return { ok: true, events: events };
  };

  // Реакция двух элементов вокруг жабы f (§4). enemy — прямая цель прыжка или null (зарядка на месте).
  // Саму жабу f реакция не задевает. Возвращает true, если прямую цель уже отбросило (пар).
  function react(s, f, res, enemy, dir, events) {
    var near = function (rad) { return enemiesOf(s, f).filter(function (e) { return dist(e.x, e.y, f.x, f.y) <= rad + e.r * 0.5; }); };
    var withDirect = function (list) { if (enemy && enemy.alive && list.indexOf(enemy) < 0) list.push(enemy); return list; };
    var key = res.key, rx = FB.REACTIONS[key], R = T.reactR, pushedDirect = false;
    if (res.zone) removeZone(s, res.zone, events);
    if (res.mark !== undefined && enemy) clearMark(enemy, events);
    events.push({ t: 'reaction', id: f.id, key: key, name: rx.name, x: f.x, y: f.y, r: R });
    if (key === 'acid+fire') { // EXPLOSION
      var bl = withDirect(near(R));
      bl.forEach(function (e) { damage(s, e, T.explosionDamage, events, 'explosion'); });
      bl.forEach(function (e) { if (e === enemy || !e.alive) return; var d = norm(e.x - f.x, e.y - f.y); if (d.l < 1e-6) d = dir; push(s, e, d, T.explosionKnock, events); });
      terrainAt(s, f.x, f.y, R, T.explosionTerrain, events, f.side);
    } else if (key === 'fire+water') { // STEAM
      s.zones.filter(function (z) { return dist(z.x, z.y, f.x, f.y) <= R + z.r; }).forEach(function (z) { removeZone(s, z.id, events); });
      s.frogs.forEach(function (e) {
        if (!e.alive || e.id === f.id || dist(e.x, e.y, f.x, f.y) > R + e.r) return;
        if (e.side !== f.side) damage(s, e, T.steamDamage, events, 'steam');
        var d = norm(e.x - f.x, e.y - f.y); if (d.l < 1e-6) d = dir;
        push(s, e, d, T.steamKnock, events);
      });
      pushedDirect = true; // отброс прямой цели уже сделала волна
    } else if (key === 'acid+water') { // CORROSION: лужу не оставляет — иначе в ней можно заряжаться снова и снова (Н-15)
      withDirect(near(R)).forEach(function (e) {
        damage(s, e, T.corrosionDamage, events, 'corrosion');
        if (e.alive) { e.corroded = T.corrodedTurns; events.push({ t: 'status', id: e.id, s: 'corroded' }); }
      });
    }
    return pushedDirect;
  }

  function jump(s, f, vx, vy, events) {
    var fromPlat = Sim.platAt(s, f.x, f.y);
    var range = Sim.rangeFor(s, f);
    var v = norm(vx, vy), len = Math.min(v.l, range);
    var dir = v.l > 0 ? v : { x: 0, y: f.side === 0 ? -1 : 1 };
    var from = { x: f.x, y: f.y };
    var L = clampXY({ x: f.x + dir.x * len, y: f.y + dir.y * len });
    var speed = len / Math.max(1, T.jump);

    // Полёт: колонна или бочка на пути
    var fl = Sim.flight(s, f, L.x, L.y), bonk = null;
    if (fl) { bonk = fl.bonk; L = clampXY({ x: fl.x, y: fl.y }); }

    // Приземление: враг, союзник или пол
    var enemy = null, ally = null, best = 1e9;
    s.frogs.forEach(function (e) {
      if (!e.alive || e.id === f.id) return;
      var d = dist(L.x, L.y, e.x, e.y);
      if (d <= f.r + e.r + T.contactAssist && d < best) { best = d; if (e.side === f.side) { ally = e; enemy = null; } else { enemy = e; ally = null; } }
    });
    // на целый объект приземлиться нельзя — встаём рядом и бьём по нему
    s.objects.forEach(function (o) {
      if (!blocking(o) || dist(L.x, L.y, o.x, o.y) >= o.r + f.r) return;
      var bk = norm(L.x - o.x, L.y - o.y); if (bk.l < 1e-6) bk = { x: -dir.x, y: -dir.y };
      L = clampXY({ x: o.x + bk.x * (o.r + f.r + 1), y: o.y + bk.y * (o.r + f.r + 1) });
      if (!bonk) bonk = o;
    });
    if (ally) { // на свою жабу — просто встаём рядом
      var bk2 = norm(L.x - ally.x, L.y - ally.y); if (bk2.l < 1e-6) bk2 = { x: -dir.x, y: -dir.y };
      L = clampXY({ x: ally.x + bk2.x * (f.r + ally.r + 2), y: ally.y + bk2.y * (f.r + ally.r + 2) });
    }

    f.x = L.x; f.y = L.y;
    var toPlat = Sim.platAt(s, f.x, f.y), pid = toPlat ? toPlat.id : -1;
    var charged = f.charged; f.charged = false;
    events.push({ t: 'jump', id: f.id, from: from, to: { x: f.x, y: f.y }, len: dist(from.x, from.y, f.x, f.y), bonk: bonk ? bonk.id : -1,
      charged: charged, el: f.el, ap: f.ap, fromLvl: fromPlat ? 1 : 0, toLvl: toPlat ? 1 : 0 });
    if (bonk) { events.push({ t: 'bonk', id: f.id, obj: bonk.id }); objectDamage(s, bonk, 1, events, f.side); }

    // Сверху бьёшь сильнее (§5): прыжок с возвышенности вниз
    var hiMul = fromPlat && !toPlat ? T.highDamageMul : 1;
    var E = f.el, res = charged ? Sim.resolveElement(s, f, enemy) : null;
    // Свой элемент лечит (§3, Н-24): раненая жаба прыгнула в лужу своего элемента — +HP, лужа впитывается.
    // Заряженная при этом делает своё усиленное дело как раньше: старую лужу впитывает её новая.
    var own = Sim.ownZoneAt(s, f);
    if (own && heal(s, f, T.ownPuddleHeal, events, 'puddle') > 0 && !(res && res.zone === own.id)) removeZone(s, own.id, events);
    var mul = res && res.kind === 'over' ? T.sameMul : 1, bonus = 0, kbMul = 1;
    if (res && res.kind !== 'react') {
      if (E === 'fire') bonus = T.fireBonus * mul;
      if (E === 'acid') bonus = T.acidBonus * mul;
      if (E === 'water') kbMul = T.waterKnockMul * (mul > 1 ? 1.3 : 1);
    }

    // Прямое попадание: один удар — урон прыжка плюс урон элемента
    var dirToEnemy = null;
    if (enemy) {
      dirToEnemy = norm(enemy.x - f.x, enemy.y - f.y); if (dirToEnemy.l < 1e-6) dirToEnemy = dir;
      events.push({ t: 'impact', id: enemy.id, by: f.id, x: enemy.x, y: enemy.y, high: hiMul > 1 });
      damage(s, enemy, (T.jumpDamage + bonus) * hiMul, events, res && res.kind !== 'react' ? E : 'impact');
    }

    if (res) {
      events.push({ t: 'element', id: f.id, res: res, x: f.x, y: f.y });
      var near = function (rad) { return enemiesOf(s, f).filter(function (e) { return dist(e.x, e.y, f.x, f.y) <= rad + e.r * 0.5; }); };
      var withDirect = function (list) { if (enemy && enemy.alive && list.indexOf(enemy) < 0) list.push(enemy); return list; };
      if (res.kind !== 'react') { // элемент сам по себе (§3): метка на врагах рядом, лужа под ногами
        var pr = T.puddleR * (mul > 1 ? 1.3 : 1);
        if (res.zone) removeZone(s, res.zone, events); // та же лужа «впитывается» в усиленную
        withDirect(near(pr)).forEach(function (e) { setMark(e, E, markTurnsFor(E) + (mul > 1 ? 1 : 0), events); });
        addZone(s, E, f.x, f.y, pr, puddleTurnsFor(E), f.side, pid, events);
      } else if (react(s, f, res, enemy, dir, events)) enemy = null; // реакция (§4); волна пара уже отбросила прямую цель
    }

    // Отброс прямой цели; не меньше, чем нужно, чтобы жабы не стояли друг в друге
    if (enemy && enemy.alive) {
      var need = f.r + enemy.r + 2 - dist(f.x, f.y, enemy.x, enemy.y);
      push(s, enemy, dirToEnemy, Math.max(Sim.knockAmount(f, enemy, speed, kbMul), need), events);
    }
    settle(s, f, dir, events);
  }

  // ---------- ходы ----------
  // Очередь раунда (§2, Н-17): жабы ходят по одной, стороны чередуются — твоя, чужая, твоя, чужая.
  // Раунд — когда походили все живые. Порядок своих жаб — порядок выбора на экране команды.
  function buildQueue(s) {
    var a = s.frogs.filter(function (f) { return f.alive && f.side === 0; }), b = s.frogs.filter(function (f) { return f.alive && f.side === 1; }), q = [];
    for (var i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) q.push(a[i].id); if (b[i]) q.push(b[i].id); }
    return q;
  }
  Sim.buildQueue = buildQueue;

  // Начало хода жабы: очки действия, чужая лужа под ногами, метка (§2–§3)
  function beginTurn(s, events) {
    for (var guard = 0; guard < 12 && s.phase === 'play'; guard++) {
      while (s.qi < s.queue.length && !s.frogs[s.queue[s.qi]].alive) s.qi++;
      if (s.qi >= s.queue.length) { // очередь кончилась — новый раунд
        if (s.turnNo > 0) { s.round++; if (s.round > T.roundCap) { decideByHp(s, events); return; } }
        s.queue = buildQueue(s); s.qi = 0;
        if (!s.queue.length) return;
      }
      var f = s.frogs[s.queue[s.qi]], ap = s.turnNo === 0 ? T.firstTurnAp : T.apPerTurn;
      s.active = f.id; s.turnSide = f.side;
      s.frogs.forEach(function (x) { x.ap = 0; });
      f.ap = ap;
      events.push({ t: 'turn', id: f.id, side: f.side, round: s.round, ap: ap });
      var z = Sim.enemyZoneAt(s, f);
      if (z) {
        if (z.type === 'fire') damage(s, f, T.firePuddleBurn, events, 'burn');
        if (f.alive && (f.mark !== z.type || f.markTurns < markTurnsFor(z.type))) setMark(f, z.type, markTurnsFor(z.type), events);
      }
      if (f.alive && f.mark) {
        var tick = f.mark === 'fire' ? T.fireMarkTick : (f.mark === 'acid' ? T.acidMarkTick : 0);
        if (tick) damage(s, f, tick, events, f.mark);
        if (f.alive) { f.markTurns--; if (f.markTurns <= 0) clearMark(f, events); }
      }
      checkEnd(s, events);
      if (s.phase !== 'play' || f.alive) return;
      f.ap = 0; s.turnNo++; s.qi++; // сломалась от метки в начале своего хода — очередь идёт дальше
    }
  }

  function endTurn(s, events) {
    var f = s.frogs[s.active];
    if (f) {
      f.ap = 0;
      if (f.alive && f.corroded > 0) { f.corroded--; if (!f.corroded) events.push({ t: 'statusGone', id: f.id, s: 'corroded' }); }
    }
    s.zones.forEach(function (z) { z.turns--; });
    s.zones.filter(function (z) { return z.turns <= 0; }).forEach(function (z) { events.push({ t: 'zoneGone', id: z.id }); });
    s.zones = s.zones.filter(function (z) { return z.turns > 0; });
    s.turnNo++; s.qi++;
    beginTurn(s, events);
  }

  function aliveCount(s, side) { return s.frogs.filter(function (f) { return f.side === side && f.alive; }).length; }
  function checkEnd(s, events) {
    if (s.phase !== 'play') return;
    var a0 = aliveCount(s, 0), a1 = aliveCount(s, 1);
    if (a0 > 0 && a1 > 0) return;
    finish(s, a0 === 0 && a1 === 0 ? (s.turnSide === 0 ? 1 : 0) : (a1 === 0 ? 0 : 1), events, 'ko');
  }
  function hpSum(s, side) { var h = 0; s.frogs.forEach(function (f) { if (f.side === side) h += f.hp; }); return h; }
  function decideByHp(s, events) { finish(s, hpSum(s, 0) >= hpSum(s, 1) ? 0 : 1, events, 'time'); }
  function finish(s, winner, events, why) {
    s.winner = winner; s.why = why; s.phase = 'over';
    events.push({ t: 'matchEnd', winner: winner, why: why });
  }

  // Прогноз для превью: то же действие на копии, без передачи хода — поэтому совпадает с результатом
  Sim.preview = function (s, cmd) {
    var c = Sim.clone(s);
    var r = Sim.apply(c, cmd, { noEnd: true });
    return { state: c, events: r.events, ok: r.ok };
  };
})();
