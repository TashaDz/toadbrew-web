// Экраны TOADBREW — Elements: выбор двух жаб, бой, результат. Жабы ходят по одной, по очереди. Ввод-оттяжка, кнопки «Зарядить» и «Конец хода»,
// проигрывание событий симуляции, бот. На экране боя — только арена и эти две кнопки.
(function () {
  var T = FB.T, Sim = FB.Sim, R = FB.R, AI = FB.AI;
  var $ = function (id) { return document.getElementById(id); };
  var cv = $('cv');
  R.init(cv);

  function log(ev, data) { console.log('[FB] ev ' + ev, data !== undefined ? JSON.stringify(data) : ''); }
  document.title = 'TOADBREW Elements ' + FB.VERSION;

  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem('toadbrewE.' + k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem('toadbrewE.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- состояние ----------
  var app = {
    screen: 'team', picks: store.get('picks') || ['fire', 'water'],
    s: null, shown: null, disp: null, fx: [], queue: [], bg: [], cur: null, busy: false, playing: false,
    selected: -1, aim: null, rand: null, t: 0, shake: 0, speed: store.get('speed') || 1, botTimer: null, paused: false,
    auto: /[?&]auto=1/.test(location.search)
  };
  if (!Array.isArray(app.picks) || app.picks.length > 2 || app.picks.some(function (k) { return !FB.FROGS[k]; })) app.picks = ['fire', 'water'];

  // ---------- портреты ----------
  var pcache = {};
  function portrait(kind, w, h, side) {
    side = side || 0;
    var key = kind + w + 'x' + h + 's' + side;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    if (!pcache[key]) { var src = document.createElement('canvas'); src.width = w; src.height = h; R.portrait(src, kind, side); pcache[key] = src; }
    c.getContext('2d').drawImage(pcache[key], 0, 0);
    return c;
  }
  function elSpan(el) { var E = FB.ELEMENTS[el]; return '<span style="color:' + E.color + '">' + E.icon + ' ' + E.name + '</span>'; }

  // ---------- TEAM ----------
  function buildRoster() {
    var root = $('roster'); root.innerHTML = '';
    FB.FROG_ORDER.forEach(function (k) {
      var d = FB.FROGS[k], E = FB.ELEMENTS[d.el], el = document.createElement('button');
      el.className = 'card'; el.dataset.kind = k;
      el.appendChild(portrait(k, 220, 220));
      el.insertAdjacentHTML('beforeend', '<div class="check">✓</div><div class="cname">' + d.name.toUpperCase() + '</div><div class="cel">' + elSpan(d.el) + '</div><div class="cdesc">' + E.desc + '</div>');
      el.onclick = function () { togglePick(k); };
      root.appendChild(el);
    });
  }
  function togglePick(k) {
    var i = app.picks.indexOf(k);
    if (i >= 0) app.picks.splice(i, 1);
    else if (app.picks.length < 2) app.picks.push(k);
    else app.picks[1] = k;
    store.set('picks', app.picks); log('pick', app.picks);
    renderTeam();
  }
  function renderTeam() {
    document.querySelectorAll('.card').forEach(function (el) {
      var n = app.picks.indexOf(el.dataset.kind);
      el.classList.toggle('sel', n >= 0);
      el.querySelector('.check').textContent = n >= 0 ? (n + 1) : ''; // кто выбран первым — тот и ходит первым
    });
    $('pick-n').textContent = app.picks.length;
    var mine = app.picks.length === 2 ? FB.reactionKey(FB.FROGS[app.picks[0]].el, FB.FROGS[app.picks[1]].el) : null;
    $('reactions').innerHTML = Object.keys(FB.REACTIONS).map(function (key) {
      var rx = FB.REACTIONS[key], ls = key.split('+');
      return '<div class="rx' + (key === mine ? ' on' : '') + '"><div class="rf">' + elSpan(ls[0]) + ' + ' + elSpan(ls[1]) + '</div>' +
        '<div class="rn" style="color:rgb(' + rx.color + ')">' + rx.name + '</div><div class="rd">' + rx.desc + (key === mine ? ' <b style="color:#7fc4ff">— your pair</b>' : '') + '</div></div>';
    }).join('');
    $('btn-battle').disabled = app.picks.length !== 2;
  }

  // ---------- экраны ----------
  function showScreen(name) {
    app.screen = name;
    $('team').classList.toggle('hidden', name !== 'team');
    $('topbar').classList.toggle('hidden', name !== 'team');
    $('hud').classList.toggle('hidden', name !== 'battle');
    $('result').classList.toggle('hidden', name !== 'result');
    if (name === 'team') { buildRoster(); renderTeam(); }
    layout();
  }

  // ---------- бой ----------
  function seedFromUrl() { var m = /[?&]seed=(\d+)/.exec(location.search); return m ? +m[1] : (Date.now() % 1e9); }
  var lastBot = null;
  function startBattle(rematch) {
    var seed = seedFromUrl();
    app.rand = AI.makeRand(seed ^ 0x5bd1e995);
    var bt = rematch && lastBot ? lastBot : AI.pickTeam(app.rand);
    lastBot = bt;
    app.s = Sim.createMatch(app.picks, bt, seed);
    log('match', { seed: seed, player: app.picks, bot: bt });
    Sim.start(app.s);
    app.shown = Sim.clone(app.s);
    app.disp = {};
    app.s.frogs.forEach(function (f) { app.disp[f.id] = { x: f.x, y: f.y, z: 0, lvl: 0, facing: f.side === 0 ? 0 : Math.PI, alive: true, flash: 0, wob: 0, squash: 0 }; });
    app.fx = []; app.queue = []; app.bg = []; app.cur = null; app.aim = null; app.selected = -1;
    showScreen('battle');
    banner('FIGHT!', 'gold', 1000);
    app.busy = true; updateHud();
    setTimeout(function () { app.busy = false; if (app.s.turnSide === 0 && !app.auto) banner('YOUR TURN', 'p', 2200, '2 actions per frog: CHARGE or JUMP'); nextStep(); }, 1100 / app.speed);
  }

  function myTurn() { return app.screen === 'battle' && !!app.s && app.s.phase === 'play' && app.s.turnSide === 0 && !app.busy && !app.auto && !app.paused; }

  // Что дальше: конец матча, ход бота или ждём игрока
  function nextStep() {
    var s = app.s;
    if (app.screen !== 'battle' || !s) return;
    if (s.phase !== 'play') return onMatchOver();
    if (s.turnSide === 1 || app.auto) return botStep();
    app.selected = s.active; // выбирать нечего: ходит та жаба, чья очередь
    updateHud();
  }

  function botStep() {
    var side = app.s.turnSide;
    app.busy = true; updateHud();
    clearTimeout(app.botTimer);
    app.botTimer = setTimeout(function () {
      if (app.screen !== 'battle' || !app.s || app.s.turnSide !== side || app.s.phase !== 'play') return;
      var plan = AI.plan(app.s, app.rand), cmd = plan.cmd;
      if (cmd.type !== 'jump') return execute(cmd);
      app.selected = cmd.frog;
      app.aim = buildAim(app.s.frogs[cmd.frog], cmd.dx, cmd.dy, null, 1);
      app.botTimer = setTimeout(function () { app.aim = null; execute(cmd); }, 750 / app.speed);
    }, 450 / app.speed);
  }

  function execute(cmd) {
    var pre = Sim.clone(app.s);
    var r = Sim.apply(app.s, cmd);
    if (!r.ok) { log('reject', { cmd: cmd, why: r.why }); app.busy = false; updateHud(); return; }
    var f = cmd.frog !== undefined ? pre.frogs[cmd.frog] : null;
    log('act', { side: pre.turnSide, type: cmd.type, frog: f ? f.kind : null, charged: f ? f.charged : null, dx: Math.round(cmd.dx || 0), dy: Math.round(cmd.dy || 0) });
    app.shown = pre; app.queue = r.events.slice(); app.busy = true; app.aim = null;
    if (!app.queue.length) { onPlaybackDone(); return; }
    updateHud();
  }

  function onPlaybackDone() {
    app.shown = Sim.clone(app.s);
    app.s.frogs.forEach(function (f) { var d = app.disp[f.id]; d.x = f.x; d.y = f.y; d.alive = f.alive; d.z = 0; d.grow = 0; d.spin = 0; d.lvl = Sim.platAt(app.s, f.x, f.y) ? 1 : 0; });
    app.busy = false; updateHud(); nextStep();
  }

  function onMatchOver() {
    var s = app.s, win = s.winner === 0;
    app.busy = true; updateHud();
    banner(win ? 'VICTORY!' : 'DEFEAT', win ? 'gold' : 'b', 1400, s.why === 'time' ? 'More HP left' : null);
    log('matchEnd', { winner: s.winner, why: s.why, rounds: s.round });
    setTimeout(function () { if (app.screen === 'battle') showResult(); }, 1600 / app.speed);
  }

  function showResult() {
    var s = app.s, win = s.winner === 0;
    $('result').classList.toggle('lose', !win);
    $('res-title').textContent = win ? 'VICTORY' : 'DEFEAT';
    [0, 1].forEach(function (side) {
      var root = $('res-' + side); root.innerHTML = '';
      s.frogs.filter(function (f) { return f.side === side; }).forEach(function (f) {
        var d = document.createElement('div'); if (!f.alive) d.className = 'gone';
        d.appendChild(portrait(f.kind, 160, 160, f.side));
        d.insertAdjacentHTML('beforeend', '<div>' + FB.FROGS[f.kind].name.toUpperCase() + '</div>' + (f.alive ? '' : '<span class="x">✕</span>'));
        root.appendChild(d);
      });
    });
    $('res-sub').textContent = (s.why === 'time' ? 'Decided by remaining HP. ' : '') + 'Rounds: ' + s.round;
    showScreen('result');
  }

  // ---------- проигрывание событий ----------
  function D(id) { return app.disp[id]; }
  function SF(id) { return app.shown.frogs[id]; }
  function LY(id) { var d = D(id); return d.y - (d.lvl || 0) * T.platH; } // высота жабы на экране с учётом возвышенности
  function ease(u) { return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; }
  function easeOut(u) { return 1 - Math.pow(1 - u, 3); }
  function faceTo(d, from, to) { var dx = to.x - from.x, dy = to.y - from.y; if (Math.abs(dx) + Math.abs(dy) > 1) d.facing = Math.atan2(dx, -dy); }
  var MARKTXT = { fire: 'BURNING', water: 'WET', acid: 'ACID' };

  function startEvent(e) {
    var dur = 0, upd = null, end = null;
    switch (e.t) {
      case 'turn': {
        app.shown.turnSide = e.side; app.shown.round = e.round; app.shown.active = e.id;
        app.shown.frogs.forEach(function (f) { f.ap = f.id === e.id ? e.ap : 0; });
        if (!app.auto) banner(e.side === 0 ? 'YOUR TURN' : 'ENEMY TURN', e.side === 0 ? 'p' : 'b', 600);
        // начало хода: три круга сходятся на жабе, чья очередь (цвет как у точек действий)
        for (var k = 0; k < 3; k++) addFx({ k: 'focus', id: e.id, r0: 190 - k * 45, color: e.side === 0 ? '255,214,90' : '255,96,80', delay: k * 0.13, life: 0.6 + k * 0.13 });
        // жаба начинает ход уже заряженной (зарядилась в прошлый ход, Н-5) — напоминаем об этом над ней
        var tf = SF(e.id);
        if (tf && tf.alive && tf.charged) {
          var TE = FB.ELEMENTS[tf.el], td = D(e.id);
          var ty = LY(e.id) - 98; if (ty < 34) ty = LY(e.id) + 62; // выше чисел урона в начале хода; у верхнего края — под жабой
          addFx({ k: 'num', x: td.x, y: ty, text: TE.icon + ' STILL CHARGED', color: TE.color, life: 1.6, big: true });
          addFx({ k: 'ring', x: td.x, y: LY(e.id), r0: 70, r1: 16, life: 0.5, color: TE.glow, wide: true, delay: 0.2 });
        }
        dur = 0.6; updateHud();
        break;
      }
      case 'charge': {
        var sc = SF(e.id); sc.charged = true; sc.ap = e.ap;
        var E = FB.ELEMENTS[e.el], dc = D(e.id);
        for (var q = 0; q < 3; q++) addFx({ k: 'ring', x: dc.x, y: LY(e.id), r0: 70 - q * 14, r1: 16, life: 0.4 + q * 0.08, color: E.glow, wide: true });
        sparks(dc.x, LY(e.id), 28, E.glow);
        addFx({ k: 'burst', x: dc.x, y: LY(e.id), r0: 16, r1: 78, life: 0.45, color: E.glow });
        addFx({ k: 'num', x: dc.x, y: LY(e.id) - 62, text: E.icon + ' CHARGED', color: E.color, life: 1.0, big: true });
        dc.squash = 0.2; dur = 0.45; updateHud();
        break;
      }
      case 'uncharge': { SF(e.id).charged = false; updateHud(); break; } // заряд ушёл в реакцию на месте
      case 'jump': {
        var d = D(e.id); faceTo(d, e.from, e.to);
        var H = Sim.arcHeight(e.len) * 0.9;
        SF(e.id).ap = e.ap;
        dur = 0.45 + e.len / 1000;
        upd = function (u) { var k = ease(u); d.x = e.from.x + (e.to.x - e.from.x) * k; d.y = e.from.y + (e.to.y - e.from.y) * k; d.z = Math.sin(Math.PI * u) * H; d.lvl = e.fromLvl + (e.toLvl - e.fromLvl) * k; d.squash = u < 0.12 ? -0.12 : 0; };
        end = function () { d.z = 0; d.lvl = e.toLvl; d.squash = 0.25; var sf = SF(e.id); sf.x = e.to.x; sf.y = e.to.y; sf.charged = false; dust(e.to.x, e.to.y - e.toLvl * T.platH, 10); addFx({ k: 'ring', x: e.to.x, y: e.to.y - e.toLvl * T.platH, r0: 8, r1: 40, life: 0.3, color: '230,210,170' }); app.shake = Math.max(app.shake, 4); updateHud(); };
        break;
      }
      case 'bonk': { var o = app.shown.objects[e.obj]; sparks(o.x, o.y, 22, '255,220,150'); addFx({ k: 'burst', x: o.x, y: o.y, r0: 8, r1: 52, life: 0.22, color: '255,235,190' }); app.shake = Math.max(app.shake, 9); dur = 0.12; break; }
      case 'impact': {
        sparks(e.x, LY(e.id), 26, '255,240,170'); app.shake = Math.max(app.shake, 12); dur = 0.05;
        launchEarly(e.id); // цель отлетает сразу, в момент приземления; урон, лужа и реакция идут одновременно с полётом
        addFx({ k: 'burst', x: e.x, y: LY(e.id), r0: 10, r1: 62, life: 0.24, color: '255,244,200' });
        addFx({ k: 'ring', x: e.x, y: LY(e.id), r0: 10, r1: 58, life: 0.3, color: '255,240,170', wide: true });
        if (e.high) addFx({ k: 'num', x: e.x, y: LY(e.id) + 34, text: 'FROM ABOVE ×' + T.highDamageMul, color: '#ffe08a', life: 1.1 });
        break;
      }
      case 'hit': {
        var f = SF(e.id); f.hp = Math.max(0, f.hp - e.dmg); D(e.id).flash = 1;
        var big = /impact|fire|acid|water|explosion|steam|corrosion/.test(e.src) && e.src !== 'burn';
        var tick = e.src === 'burn' || (app.cur && app.cur.tick);
        addFx({ k: 'num', x: D(e.id).x + (Math.random() - 0.5) * 14, y: LY(e.id) - 66, text: '-' + e.dmg, color: FB.COL.damage, life: 1.1, big: big, huge: /explosion/.test(e.src) });
        dur = tick ? 0.3 : 0.14;
        break;
      }
      case 'heal': { // свой элемент лечит (Н-24): зелёное число, зелёные плюсы летят вверх
        var hf = SF(e.id), hd = D(e.id), hy = LY(e.id);
        hf.hp = Math.min(hf.maxHp, hf.hp + e.amount);
        addFx({ k: 'num', x: hd.x, y: hy - 66, text: '+' + e.amount, color: FB.COL.heal, life: 1.3, big: true });
        addFx({ k: 'burst', x: hd.x, y: hy, r0: 12, r1: 74, life: 0.5, color: '90,255,120' });
        addFx({ k: 'ring', x: hd.x, y: hy, r0: 64, r1: 18, life: 0.45, color: '90,255,120', wide: true });
        for (var hi = 0; hi < 10; hi++) addFx({ k: 'plus', x: hd.x + (Math.random() - 0.5) * 50, y: hy + (Math.random() - 0.5) * 24, vy: -34 - Math.random() * 40, life: 0.8 + Math.random() * 0.4 + hi * 0.05, delay: hi * 0.05 });
        // если этим же прыжком жаба кого-то ударила, удар и отлёт лечения не ждут
        var hitNext = false;
        for (var hq = 0; hq < app.queue.length && app.queue[hq].t !== 'turn'; hq++) if (app.queue[hq].t === 'impact') hitNext = true;
        dur = hitNext ? 0 : 0.3;
        break;
      }
      case 'death': {
        var dz = D(e.id); dz.alive = false; SF(e.id).alive = false;
        for (var i = 0; i < 10; i++) addFx({ k: 'smoke', x: dz.x, y: LY(e.id), vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 40, life: 1.2 });
        sparks(dz.x, LY(e.id), 44, '255,200,120');
        addFx({ k: 'burst', x: dz.x, y: LY(e.id), r0: 14, r1: 110, life: 0.5, color: '255,190,110' });
        addFx({ k: 'ring', x: dz.x, y: LY(e.id), r0: 12, r1: 96, life: 0.5, color: '255,210,140', wide: true });
        addFx({ k: 'num', x: dz.x, y: LY(e.id) - 34, text: 'BROKEN!', color: '#ffd23f', life: 1.3, big: true });
        app.shake = Math.max(app.shake, 16); dur = 0.5; updateHud();
        break;
      }
      case 'push': {
        // Отлёт от удара — как прыжок босса-гуся в cat-assassins: по дуге «вверх, к камере», в верхней точке жаба
        // крупнее (до ×2.2) и делает оборот, тень остаётся на полу, приземление с приседом и пылью.
        var dp = D(e.id), pd = Math.hypot(e.to.x - e.from.x, e.to.y - e.from.y), pk = Math.min(1.2, pd / 90);
        var pH = 46 * pk, pG = 0.5 * pk, turns = pd >= 60 ? 1 : 0;
        dur = 0.34 + pd / 600;
        upd = function (u) {
          var arc = Math.sin(Math.PI * u), k = 1 - Math.pow(1 - u, 1.5);
          dp.x = e.from.x + (e.to.x - e.from.x) * k; dp.y = e.from.y + (e.to.y - e.from.y) * k;
          dp.z = pH * arc; dp.grow = pG * arc; dp.spin = Math.PI * 2 * turns * u; dp.wob = 0;
          dp.lvl = Sim.platAt(app.s, dp.x, dp.y) ? 1 : Math.max(0, dp.lvl - 0.25); // сошла с возвышенности — опускается
        };
        end = function () {
          dp.z = 0; dp.grow = 0; dp.spin = 0; dp.wob = 0; SF(e.id).x = e.to.x; SF(e.id).y = e.to.y; dp.lvl = Sim.platAt(app.s, e.to.x, e.to.y) ? 1 : 0;
          var ly = e.to.y - dp.lvl * T.platH;
          if (pd >= 30) { dp.squash = 0.3; dust(e.to.x, ly, 10); addFx({ k: 'ring', x: e.to.x, y: ly, r0: 8, r1: 44, life: 0.35, color: '230,210,170' }); app.shake = Math.max(app.shake, 6); }
          if (e.fell) { dp.squash = 0.35; dust(e.to.x, e.to.y, 12); app.shake = Math.max(app.shake, 10); addFx({ k: 'num', x: e.to.x, y: e.to.y + 34, text: 'FELL!', color: '#e8c08a', life: 1.0 }); }
          if (e.wall) { sparks(e.to.x, ly, 18, '255,225,170'); addFx({ k: 'burst', x: e.to.x, y: ly, r0: 8, r1: 50, life: 0.25, color: '255,230,180' }); app.shake = Math.max(app.shake, 10); }
        };
        break;
      }
      case 'zone': { app.shown.zones.push(Object.assign({ born: app.t }, e.zone)); var zc = R.ZCOL[e.zone.type], zy = e.zone.y - (e.zone.plat >= 0 ? T.platH : 0); addFx({ k: 'ring', x: e.zone.x, y: zy, r0: 6, r1: e.zone.r, life: 0.45, color: zc, wide: true }); addFx({ k: 'burst', x: e.zone.x, y: zy, r0: 10, r1: e.zone.r * 1.25, life: 0.4, color: zc }); splash(e.zone.x, zy, zc, 26); dur = 0.12; break; }
      case 'zoneGone': { app.shown.zones = app.shown.zones.filter(function (z) { return z.id !== e.id; }); break; }
      case 'reaction': {
        var rc = FB.REACTIONS[e.key].color, ry = LY(e.id), RR = e.r;
        // вспышка: белое ядро, цветной шар, ударные волны (вторая — с задержкой), много искр
        addFx({ k: 'burst', x: e.x, y: ry, r0: 14, r1: RR * 0.95, life: 0.3, color: '255,255,255' });
        addFx({ k: 'burst', x: e.x, y: ry, r0: 24, r1: RR * 1.9, life: 0.6, color: rc });
        for (var w = 0; w < 4; w++) addFx({ k: 'ring', x: e.x, y: ry, r0: 10 + w * 6, r1: RR * (1.05 + w * 0.25), life: 0.5 + w * 0.12, delay: w * 0.07, color: w === 0 ? '255,255,255' : rc, wide: true });
        sparks(e.x, ry, 70, rc, 1.5); sparks(e.x, ry, 24, '255,255,255', 1.1);
        if (e.name === 'EXPLOSION') { // огненные клочья и дым
          for (var q1 = 0; q1 < 9; q1++) { var a1 = Math.random() * Math.PI * 2, d1 = Math.random() * RR * 0.7; addFx({ k: 'burst', x: e.x + Math.cos(a1) * d1, y: ry + Math.sin(a1) * d1, r0: 8, r1: 30 + Math.random() * 26, life: 0.3 + Math.random() * 0.3, delay: Math.random() * 0.18, color: Math.random() < 0.5 ? '255,200,90' : '255,120,50' }); }
          for (var q2 = 0; q2 < 12; q2++) { var a2 = Math.random() * Math.PI * 2; addFx({ k: 'smoke', x: e.x, y: ry, vx: Math.cos(a2) * (30 + Math.random() * 70), vy: Math.sin(a2) * (30 + Math.random() * 70) - 25, life: 0.9 + Math.random() * 0.4, size: 1.8 }); }
        } else if (e.name === 'STEAM') { // клубы пара разлетаются во все стороны
          for (var q3 = 0; q3 < 22; q3++) { var a3 = Math.random() * Math.PI * 2, v3 = 70 + Math.random() * 150; addFx({ k: 'smoke', x: e.x, y: ry, vx: Math.cos(a3) * v3, vy: Math.sin(a3) * v3, life: 0.7 + Math.random() * 0.5, size: 2.2, white: true }); }
        } else { splash(e.x, ry, rc, 40, 1.6); } // брызги кислоты
        addFx({ k: 'flash', life: 0.45, color: rc, a: 0.55 });
        addFx({ k: 'num', x: e.x, y: ry - 96, text: e.name + '!', color: 'rgb(' + rc + ')', life: 1.5, big: true, huge: true });
        app.shake = Math.max(app.shake, e.name === 'EXPLOSION' ? 24 : 18); dur = 0.2;
        launchEarly(); // всех, кого реакция отбрасывает, разносит сразу, вместе со вспышкой
        break;
      }
      case 'objState': {
        var so = app.shown.objects[e.id]; so.state = e.state; so.hp = e.hp;
        if (e.state === 'destroyed') { addFx({ k: 'burst', x: e.x, y: e.y, r0: 10, r1: 70, life: 0.3, color: e.kind === 'barrel' ? '255,210,150' : '240,235,220' }); for (var b = 0; b < 24; b++) addFx({ k: 'debris', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 160, vy: (Math.random() - 0.5) * 160, life: 0.7, color: e.kind === 'barrel' ? '#7a4c25' : '#a59a8a' }); app.shake = Math.max(app.shake, 10); }
        dust(e.x, e.y, 10); dur = 0.15;
        break;
      }
      case 'mark': {
        var sm = SF(e.id), was = sm.mark;
        sm.mark = e.el; sm.markTurns = e.turns;
        if (was !== e.el) addFx({ k: 'num', x: D(e.id).x, y: LY(e.id) + 34, text: FB.ELEMENTS[e.el].icon + ' ' + MARKTXT[e.el], color: FB.ELEMENTS[e.el].color, life: 1.0 });
        dur = 0.05;
        break;
      }
      case 'markGone': { var sg = SF(e.id); sg.mark = null; sg.markTurns = 0; break; }
      case 'status': { SF(e.id).corroded = 1; addFx({ k: 'num', x: D(e.id).x, y: LY(e.id) + 34, text: '⚠ CORRODED', color: '#c6ff4a', life: 1.0 }); dur = 0.06; break; }
      case 'statusGone': { SF(e.id).corroded = 0; break; }
      case 'matchEnd': dur = 0.4; break;
    }
    return { e: e, t: 0, dur: dur / app.speed, upd: upd, end: end };
  }

  // Отлёты идут в фоне и не задерживают очередь событий: жаба улетает в тот момент, когда по ней попали,
  // а урон, лужа и реакция играются одновременно с полётом. Удар о стену, падение и поломка — по прилёте.
  function isLanding(x, p) { return x.id === p.id && ((x.t === 'hit' && (x.src === 'fall' || x.src === 'wall')) || x.t === 'death'); }
  function launchPush(i) {
    var n = 1; while (app.queue[i + n] && isLanding(app.queue[i + n], app.queue[i])) n++;
    var evs = app.queue.splice(i, n), c = startEvent(evs[0]);
    c.id = evs[0].id; c.after = evs.slice(1); app.bg.push(c); app.playing = true;
  }
  // Запустить заранее первый ждущий отлёт: одной жабы (only) или всех. Второй отлёт той же жабы ждёт первого.
  function launchEarly(only) {
    var seen = {};
    app.bg.forEach(function (b) { seen[b.id] = 1; });
    for (var i = 0; i < app.queue.length; i++) {
      var q = app.queue[i];
      if (q.t === 'turn' || q.t === 'matchEnd') break;
      if (q.t !== 'push' || seen[q.id]) continue;
      seen[q.id] = 1;
      if (only !== undefined && q.id !== only) continue;
      launchPush(i); i--;
    }
  }
  function stepBg(dt) {
    app.bg.slice().forEach(function (c) {
      c.t += dt;
      var u = Math.min(1, c.t / c.dur);
      if (c.upd) c.upd(u);
      if (u < 1) return;
      if (c.end) c.end();
      app.bg.splice(app.bg.indexOf(c), 1);
      (c.after || []).forEach(function (ev) { startEvent(ev); });
    });
  }
  function stepPlayback(dt) {
    var guard = 0;
    stepBg(dt);
    while (guard++ < 300) {
      if (!app.cur) {
        if (!app.queue.length) { if (app.bg.length) return; if (app.busy && app.playing) { app.playing = false; onPlaybackDone(); } return; }
        var nx = app.queue[0];
        if (nx.t === 'push') { // отлёт не ждёт своей очереди; только второй отлёт той же жабы ждёт, пока она приземлится
          if (app.bg.some(function (b) { return b.id === nx.id; })) return;
          launchPush(0); continue;
        }
        if ((nx.t === 'turn' || nx.t === 'matchEnd') && app.bg.length) return; // следующий ход — когда все приземлились
        app.playing = true;
        app.cur = startEvent(app.queue.shift());
        if (app.cur.dur <= 0) { if (app.cur.upd) app.cur.upd(1); if (app.cur.end) app.cur.end(); app.cur = null; continue; }
      }
      var c = app.cur; c.t += dt; dt = 0;
      var u = Math.min(1, c.t / c.dur);
      if (c.upd) c.upd(u);
      if (u >= 1) { if (c.end) c.end(); app.cur = null; continue; }
      return;
    }
  }

  // ---------- эффекты ----------
  function addFx(o) { o.t = 0; app.fx.push(o); return o; }
  function sparks(x, y, n, col, pw) { pw = pw || 1; for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, v = (70 + Math.random() * 170) * pw; addFx({ k: 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: (0.4 + Math.random() * 0.35) * (pw > 1 ? 1.25 : 1), color: col }); } }
  function dust(x, y, n) { for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 50; addFx({ k: 'smoke', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6, dust: true }); } }
  function splash(x, y, col, n, pw) { n = n || 12; pw = pw || 1; for (var i = 0; i < n; i++) { var a = Math.random() * Math.PI * 2, v = (40 + Math.random() * 90) * pw; addFx({ k: 'drop', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + 0.2 * Math.random(), color: col }); } }

  function drawFx(c, under) {
    var sc = R.view.s;
    app.fx.forEach(function (f) {
      var dl = f.k === 'focus' ? 0 : (f.delay || 0);
      if (f.t < dl) return;
      var u = Math.min(1, (f.t - dl) / (f.life - dl)), P;
      if (under !== (f.k === 'ring')) return;
      switch (f.k) {
        case 'ring': { // волна по полу: яркая линия и мягкое свечение вокруг неё
          P = R.toScreen(f.x, f.y); var rr = Math.max(0.1, (f.r0 + (f.r1 - f.r0) * easeOut(u)) * sc), lw = (f.wide ? 12 : 4) * (1 - u) + 1.5;
          c.globalCompositeOperation = 'lighter';
          c.strokeStyle = 'rgba(' + f.color + ',' + (1 - u) * 0.3 + ')'; c.lineWidth = lw * 3; c.beginPath(); c.arc(P.x, P.y, rr, 0, Math.PI * 2); c.stroke();
          c.globalCompositeOperation = 'source-over';
          c.strokeStyle = 'rgba(' + f.color + ',' + Math.min(1, (1 - u) * 1.3) + ')'; c.lineWidth = lw; c.beginPath(); c.arc(P.x, P.y, rr, 0, Math.PI * 2); c.stroke();
          break;
        }
        case 'burst': { // светящийся шар: белая середина, цвет по краю; складывается с тем, что под ним
          P = R.toScreen(f.x, f.y); var br = Math.max(1, (f.r0 + (f.r1 - f.r0) * easeOut(u)) * sc), ba = Math.pow(1 - u, 1.3);
          var bg = c.createRadialGradient(P.x, P.y, 0, P.x, P.y, br);
          bg.addColorStop(0, 'rgba(255,255,255,' + ba + ')'); bg.addColorStop(0.35, 'rgba(' + f.color + ',' + ba * 0.9 + ')'); bg.addColorStop(1, 'rgba(' + f.color + ',0)');
          c.globalCompositeOperation = 'lighter'; c.fillStyle = bg; c.beginPath(); c.arc(P.x, P.y, br, 0, Math.PI * 2); c.fill(); c.globalCompositeOperation = 'source-over';
          break;
        }
        case 'spark': { // искра со светящимся хвостом
          var sx = f.x + f.vx * f.t * (1 - 0.35 * u), sy = f.y + f.vy * f.t * (1 - 0.35 * u); P = R.toScreen(sx, sy);
          var Q = R.toScreen(sx - f.vx * 0.045, sy - f.vy * 0.045), col = f.color || '255,240,170';
          c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
          c.strokeStyle = 'rgba(' + col + ',' + (1 - u) * 0.8 + ')'; c.lineWidth = 3.2 * sc * (1 - u) + 1; c.beginPath(); c.moveTo(Q.x, Q.y); c.lineTo(P.x, P.y); c.stroke();
          c.fillStyle = 'rgba(255,255,255,' + (1 - u) + ')'; c.beginPath(); c.arc(P.x, P.y, 2.4 * sc * (1 - u) + 0.8, 0, Math.PI * 2); c.fill();
          c.globalCompositeOperation = 'source-over'; c.lineCap = 'butt';
          break;
        }
        case 'drop': P = R.toScreen(f.x + f.vx * f.t, f.y + f.vy * f.t); c.fillStyle = 'rgba(' + f.color + ',' + (1 - u) + ')'; c.beginPath(); c.arc(P.x, P.y - Math.sin(Math.PI * u) * 14 * sc, 3.4 * sc, 0, Math.PI * 2); c.fill(); break;
        case 'debris': P = R.toScreen(f.x + f.vx * f.t, f.y + f.vy * f.t); c.fillStyle = f.color; c.globalAlpha = 1 - u; c.fillRect(P.x - 3 * sc, P.y - 3 * sc - Math.sin(Math.PI * u) * 18 * sc, 6 * sc, 5 * sc); c.globalAlpha = 1; break;
        case 'smoke': P = R.toScreen(f.x + f.vx * f.t * (1 - 0.4 * u), f.y + f.vy * f.t * (1 - 0.4 * u)); c.fillStyle = f.dust ? 'rgba(170,140,100,' + (0.5 * (1 - u)) + ')' : (f.white ? 'rgba(245,250,255,' + (0.7 * (1 - u)) + ')' : 'rgba(200,200,200,' + (0.55 * (1 - u)) + ')'); c.beginPath(); c.arc(P.x, P.y, (4 + 10 * u) * sc * (f.size || 1), 0, Math.PI * 2); c.fill(); break;
        case 'focus': { // круг сходится с r0 на кольцо под жабой, по дороге становится ярче
          if (f.t < f.delay || !app.shown) break;
          var fr = app.shown.frogs[f.id], fu = Math.min(1, (f.t - f.delay) / (f.life - f.delay)), fe = easeOut(fu);
          P = frogScreen(fr); var rr = (f.r0 + (fr.r * 1.72 - f.r0) * fe) * sc, fa = Math.min(1, fu * 4) * (fu > 0.8 ? (1 - fu) / 0.2 : 1);
          c.strokeStyle = 'rgba(20,12,6,' + 0.45 * fa + ')'; c.lineWidth = 8; c.beginPath(); c.ellipse(P.x, P.y + fr.r * 0.15 * sc, rr, rr * 0.7, 0, 0, Math.PI * 2); c.stroke();
          c.strokeStyle = 'rgba(' + f.color + ',' + fa + ')'; c.lineWidth = 5; c.beginPath(); c.ellipse(P.x, P.y + fr.r * 0.15 * sc, rr, rr * 0.7, 0, 0, Math.PI * 2); c.stroke();
          break;
        }
        case 'flash': c.fillStyle = 'rgba(' + f.color + ',' + ((f.a || 0.35) * (1 - u)) + ')'; c.fillRect(0, 0, R.view.cw, R.view.ch); break;
        case 'plus': { // зелёный плюс лечения: всплывает и тает
          P = R.toScreen(f.x, f.y + f.vy * (f.t - dl));
          R.plus(c, P.x, P.y, (5 + 3 * Math.sin(u * Math.PI)) * sc, 'rgba(110,255,130,' + Math.min(1, 2.4 * (1 - u)) + ')'); break;
        }
        case 'num':
          P = R.toScreen(f.x, f.y);
          c.save(); c.globalAlpha = u < 0.75 ? 1 : (1 - u) / 0.25;
          var size = (f.huge ? 32 : (f.big ? 24 : 15)) * (u < 0.15 ? 0.6 + u / 0.15 * 0.4 : 1);
          c.font = '900 ' + size + 'px Nunito, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          var tw = c.measureText(f.text).width / 2 + 6, tx = Math.max(tw, Math.min(R.view.cw - tw, P.x)); // надпись не уезжает за край
          c.lineWidth = 5; c.strokeStyle = 'rgba(15,10,6,0.92)'; c.strokeText(f.text, tx, P.y - u * 26);
          c.fillStyle = f.color; c.fillText(f.text, tx, P.y - u * 26); c.restore(); break;
      }
    });
  }

  // ---------- прицел и превью ----------
  // Считается той же функцией, что и сам прыжок, поэтому цифры урона совпадают с результатом.
  // Куда кого отнесёт: одна запись на жабу — от места, где она стоит, до места, где окажется после всех толчков
  function movesOf(events, selfId) {
    var by = {}, list = [];
    events.forEach(function (e) {
      if (e.t !== 'push' || e.id === selfId) return;
      if (!by[e.id]) { by[e.id] = { id: e.id, from: e.from, to: e.to }; list.push(by[e.id]); } else by[e.id].to = e.to;
    });
    return list;
  }
  function buildAim(f, dx, dy, finger, power) {
    var s = app.s, range = Sim.rangeFor(s, f);
    var cmd = { frog: f.id, type: 'jump', dx: dx, dy: dy };
    var pv = Sim.preview(s, cmd);
    var a = { frog: f.id, range: range, finger: finger, power: power, cmd: cmd, valid: pv.ok, preview: { hits: [], moves: [] } };
    if (!pv.ok) return a;
    var after = pv.state, P = a.preview;
    pv.events.forEach(function (e) {
      if (e.t === 'jump' && e.id === f.id) { P.land = e.to; P.landLvl = e.toLvl; P.charged = e.charged; }
      if (e.t === 'bonk') P.bonk = true;
      if (e.t === 'element') P.res = e.res;
      if (e.t === 'reaction') P.rx = e;
    });
    P.moves = movesOf(pv.events, f.id);
    pv.events.forEach(function (e) { if (e.t === 'heal' && e.id === f.id) P.heal = (P.heal || 0) + e.amount; });
    s.frogs.forEach(function (x) {
      var d = x.hp - after.frogs[x.id].hp;
      if (d > 0 && x.side !== f.side) P.hits.push({ id: x.id, dmg: d, kill: !after.frogs[x.id].alive });
    });
    if (!P.land) P.land = { x: f.x, y: f.y };
    var E = FB.ELEMENTS[f.el];
    if (P.rx) { var rx = FB.REACTIONS[P.rx.key]; P.react = true; P.title = rx.name; P.titleColor = 'rgb(' + rx.color + ')'; P.color = rx.color; P.areaR = P.rx.r; }
    else if (P.charged) { P.color = E.glow; P.areaR = T.puddleR * (P.res && P.res.kind === 'over' ? 1.3 : 1); if (P.res && P.res.kind === 'over') { P.title = E.name + ' ×' + T.sameMul; P.titleColor = E.color; } }
    return a;
  }

  // Где жаба на экране (на возвышенности она нарисована выше)
  function frogScreen(f) { var d = app.disp[f.id], P = R.toScreen(d.x, d.y); P.y -= (d.lvl || 0) * R.platLift(); return P; }

  var drag = null;
  function pointerPos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointerdown', function (e) {
    if (!myTurn()) return;
    var p = pointerPos(e);
    log('tap', { nx: +(p.x / R.view.cw).toFixed(3), ny: +(p.y / R.view.ch).toFixed(3) });
    // тянуть можно от самой жабы или из любого места экрана — прыгает та, чья сейчас очередь
    var af = Sim.activeFrog(app.s);
    if (!af || !Sim.canAct(app.s, af)) return;
    app.selected = af.id;
    var S = frogScreen(af), anchor = Math.hypot(p.x - S.x, p.y - S.y) <= Math.max(af.r * 1.8 * R.view.s, 30) ? S : p;
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    drag = { id: e.pointerId, anchor: anchor };
    e.preventDefault();
  });
  cv.addEventListener('pointermove', function (e) {
    if (!drag || drag.id !== e.pointerId) return;
    var p = pointerPos(e), px = drag.anchor.x - p.x, py = drag.anchor.y - p.y, len = Math.hypot(px, py);
    var maxPull = Math.min(170, R.view.cw * 0.4), power = Math.min(1, len / maxPull), f = app.s.frogs[app.selected];
    if (power < T.minPull) { app.aim = null; return; }
    var range = Sim.rangeFor(app.s, f), n = Sim.norm(px, py), F = frogScreen(f);
    app.aim = buildAim(f, n.x * power * range, n.y * power * range, { x: F.x - n.x * power * maxPull, y: F.y - n.y * power * maxPull }, power);
  });
  function endDrag(e, cancel) {
    if (!drag || drag.id !== e.pointerId) return;
    var aim = app.aim; drag = null; app.aim = null;
    if (cancel || !aim || !aim.valid || !myTurn()) return;
    execute(aim.cmd);
  }
  cv.addEventListener('pointerup', function (e) { endDrag(e, false); });
  cv.addEventListener('pointercancel', function (e) { endDrag(e, true); });

  $('btn-charge').onclick = function () {
    if (!myTurn()) return;
    var f = app.s.frogs[app.selected];
    if (f && Sim.canCharge(app.s, f)) execute({ frog: f.id, type: 'charge' });
  };
  $('btn-end').onclick = function () { if (myTurn()) execute({ type: 'end' }); };

  // ---------- HUD: две точки действий жабы, которая сейчас ходит, и две кнопки ----------
  function updateHud() {
    if (!app.s || app.screen !== 'battle') return;
    var s = app.s, sh = app.shown || s, mt = myTurn(), bc = $('btn-charge');
    var af = sh.phase === 'play' && sh.active >= 0 ? sh.frogs[sh.active] : null, mine = !!af && af.side === 0; // показанная жаба хода
    var f = mt ? Sim.activeFrog(s) : null; // настоящая — ей можно командовать
    app.chargeHint = null;
    if (mine) {
      var E = FB.ELEMENTS[af.el], can = !!f && f.id === af.id && Sim.canCharge(s, f), ready = !!f && f.id === af.id && f.charged && f.ap > 0;
      var rk = can ? Sim.chargeReaction(s, f) : null, sub = '&nbsp;';
      if (rk) { sub = FB.REACTIONS[rk].name + ' right here!'; app.chargeHint = { frog: f.id, r: T.reactR, color: FB.REACTIONS[rk].color, moves: movesOf(Sim.preview(s, { frog: f.id, type: 'charge' }).events, f.id) }; }
      else if (can) sub = 'costs 1 action';
      // заряд остался с прошлого хода (Н-5): в этот ход действие на него не тратилось — так и пишем
      else if (ready) sub = f.ap >= T.apPerTurn ? 'charged on an earlier turn' : 'now drag the frog to jump';
      bc.className = 'charge ' + af.el + (ready ? ' ready' : '') + (rk ? ' react' : '');
      bc.innerHTML = '<b>' + E.icon + (af.charged ? ' CHARGED' : ' CHARGE') + '</b><small>' + sub + '</small>';
      bc.disabled = !can;
    } else { bc.className = 'charge'; bc.innerHTML = '<b>CHARGE</b><small>&nbsp;</small>'; bc.disabled = true; }
    $('btn-end').disabled = !mt;
    // очки действия — две крупные точки; читаем показанное состояние, чтобы они гасли вместе с анимацией
    var pips = '';
    // «next» — точка, которую займёт следующее действие: она мигает, пока тянешь прыжок
    for (var i = 0; i < T.apPerTurn; i++) pips += '<i' + (af && af.alive && i < af.ap ? ' class="on' + (i === af.ap - 1 ? ' next' : '') + '"' : '') + '></i>';
    var ab = $('apbar');
    ab.className = 'apbar' + (af && !mine ? ' enemy' : '') + (af && af.alive && af.charged ? ' charged ' + af.el : '') + (app.spendShown ? ' spending' : '');
    ab.innerHTML = '<span class="ap-cap">' + (af && !mine ? 'ENEMY TURN' : 'ACTIONS') + '</span><span class="ap-pips">' + pips + '</span>';
  }

  var bannerTimer = null;
  function banner(text, cls, ms, small) {
    var b = $('banner');
    b.className = 'banner ' + (cls || '');
    b.innerHTML = text + (small ? '<small>' + small + '</small>' : '');
    void b.offsetWidth; b.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.classList.remove('show'); }, (ms || 900) / app.speed);
  }

  // ---------- меню ----------
  function setSpeedLabel() { $('m-speed').textContent = 'Animation speed: x' + app.speed; }
  $('btn-menu').onclick = function () { app.paused = true; $('menu').classList.remove('hidden'); setSpeedLabel(); };
  $('m-resume').onclick = function () { app.paused = false; $('menu').classList.add('hidden'); updateHud(); };
  $('m-speed').onclick = function () { app.speed = app.speed === 1 ? 2 : 1; store.set('speed', app.speed); setSpeedLabel(); };
  $('m-help').onclick = function () { $('help').classList.remove('hidden'); };
  $('m-quit').onclick = function () { app.paused = false; $('menu').classList.add('hidden'); quit(); };
  $('btn-help').onclick = function () { $('help').classList.remove('hidden'); };
  $('h-close').onclick = function () { $('help').classList.add('hidden'); };
  $('btn-battle').onclick = function () { if (app.picks.length === 2) startBattle(false); };
  $('btn-continue').onclick = function () { quit(); };
  $('btn-rematch').onclick = function () { startBattle(true); };
  function quit() { clearTimeout(app.botTimer); app.s = null; app.shown = null; app.queue = []; app.bg = []; app.cur = null; app.busy = false; app.aim = null; app.fx = []; showScreen('team'); }

  // ---------- раскладка и цикл ----------
  function layout() {
    var top = 0, bot = 0;
    if (app.screen === 'battle') { top = 30; bot = document.querySelector('#hud .bottom').getBoundingClientRect().height + 8; }
    R.resize(top, bot);
    draw();
  }
  window.addEventListener('resize', layout);

  var last = performance.now(), lastFrame = 0;
  function update(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    app.t += dt;
    if (app.paused) return;
    if (app.s && app.screen === 'battle') stepPlayback(dt);
    app.fx.forEach(function (f) { f.t += dt; });
    app.fx = app.fx.filter(function (f) { return f.t < f.life; });
    if (app.disp) for (var id in app.disp) { var d = app.disp[id]; d.flash = Math.max(0, d.flash - dt * 4); if (d.squash > 0) d.squash = Math.max(0, d.squash - dt * 1.6); }
    app.shake = Math.max(0, app.shake - dt * 40);
  }
  // Логика идёт и без кадров (фоновая вкладка, скрытая панель)
  setInterval(function () { var n = performance.now(); if (n - lastFrame > 250) { update(n); draw(); } }, 50);
  function loop(now) { lastFrame = now; update(now); draw(); requestAnimationFrame(loop); }
  function healElNow() {
    if (!myTurn()) return null;
    var f = Sim.activeFrog(app.s);
    return f && f.alive && f.hp < f.maxHp ? f.el : null;
  }
  function draw() {
    var battle = (app.screen === 'battle' || app.screen === 'result') && app.shown;
    // пока показана дуга прыжка, мигает точка действия, которую этот прыжок займёт
    var spend = !!(app.screen === 'battle' && app.aim && app.aim.valid);
    if (spend !== !!app.spendShown) { app.spendShown = spend; $('apbar').classList.toggle('spending', spend); }
    R.frame(battle ? {
      state: app.shown, disp: app.disp, t: app.t, aim: app.aim, shake: app.shake,
      selected: app.screen === 'battle' && app.shown.phase === 'play' ? app.shown.active : -1, // подсвечена жаба, чья очередь
      chargeHint: myTurn() ? app.chargeHint : null,
      healEl: healElNow(), // лужи этого элемента сейчас вылечат жабу игрока — на них зелёные плюсы
      fxUnder: function (c) { drawFx(c, true); }, fxOver: function (c) { drawFx(c, false); }
    } : { state: null, t: app.t });
  }

  showScreen('team');
  requestAnimationFrame(loop);
  window.FBAPP = app; // отладка
  log('boot', { v: FB.VERSION });
})();
