// Отрисовка Canvas 2D — Elements: каменная арена, возвышенности, колонны, бочки с элементами, лужи, жабы,
// полоски HP и очки действия над жабами, превью прыжка. Читает показанное состояние и «экранную» модель анимации.
// Высота на виде сверху: то, что выше, рисуется сдвинутым вверх по экрану, крупнее и с видимым бортом.
(function () {
  var T = FB.T;
  var R = {};
  FB.R = R;

  var cv, ctx, dpr = 1, bg = null;
  var view = { s: 1, ox: 0, oy: 0, cw: 0, ch: 0 };
  R.view = view;

  R.init = function (canvas) { cv = canvas; ctx = cv.getContext('2d'); };
  R.resize = function (topPx, botPx) {
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var w = cv.clientWidth, h = cv.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    view.cw = w; view.ch = h;
    var availH = h - topPx - botPx;
    view.s = Math.min(w / T.W, availH / T.H);
    view.ox = (w - T.W * view.s) / 2;
    view.oy = topPx + (availH - T.H * view.s) / 2;
    bg = null;
  };
  R.toWorld = function (px, py) { return { x: (px - view.ox) / view.s, y: (py - view.oy) / view.s }; };
  R.toScreen = function (x, y) { return { x: view.ox + x * view.s, y: view.oy + y * view.s }; };

  function ell(c, x, y, rx, ry, rot) { c.beginPath(); c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, Math.PI * 2); }
  function hash(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  R.roundRect = rr;

  // ---------- механические жабы (§1) ----------
  var PAL = {
    ram:     { body: '#7a7d80', dark: '#3f4245', trim: '#c9a24a', skin: '#a8a37a', eye: '#ffb31a' },
    spur:    { body: '#a7afb6', dark: '#5c646b', trim: '#c9a24a', skin: '#7f9a48', eye: '#ffd24a' },
    harpoon: { body: '#8e8a52', dark: '#4e4a24', trim: '#d4ab52', skin: '#8fa04a', eye: '#ff3b2e' },
    bellows: { body: '#9c8f6a', dark: '#5b5036', trim: '#c08850', skin: '#b5b04a', eye: '#ffd24a' },
    spring:  { body: '#2f5f9e', dark: '#1b3560', trim: '#d6ad55', skin: '#7f9a48', eye: '#ffe37a' },
    aegis:   { body: '#2d4f98', dark: '#172a57', trim: '#e2b955', skin: '#7f9a48', eye: '#ffd24a' },
    // Elements: отсюда берутся отделка и глаза; цвет корпуса задаёт сторона (SIDEBODY)
    fire:    { body: '#c0503a', dark: '#5c2018', trim: '#e2b955', skin: '#c98a4a', eye: '#ffd24a' },
    water:   { body: '#3273bd', dark: '#1b3560', trim: '#d6ad55', skin: '#7f9a48', eye: '#ffe37a' },
    acid:    { body: '#6f9c3a', dark: '#334d18', trim: '#c9a24a', skin: '#b5b04a', eye: '#ffd24a' }
  };
  R.PAL = PAL;
  // Корпус и голова — цвет стороны: синяя жаба твоя, красная чужая. Элемент показывает кружок на панцире.
  var SIDEBODY = [{ body: '#2f74d0', dark: '#183a7c' }, { body: '#dc4a3e', dark: '#7c2019' }];
  var OUT = '#1a1510';

  function rivets(c, pts, r) { c.fillStyle = '#e8d08a'; pts.forEach(function (p) { ell(c, p[0], p[1], r, r); c.fill(); }); }

  // Жаба вида сверху, вперёд = -y, радиус r
  function mechFrog(c, kind, r, t, o) {
    var p = PAL[kind], lw = Math.max(1.2, r * 0.09), sb = SIDEBODY[o.side];
    if (sb) p = { body: sb.body, dark: sb.dark, trim: p.trim, skin: p.skin, eye: p.eye };
    kind = (FB.FROGS[kind] && FB.FROGS[kind].shape) || kind; // дальше kind — модель
    c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = OUT; c.lineWidth = lw;
    var spring = kind === 'spring', heavy = kind === 'ram' || kind === 'aegis' || kind === 'bellows';
    // лапы: шарниры и стопы
    for (var sg = -1; sg <= 1; sg += 2) {
      var lk = spring ? 1.35 : (heavy ? 0.9 : 1.1);
      c.fillStyle = p.dark;
      ell(c, sg * r * 0.9, r * 0.5, r * 0.26 * lk, r * 0.55 * lk, sg * -0.55); c.fill(); c.stroke();
      if (spring) { // пружины вместо сухожилий
        c.strokeStyle = '#d9c27a'; c.lineWidth = lw * 0.8;
        for (var k = 0; k < 4; k++) { c.beginPath(); c.ellipse(sg * r * (0.98 + k * 0.08), r * (0.62 + k * 0.14), r * 0.18, r * 0.06, sg * 0.6, 0, Math.PI * 2); c.stroke(); }
        c.strokeStyle = OUT; c.lineWidth = lw;
      }
      c.fillStyle = p.trim; ell(c, sg * r * 1.08, r * 1.05 * lk, r * 0.26, r * 0.13, sg * 0.3); c.fill(); c.stroke();
      c.fillStyle = p.dark; ell(c, sg * r * 0.8, -r * 0.48, r * 0.15, r * 0.32, sg * 0.6); c.fill(); c.stroke();
      c.fillStyle = p.trim; ell(c, sg * r * 0.95, -r * 0.75, r * 0.13, r * 0.09); c.fill(); c.stroke();
    }
    // боковые меха Bellows
    if (kind === 'bellows') for (sg = -1; sg <= 1; sg += 2) {
      var tg = c.createLinearGradient(sg * r * 0.9, 0, sg * r * 1.35, 0); tg.addColorStop(0, '#d2804a'); tg.addColorStop(1, '#7a3f1e');
      c.fillStyle = tg; rr(c, sg > 0 ? r * 0.82 : -r * 1.36, -r * 0.35, r * 0.54, r * 0.95, r * 0.22); c.fill(); c.stroke();
      c.strokeStyle = '#3b210f'; c.lineWidth = lw * 0.6;
      for (var b = 0; b < 3; b++) { c.beginPath(); c.moveTo(sg > 0 ? r * 0.86 : -r * 1.32, -r * 0.15 + b * r * 0.28); c.lineTo(sg > 0 ? r * 1.32 : -r * 0.86, -r * 0.15 + b * r * 0.28); c.stroke(); }
      c.strokeStyle = OUT; c.lineWidth = lw;
    }
    // корпус
    var bw = heavy ? 1.12 : (spring ? 0.86 : 1), bh = heavy ? 1.1 : 1.02;
    var g = c.createRadialGradient(-r * 0.35, -r * 0.3, r * 0.15, 0, 0, r * 1.25);
    g.addColorStop(0, '#f1e4b8'); g.addColorStop(0.18, p.body); g.addColorStop(1, p.dark);
    c.fillStyle = g; ell(c, 0, r * 0.08, r * bw, r * bh); c.fill(); c.stroke();
    // пластины и заклёпки
    c.strokeStyle = 'rgba(20,15,10,0.55)'; c.lineWidth = lw * 0.6;
    c.beginPath(); c.moveTo(-r * bw * 0.85, r * 0.05); c.quadraticCurveTo(0, r * 0.25, r * bw * 0.85, r * 0.05); c.stroke();
    c.beginPath(); c.moveTo(0, -r * 0.5); c.lineTo(0, r * 1.05); c.stroke();
    rivets(c, [[-r * 0.6, r * 0.55], [r * 0.6, r * 0.55], [-r * 0.75, -r * 0.1], [r * 0.75, -r * 0.1], [0, r * 0.95]], r * 0.05);
    // приметы
    if (kind === 'aegis') { // щит-площадка
      c.strokeStyle = OUT; c.lineWidth = lw;
      c.beginPath();
      for (var q = 0; q < 8; q++) { var a = q / 8 * Math.PI * 2 + Math.PI / 8; c.lineTo(Math.cos(a) * r * 0.82, r * 0.25 + Math.sin(a) * r * 0.72); }
      c.closePath();
      var sgd = c.createLinearGradient(0, -r * 0.4, 0, r); sgd.addColorStop(0, '#3a63b8'); sgd.addColorStop(1, '#1d3570');
      c.fillStyle = sgd; c.fill(); c.strokeStyle = p.trim; c.lineWidth = lw * 1.8; c.stroke(); c.strokeStyle = OUT; c.lineWidth = lw * 0.6; c.stroke();
      c.fillStyle = '#e8c86a'; c.beginPath(); c.moveTo(-r * 0.25, r * 0.4); c.lineTo(-r * 0.25, r * 0.15); c.lineTo(-r * 0.12, r * 0.27); c.lineTo(0, r * 0.1); c.lineTo(r * 0.12, r * 0.27); c.lineTo(r * 0.25, r * 0.15); c.lineTo(r * 0.25, r * 0.4); c.closePath(); c.fill();
    }
    if (kind === 'spur') { // шпоры
      c.fillStyle = '#d7dde2'; c.strokeStyle = OUT; c.lineWidth = lw * 0.8;
      for (sg = -1; sg <= 1; sg += 2) for (var sp = 0; sp < 3; sp++) {
        var sy = -r * 0.2 + sp * r * 0.38, sx = sg * r * 0.98;
        c.beginPath(); c.moveTo(sx, sy - r * 0.12); c.lineTo(sx + sg * r * 0.38, sy); c.lineTo(sx, sy + r * 0.12); c.closePath(); c.fill(); c.stroke();
      }
    }
    // кружок на панцире — цвет элемента жабы, всегда в полную силу; у заряженной он ещё и светится
    var E = FB.ELEMENTS[o.el];
    if (E) {
      var on = !!o.charged && !o.dead, cx = 0, cy = r * 0.46, cr = r * 0.4 * (on ? 1 + 0.1 * Math.sin((t || 0) * 7) : 1); // у заряженной кружок пульсирует
      if (on) { var cg = c.createRadialGradient(cx, cy, cr * 1.1, cx, cy, cr * 1.9); cg.addColorStop(0, 'rgba(' + E.glow + ',0.85)'); cg.addColorStop(1, 'rgba(' + E.glow + ',0)'); c.fillStyle = cg; ell(c, cx, cy, cr * 1.9, cr * 1.9); c.fill(); } // только ореол вокруг кружка: корпус остаётся цвета стороны
      c.strokeStyle = OUT; c.lineWidth = lw;
      c.fillStyle = p.trim; ell(c, cx, cy, cr * 1.28, cr * 1.28); c.fill(); c.stroke();
      c.fillStyle = '#17110b'; ell(c, cx, cy, cr, cr); c.fill();
      if (on) { var kg = c.createRadialGradient(cx, cy, 0, cx, cy, cr * 0.88); kg.addColorStop(0, '#fff'); kg.addColorStop(0.45, E.color); kg.addColorStop(1, E.color); c.fillStyle = kg; }
      else c.fillStyle = E.color;
      ell(c, cx, cy, cr * 0.86, cr * 0.86); c.fill();
      c.fillStyle = 'rgba(255,255,255,' + (on ? 0.9 : 0.5) + ')'; ell(c, cx - cr * 0.3, cy - cr * 0.34, cr * 0.24, cr * 0.18); c.fill();
    }
    // голова
    c.strokeStyle = OUT; c.lineWidth = lw;
    var hg = c.createRadialGradient(-r * 0.2, -r * 0.8, r * 0.1, 0, -r * 0.6, r * 0.8);
    hg.addColorStop(0, '#f1e4b8'); hg.addColorStop(0.3, p.body); hg.addColorStop(1, p.dark);
    c.fillStyle = hg; ell(c, 0, -r * 0.62, r * 0.68 * (heavy ? 1.1 : 1), r * 0.5); c.fill(); c.stroke();
    if (kind === 'ram') { // рога-тараны
      c.strokeStyle = p.trim; c.lineWidth = r * 0.2;
      for (sg = -1; sg <= 1; sg += 2) { c.beginPath(); c.arc(sg * r * 0.72, -r * 0.62, r * 0.32, sg > 0 ? -Math.PI * 0.9 : -Math.PI * 0.1, sg > 0 ? Math.PI * 0.6 : Math.PI * 1.4, sg < 0); c.stroke(); }
      c.strokeStyle = OUT; c.lineWidth = lw;
    }
    if (kind === 'harpoon' && !o.noTongue) { // язык-гарпун
      c.strokeStyle = '#c9cfd4'; c.lineWidth = r * 0.14;
      c.beginPath(); c.moveTo(0, -r * 1.0); c.lineTo(0, -r * 1.75); c.stroke();
      c.strokeStyle = OUT; c.lineWidth = lw * 0.8;
      c.beginPath(); c.arc(r * 0.12, -r * 1.78, r * 0.18, Math.PI * 0.6, Math.PI * 2.1); c.stroke();
    }
    // глаза
    var eyeR = r * (spring ? 0.27 : 0.22);
    for (sg = -1; sg <= 1; sg += 2) {
      var ex = sg * r * 0.36, ey = -r * 0.78;
      c.fillStyle = p.trim; ell(c, ex, ey, eyeR * 1.3, eyeR * 1.3); c.fill(); c.stroke();
      if (o.dead) { c.strokeStyle = OUT; c.lineWidth = lw * 1.2; c.beginPath(); c.moveTo(ex - eyeR * 0.6, ey - eyeR * 0.6); c.lineTo(ex + eyeR * 0.6, ey + eyeR * 0.6); c.moveTo(ex + eyeR * 0.6, ey - eyeR * 0.6); c.lineTo(ex - eyeR * 0.6, ey + eyeR * 0.6); c.stroke(); c.lineWidth = lw; continue; }
      var eg = c.createRadialGradient(ex - eyeR * 0.3, ey - eyeR * 0.3, 1, ex, ey, eyeR);
      eg.addColorStop(0, '#fff8d0'); eg.addColorStop(1, p.eye);
      c.fillStyle = eg; ell(c, ex, ey, eyeR, eyeR); c.fill(); c.stroke();
      c.fillStyle = '#120c08'; ell(c, ex, ey, eyeR * 0.36, eyeR * 0.5); c.fill();
      c.fillStyle = '#fff'; ell(c, ex - eyeR * 0.3, ey - eyeR * 0.35, eyeR * 0.2, eyeR * 0.2); c.fill();
    }
    if (kind === 'spur') { // забрало
      c.fillStyle = '#c9d0d6'; rr(c, -r * 0.42, -r * 1.06, r * 0.84, r * 0.36, r * 0.12); c.fill(); c.stroke();
      c.strokeStyle = '#3b4247'; c.lineWidth = lw * 0.7;
      for (var v = -2; v <= 2; v++) { c.beginPath(); c.moveTo(v * r * 0.13, -r * 1.02); c.lineTo(v * r * 0.13, -r * 0.74); c.stroke(); }
    }
  }

  R.drawFrog = function (c, kind, x, y, r, facing, o) {
    o = o || {};
    c.save(); c.translate(x, y); c.rotate(facing + (o.wobble || 0));
    var sc = o.scale || 1; c.scale(sc, sc);
    if (o.dead) { c.globalAlpha = 0.85; c.filter = 'grayscale(0.8) brightness(0.7)'; }
    mechFrog(c, kind, r, o.t || 0, o);
    c.restore();
  };

  // Портрет для экрана команды и результата
  R.portrait = function (canvas, kind, side) {
    var c = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    c.clearRect(0, 0, w, h);
    var r = Math.min(w, h) * 0.27;
    c.fillStyle = 'rgba(0,0,0,0.3)'; ell(c, w / 2, h * 0.62 + r * 0.2, r * 1.4, r * 0.55); c.fill();
    R.drawFrog(c, kind, w / 2, h * 0.55, r, 0, { el: FB.FROGS[kind].el, charged: true, side: side || 0 });
  };

  // ---------- арена (§5) ----------
  function buildBg() {
    bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height;
    var c = bg.getContext('2d'); c.scale(dpr, dpr);
    var w = view.cw, h = view.ch, s = view.s;
    // окружение: тёмная кладка трибун
    var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#2a1f17'); g.addColorStop(1, '#1c140e');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (var i = 0; i < 160; i++) { c.fillStyle = 'rgba(' + (60 + hash(i) * 40 | 0) + ',' + (45 + hash(i + 1) * 30 | 0) + ',30,0.5)'; c.fillRect(hash(i + 2) * w, hash(i + 3) * h, 18 + hash(i + 4) * 22, 8 + hash(i + 5) * 6); }
    var L = view.ox, Tp = view.oy, W = T.W * s, H = T.H * s;
    // стена-кольцо
    c.fillStyle = '#4b3b2c'; rr(c, L - 10 * s, Tp - 10 * s, W + 20 * s, H + 20 * s, 26 * s); c.fill();
    c.strokeStyle = '#2a1f15'; c.lineWidth = 3; c.stroke();
    // пол: каменные плиты
    c.save(); rr(c, L, Tp, W, H, 20 * s); c.clip();
    c.fillStyle = '#8b7357'; c.fillRect(L, Tp, W, H);
    var tile = 34 * s;
    for (var yy = 0, row = 0; yy < H + tile; yy += tile * 0.8, row++) {
      for (var xx = -(row % 2) * tile / 2; xx < W + tile; xx += tile) {
        var id = row * 31 + Math.round(xx / tile), sh = 0.85 + hash(id) * 0.3;
        c.fillStyle = 'rgb(' + (139 * sh | 0) + ',' + (115 * sh | 0) + ',' + (87 * sh | 0) + ')';
        rr(c, L + xx + 1.5, Tp + yy + 1.5, tile - 3, tile * 0.8 - 3, 3 * s); c.fill();
        if (hash(id + 9) > 0.8) { c.strokeStyle = 'rgba(40,28,18,0.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(L + xx + tile * 0.2, Tp + yy + tile * 0.2); c.lineTo(L + xx + tile * 0.6, Tp + yy + tile * 0.45); c.stroke(); }
      }
    }
    c.restore();
    // факелы по краям (флажки команд убраны — на арене только то, что нужно для игры)
    R._torches = [[L - 4 * s, Tp + H * 0.25], [L + W + 4 * s, Tp + H * 0.25], [L - 4 * s, Tp + H * 0.75], [L + W + 4 * s, Tp + H * 0.75], [L + 14 * s, Tp - 4 * s], [L + W - 14 * s, Tp - 4 * s], [L + 14 * s, Tp + H + 4 * s], [L + W - 14 * s, Tp + H + 4 * s]];
    R._torches.forEach(function (p) { c.fillStyle = '#2b1f14'; ell(c, p[0], p[1], 7 * s, 7 * s); c.fill(); c.strokeStyle = '#6b5236'; c.lineWidth = 2; c.stroke(); });
  }

  function drawTorches(c, t) {
    (R._torches || []).forEach(function (p, i) {
      var f = 0.8 + 0.2 * Math.sin(t * 9 + i * 1.7), s = view.s;
      var g = c.createRadialGradient(p[0], p[1], 1, p[0], p[1], 40 * s * f); g.addColorStop(0, 'rgba(255,190,90,0.55)'); g.addColorStop(1, 'rgba(255,140,40,0)');
      c.fillStyle = g; ell(c, p[0], p[1], 40 * s * f, 40 * s * f); c.fill();
      c.fillStyle = '#ffd36a'; ell(c, p[0], p[1] - 3 * s, 3.5 * s * f, 6 * s * f); c.fill();
      c.fillStyle = '#ff7a2a'; ell(c, p[0], p[1] - 1 * s, 2.5 * s, 3.5 * s * f); c.fill();
    });
  }


  // ---------- возвышенность (§5) ----------
  // Верхняя площадка сдвинута вверх по экрану на platH, под ней виден борт, вокруг — тень.
  function platLift() { return T.platH * view.s; }
  R.platLift = platLift;
  function drawPlat(c, p) {
    var P = R.toScreen(p.x, p.y), r = p.r * view.s, h = platLift(), s = view.s;
    c.fillStyle = 'rgba(0,0,0,0.4)'; ell(c, P.x + 6 * s, P.y + 9 * s, r * 1.04, r * 1.02); c.fill();
    // борт
    var wg = c.createLinearGradient(0, P.y - h, 0, P.y + r); wg.addColorStop(0, '#6e5d49'); wg.addColorStop(1, '#33291f');
    c.fillStyle = wg; c.strokeStyle = '#1f1811'; c.lineWidth = 2;
    c.beginPath(); c.arc(P.x, P.y, r, 0, Math.PI); c.lineTo(P.x - r, P.y - h); c.arc(P.x, P.y - h, r, Math.PI, Math.PI * 2); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(20,14,9,0.55)'; c.lineWidth = 1.5;
    for (var i = 1; i < 8; i++) { var a = i / 8 * Math.PI, x = P.x + Math.cos(a) * r, y = P.y - h + Math.sin(a) * r; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h); c.stroke(); }
    // площадка: светлее пола
    var tg = c.createRadialGradient(P.x - r * 0.3, P.y - h - r * 0.3, r * 0.1, P.x, P.y - h, r);
    tg.addColorStop(0, '#cdb793'); tg.addColorStop(1, '#a58d6c');
    c.fillStyle = tg; ell(c, P.x, P.y - h, r, r); c.fill();
    c.strokeStyle = '#ecdcb8'; c.lineWidth = 2.5; c.stroke();
    c.strokeStyle = 'rgba(70,52,34,0.45)'; c.lineWidth = 1.5; ell(c, P.x, P.y - h, r * 0.72, r * 0.72); c.stroke();
    for (var k = 0; k < 6; k++) { var b = k / 6 * Math.PI * 2 + p.id; c.beginPath(); c.moveTo(P.x + Math.cos(b) * r * 0.72, P.y - h + Math.sin(b) * r * 0.72); c.lineTo(P.x + Math.cos(b) * r * 0.97, P.y - h + Math.sin(b) * r * 0.97); c.stroke(); }
  }

  // ---------- объекты (§5): колонна-укрытие, бочка с элементом ----------
  function drawObject(c, o, t, pass) {
    var P = R.toScreen(o.x, o.y), r = o.r * view.s, s = view.s;
    if (o.state === 'destroyed') {
      if (pass !== 'base') return;
      for (var i = 0; i < 6; i++) { var a = i * 1.1 + o.id; c.fillStyle = o.kind === 'barrel' ? '#6b4423' : '#8a8279'; ell(c, P.x + Math.cos(a) * r * 0.7, P.y + Math.sin(a) * r * 0.6, r * 0.28, r * 0.2, a); c.fill(); }
      return;
    }
    var h = o.kind === 'pillar' ? 38 * s : 15 * s;
    if (pass === 'base') { c.fillStyle = 'rgba(0,0,0,0.35)'; ell(c, P.x + 4 * s, P.y + 4 * s, r * 1.1, r * 0.8); c.fill(); return; }
    var top = P.y - h;
    if (o.kind === 'pillar') {
      var g = c.createLinearGradient(P.x - r, 0, P.x + r, 0); g.addColorStop(0, '#6f675d'); g.addColorStop(0.45, '#c2b8a8'); g.addColorStop(1, '#5e574e');
      c.fillStyle = g; c.fillRect(P.x - r, top, r * 2, h); c.strokeStyle = '#2d2924'; c.lineWidth = 1.5; c.strokeRect(P.x - r, top, r * 2, h);
      ell(c, P.x, P.y, r, r * 0.45); c.fill(); c.stroke();
      c.fillStyle = '#d6ccbc'; ell(c, P.x, top, r * 1.12, r * 0.5); c.fill(); c.stroke();
      if (o.state === 'cracked') {
        c.strokeStyle = 'rgba(20,12,6,0.95)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(P.x - r * 0.5, top + 2); c.lineTo(P.x - r * 0.1, top + h * 0.4); c.lineTo(P.x - r * 0.4, top + h * 0.7); c.lineTo(P.x, P.y); c.stroke();
        c.beginPath(); c.moveTo(P.x + r * 0.4, top + h * 0.2); c.lineTo(P.x + r * 0.1, top + h * 0.55); c.stroke();
      }
    } else { // бочка: цвет содержимого и значок = элемент
      var E = FB.ELEMENTS[o.el];
      c.fillStyle = 'rgba(' + E.glow + ',' + (0.22 + 0.1 * Math.sin(t * 3 + o.id)) + ')'; ell(c, P.x, P.y - h * 0.5, r * 2.1, r * 1.9); c.fill();
      c.fillStyle = '#7a4c25'; c.fillRect(P.x - r, top, r * 2, h); ell(c, P.x, P.y, r, r * 0.45); c.fill();
      c.strokeStyle = '#33333a'; c.lineWidth = 2; c.beginPath(); c.moveTo(P.x - r, top + h * 0.4); c.lineTo(P.x + r, top + h * 0.4); c.moveTo(P.x - r, top + h * 0.8); c.lineTo(P.x + r, top + h * 0.8); c.stroke();
      c.fillStyle = '#9a6634'; ell(c, P.x, top, r, r * 0.5); c.fill(); c.strokeStyle = '#2a170a'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = E.color; ell(c, P.x, top, r * 0.74, r * 0.36); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.6)'; ell(c, P.x - r * 0.25, top - r * 0.08, r * 0.2, r * 0.08); c.fill();
      c.font = Math.round(r * 1.05) + 'px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(E.icon, P.x, top - r * 1.05);
    }
  }

  // ---------- лужи элементов (§3) ----------
  var ZCOL = { fire: '255,110,40', water: '80,160,255', acid: '120,220,60' };
  var SIDECOL = ['90,170,255', '255,90,80'];
  var healEl = null; // элемент жабы игрока, чей сейчас ход, если она ранена: лужи этого элемента её вылечат
  function plus(c, x, y, s, col) {
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(10,30,12,0.7)'; c.lineWidth = s * 0.62 + 2.5;
    c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke();
    c.strokeStyle = col; c.lineWidth = s * 0.62;
    c.beginPath(); c.moveTo(x - s, y); c.lineTo(x + s, y); c.moveTo(x, y - s); c.lineTo(x, y + s); c.stroke();
    c.lineCap = 'butt';
  }
  R.plus = plus;
  function drawZone(c, z, t, lift) {
    var P = R.toScreen(z.x, z.y), r = z.r * view.s, col = ZCOL[z.type], a = Math.min(1, z.turns / 2 + 0.3);
    P.y -= lift || 0;
    var g = c.createRadialGradient(P.x, P.y, r * 0.1, P.x, P.y, r);
    g.addColorStop(0, 'rgba(' + col + ',' + (0.55 * a) + ')'); g.addColorStop(0.75, 'rgba(' + col + ',' + (0.38 * a) + ')'); g.addColorStop(1, 'rgba(' + col + ',0)');
    c.fillStyle = g; ell(c, P.x, P.y, r, r); c.fill();
    c.strokeStyle = 'rgba(' + col + ',' + (0.8 * a) + ')'; c.lineWidth = 2; ell(c, P.x, P.y, r * 0.95, r * 0.95); c.stroke();
    // чья лужа: пунктир цвета команды — она вредит только врагам хозяина
    if (z.side === 0 || z.side === 1) { c.strokeStyle = 'rgba(' + SIDECOL[z.side] + ',' + (0.85 * a) + ')'; c.lineWidth = 1.5; c.setLineDash([5, 6]); c.beginPath(); c.arc(P.x, P.y, r * 0.86, t * 0.3, t * 0.3 + Math.PI * 2); c.stroke(); c.setLineDash([]); }
    var n = 7;
    for (var k = 0; k < n; k++) {
      var ph = (t * (z.type === 'fire' ? 1.6 : 0.6) + k / n + z.id * 0.37) % 1, ang = k * 2.39 + z.id;
      var px = P.x + Math.cos(ang) * r * 0.6 * hash(k + z.id), py = P.y + Math.sin(ang) * r * 0.55 * hash(k + 3 + z.id);
      if (z.type === 'fire') { c.fillStyle = 'rgba(255,' + (200 - ph * 120 | 0) + ',60,' + (a * (1 - ph)) + ')'; ell(c, px, py - ph * 16 * view.s, 3 + 3 * (1 - ph), 5 + 4 * (1 - ph)); c.fill(); }
      else if (z.type === 'water') { c.strokeStyle = 'rgba(220,240,255,' + (0.7 * a * (1 - ph)) + ')'; c.lineWidth = 1.5; ell(c, px, py, 3 + ph * 9, 2 + ph * 5); c.stroke(); }
      else { c.strokeStyle = 'rgba(210,255,170,' + (a * (1 - ph)) + ')'; c.lineWidth = 1.4; ell(c, px, py - ph * 6, 2 + ph * 4, 2 + ph * 4); c.stroke(); }
    }
    if (z.type === healEl) for (var q = 0; q < 3; q++) { // эта лужа вылечит: над ней всплывают зелёные плюсы
      var hp = (t * 0.45 + q / 3 + z.id * 0.21) % 1, fade = Math.sin(hp * Math.PI);
      plus(c, P.x + (q - 1) * r * 0.45, P.y + r * 0.25 - hp * r * 0.8, (4 + 2 * fade) * view.s, 'rgba(110,255,130,' + (0.95 * fade * a) + ')');
    }
  }
  R.ZCOL = ZCOL;

  // ---------- кадр ----------
  R.frame = function (scene) {
    if (!cv.width || !cv.height) return;
    if (!bg) buildBg();
    var s = scene.state, t = scene.t, sc = view.s;
    healEl = scene.healEl || null;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (scene.shake > 0) ctx.translate((Math.random() - 0.5) * scene.shake, (Math.random() - 0.5) * scene.shake);
    drawTorches(ctx, t);
    if (!s) return;
    var h = platLift();

    // лужи на полу → тени объектов → возвышенности → лужи на возвышенностях (только в пределах площадки)
    s.zones.forEach(function (z) { if (z.plat < 0) drawZone(ctx, z, t, 0); });
    s.objects.forEach(function (o) { drawObject(ctx, o, t, 'base'); });
    s.plats.forEach(function (p) {
      drawPlat(ctx, p);
      var zs = s.zones.filter(function (z) { return z.plat === p.id; });
      if (!zs.length) return;
      var P = R.toScreen(p.x, p.y);
      ctx.save(); ctx.beginPath(); ctx.arc(P.x, P.y - h, p.r * sc - 2, 0, Math.PI * 2); ctx.clip();
      zs.forEach(function (z) { drawZone(ctx, z, t, h); });
      ctx.restore();
    });
    if (scene.fxUnder) scene.fxUnder(ctx);

    // объекты и жабы по глубине (y), летящие — сверху
    var items = [];
    s.objects.forEach(function (o) { items.push({ y: o.y, z: 0, o: o }); });
    s.frogs.forEach(function (f) { var d = scene.disp[f.id]; items.push({ y: d.y, z: d.z || 0, f: f }); });
    items.sort(function (a, b) { return (a.z > 1) - (b.z > 1) || a.y - b.y; });
    items.forEach(function (it) {
      if (it.o) { drawObject(ctx, it.o, t, 'top'); return; }
      var f = it.f, d = scene.disp[f.id], P = R.toScreen(d.x, d.y), r = f.r * sc, z = (d.z || 0) * sc, dead = !d.alive, lvl = d.lvl || 0;
      var gy = P.y - lvl * h; // «земля» под жабой: пол или площадка
      // жаба, чья сейчас очередь: под ней яркое пятно. Цвет как у точек действий: золото — твоя, красный — чужая
      var act = scene.selected === f.id && !dead && z < 1, hc = f.side === 0 ? '255,214,90' : '255,96,80';
      if (act) {
        var pa = 0.5 + 0.5 * Math.sin(t * 4), hr = r * (2.5 + 0.15 * pa);
        ctx.save(); ctx.translate(P.x, gy + r * 0.15); ctx.scale(1, 0.7);
        var hg = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, hr);
        hg.addColorStop(0, 'rgba(' + hc + ',' + (0.8 + 0.15 * pa) + ')'); hg.addColorStop(0.55, 'rgba(' + hc + ',' + (0.38 + 0.12 * pa) + ')'); hg.addColorStop(1, 'rgba(' + hc + ',0)');
        ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      // тень и кольцо команды
      if (z > 0.5) { ctx.fillStyle = 'rgba(0,0,0,' + Math.max(0.12, 0.4 - z / 300) + ')'; ell(ctx, P.x, gy, r * (1.1 - Math.min(0.5, z / 200)), r * (0.7 - Math.min(0.35, z / 220))); ctx.fill(); }
      else if (!dead) {
        var col = SIDECOL[f.side];
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ell(ctx, P.x + 2, gy + 4, r * 1.1, r * 0.75); ctx.fill();
        ctx.strokeStyle = 'rgba(' + col + ',0.95)'; ctx.lineWidth = 3; ell(ctx, P.x, gy + r * 0.15, r * 1.35, r * 0.95); ctx.stroke();
        ctx.fillStyle = 'rgba(' + col + ',0.18)'; ctx.fill();
      }
      // заряжена: пульсирующее свечение цвета элемента
      if (f.charged && !dead) {
        var E = FB.ELEMENTS[f.el], pu = 0.5 + 0.5 * Math.sin(t * 6 + f.id);
        var ag = ctx.createRadialGradient(P.x, gy - z * 0.9, r * 0.4, P.x, gy - z * 0.9, r * (2.0 + 0.25 * pu));
        ag.addColorStop(0, 'rgba(' + E.glow + ',0.65)'); ag.addColorStop(1, 'rgba(' + E.glow + ',0)');
        ctx.fillStyle = ag; ell(ctx, P.x, gy - z * 0.9, r * 2.3, r * 2.3); ctx.fill();
        ctx.strokeStyle = 'rgba(' + E.glow + ',' + (0.6 + 0.4 * pu) + ')'; ctx.lineWidth = 2.5; ell(ctx, P.x, gy - z * 0.9, r * (1.45 + 0.12 * pu), r * (1.45 + 0.12 * pu)); ctx.stroke();
      }
      // и два кольца: сплошное яркое и вращающийся пунктир снаружи
      if (act) {
        var cy = gy + r * 0.15;
        ctx.strokeStyle = 'rgba(20,12,6,0.55)'; ctx.lineWidth = 6.5; ell(ctx, P.x, cy, r * 1.72, r * 1.2); ctx.stroke();
        ctx.strokeStyle = 'rgba(' + hc + ',1)'; ctx.lineWidth = 4; ell(ctx, P.x, cy, r * 1.72, r * 1.2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.5; ctx.setLineDash([9, 7]);
        ctx.beginPath(); ctx.ellipse(P.x, cy, r * 2.12, r * 1.48, 0, t * 0.8, t * 0.8 + Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      }
      // выше = ближе к камере = крупнее
      // d.grow и d.spin — отлёт от удара: в верхней точке жаба заметно крупнее и делает оборот
      var scale = (1 + z / (150 * sc)) * (1 + 0.14 * lvl) * (1 + (d.squash || 0)) * (1 + (d.grow || 0));
      R.drawFrog(ctx, f.kind, P.x, gy - z * 0.9, r, d.facing, { dead: dead, t: t + f.id, scale: scale, wobble: (d.wob || 0) + (d.spin || 0), el: f.el, charged: f.charged, side: f.side });
      if (d.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + d.flash * 0.6 + ')'; ell(ctx, P.x, gy - z * 0.9, r * 1.15 * scale, r * 1.15 * scale); ctx.fill(); }
      if (f.charged && !dead) { // заряд видно и поверх подсветки хода: вокруг жабы кружат три огонька цвета элемента
        var Ec = FB.ELEMENTS[f.el], fy = gy - z * 0.9, orr = r * 0.5;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (var q = 0; q < 3; q++) {
          var oa = t * 3.2 + q * Math.PI * 2 / 3 + f.id, ox = P.x + Math.cos(oa) * r * 1.5 * scale, oy = fy + Math.sin(oa) * r * 1.1 * scale;
          var og = ctx.createRadialGradient(ox, oy, 0, ox, oy, orr);
          og.addColorStop(0, 'rgba(255,255,255,0.95)'); og.addColorStop(0.3, 'rgba(' + Ec.glow + ',0.95)'); og.addColorStop(1, 'rgba(' + Ec.glow + ',0)');
          ctx.fillStyle = og; ell(ctx, ox, oy, orr, orr); ctx.fill();
        }
        ctx.restore();
      }
      if (dead) { // пар из сломанной жабы
        for (var k = 0; k < 3; k++) { var ph = (t * 0.6 + k * 0.33 + f.id * 0.2) % 1; ctx.fillStyle = 'rgba(220,220,220,' + (0.45 * (1 - ph)) + ')'; ell(ctx, P.x + Math.sin(k * 2 + t) * 6, gy - ph * 30 * sc, 5 + ph * 8, 5 + ph * 8); ctx.fill(); }
      }
    });

    // поверх всего: HP, очки действия, метки
    // полоски соседних жаб не должны слипаться: верхнюю из пары поднимаем
    var tops = [];
    s.frogs.forEach(function (f) { var d = scene.disp[f.id]; if (d && d.alive) tops.push({ f: f, d: d, T: frogTop(f, d), dy: 0 }); });
    tops.sort(function (a, b) { return b.T.y - a.T.y; });
    for (var i = 1; i < tops.length; i++) for (var j = 0; j < i; j++) {
      var A = tops[i], B = tops[j];
      if (Math.abs(A.T.x - B.T.x) < 60 && Math.abs((A.T.y + A.dy) - (B.T.y + B.dy)) < 26) A.dy = B.T.y + B.dy - 26 - A.T.y;
    }
    tops.forEach(function (o) { drawOverlay(ctx, s, o.f, o.d, o.dy); });

    // выбранная жаба сидит в луже другого элемента: круг показывает, что накроет реакция, если нажать CHARGE
    if (scene.chargeHint && !scene.aim) {
      var ch = scene.chargeHint, cf = s.frogs[ch.frog], cd = scene.disp[cf.id], CP = R.toScreen(cd.x, cd.y), cr = ch.r * sc;
      CP.y -= (cd.lvl || 0) * h;
      ctx.fillStyle = 'rgba(' + ch.color + ',0.12)'; ctx.strokeStyle = 'rgba(' + ch.color + ',' + (0.65 + 0.3 * Math.sin(t * 5)) + ')'; ctx.lineWidth = 3; ctx.setLineDash([9, 6]);
      ctx.beginPath(); ctx.arc(CP.x, CP.y, cr, t * 0.6, t * 0.6 + Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
      drawMoves(ctx, ch.moves, scene); // и куда реакция отнесёт врагов
    }

    if (scene.fxOver) scene.fxOver(ctx);
    if (scene.aim) drawAim(ctx, scene);
  };

  // Куда отнесёт жаб: жирная стрелка от жабы до места, где она окажется, и пунктирный круг на этом месте
  function drawMoves(c, moves, scene) {
    var sc = view.s, h = platLift(), S = FB.Sim, st = scene.state, t = scene.t;
    (moves || []).forEach(function (m) {
      var fr = st.frogs[m.id]; if (!fr) return;
      var A = R.toScreen(m.from.x, m.from.y), B = R.toScreen(m.to.x, m.to.y), r = fr.r * sc;
      if (S.platAt(st, m.from.x, m.from.y)) A.y -= h;
      if (S.platAt(st, m.to.x, m.to.y)) B.y -= h;
      var L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 6) return;
      var ang = Math.atan2(B.y - A.y, B.x - A.x), ux = Math.cos(ang), uy = Math.sin(ang), hd = 17, col = '255,236,130';
      // место, где жаба окажется
      c.fillStyle = 'rgba(' + col + ',0.16)'; c.strokeStyle = 'rgba(20,12,6,0.6)'; c.lineWidth = 5;
      c.beginPath(); c.arc(B.x, B.y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(' + col + ',0.95)'; c.lineWidth = 2.5; c.setLineDash([6, 5]);
      c.beginPath(); c.arc(B.x, B.y, r, t * 0.9, t * 0.9 + Math.PI * 2); c.stroke(); c.setLineDash([]);
      // стрелка: тёмный контур, поверх — яркая
      var E = { x: B.x - ux * hd * 0.8, y: B.y - uy * hd * 0.8 };
      var head = function () {
        c.beginPath(); c.moveTo(B.x, B.y);
        c.lineTo(B.x - Math.cos(ang - 0.5) * hd, B.y - Math.sin(ang - 0.5) * hd);
        c.lineTo(B.x - Math.cos(ang + 0.5) * hd, B.y - Math.sin(ang + 0.5) * hd); c.closePath();
      };
      // древко пунктирное, штрихи бегут к месту приземления; наконечник сплошной
      c.lineCap = 'round'; c.setLineDash([9, 13]); c.lineDashOffset = -((t * 46) % 22);
      c.strokeStyle = 'rgba(20,12,6,0.75)'; c.lineWidth = 9; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(E.x, E.y); c.stroke();
      c.strokeStyle = 'rgba(' + col + ',1)'; c.lineWidth = 5; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(E.x, E.y); c.stroke();
      c.setLineDash([]); c.lineDashOffset = 0;
      c.strokeStyle = 'rgba(20,12,6,0.75)'; c.lineJoin = 'round'; c.lineWidth = 4; head(); c.stroke();
      c.fillStyle = 'rgba(' + col + ',1)'; head(); c.fill();
      c.lineCap = 'butt'; c.lineJoin = 'miter';
    });
  }

  // Верх жабы на экране (над ним — полоска HP)
  function frogTop(f, d) {
    var sc = view.s, P = R.toScreen(d.x, d.y), lvl = d.lvl || 0;
    return { x: P.x, y: P.y - lvl * platLift() - (d.z || 0) * sc * 0.9 - f.r * sc * 1.5 * (1 + 0.14 * lvl) };
  }
  R.frogTop = frogTop;

  function badge(c, x, y, txt) {
    c.fillStyle = 'rgba(15,10,6,0.9)'; ell(c, x, y, 8.5, 8.5); c.fill();
    c.font = '11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(txt, x, y + 0.5);
  }

  // Над жабой: число и полоска HP, слева — метка элемента. Очки действия — в полосе над кнопками, не здесь.
  function drawOverlay(c, s, f, d, dy) {
    if (!d || !d.alive) return;
    var Tp = frogTop(f, d); Tp.y += dy || 0;
    var bw = Math.max(40, f.r * view.s * 2.1), bh = 7, x0 = Tp.x - bw / 2, y0 = Tp.y - bh - 9;
    c.fillStyle = 'rgba(15,10,6,0.92)'; rr(c, x0 - 1.5, y0 - 1.5, bw + 3, bh + 3, 3); c.fill();
    var frac = Math.max(0, Math.min(1, f.hp / f.maxHp));
    if (frac > 0) { c.fillStyle = f.side === 0 ? '#4a9bff' : '#ff5a4a'; rr(c, x0, y0, Math.max(3, bw * frac), bh, 2); c.fill(); }
    label(c, Tp.x, y0 - 8, String(f.hp), '#fff', 12);
    if (f.mark) badge(c, x0 - 11, y0 + bh / 2, FB.ELEMENTS[f.mark].icon);
    if (f.corroded) badge(c, x0 + bw + 11, y0 + bh / 2, '⚠');
  }

  // ---------- превью прыжка ----------
  function drawAim(c, scene) {
    var a = scene.aim, sc = view.s, f = scene.state.frogs[a.frog], d = scene.disp[f.id], h = platLift();
    var G = R.toScreen(d.x, d.y), F = { x: G.x, y: G.y - (d.lvl || 0) * h };
    if (a.finger) { // натяжение — пружина от жабы к пальцу
      var Fi = a.finger;
      c.strokeStyle = 'rgba(230,200,130,0.9)'; c.lineWidth = 3;
      var n = 10, dx = Fi.x - F.x, dy = Fi.y - F.y, L = Math.hypot(dx, dy), nx = -dy / (L || 1), ny = dx / (L || 1);
      c.beginPath(); c.moveTo(F.x, F.y);
      for (var i = 1; i <= n; i++) { var u = i / n, w = (i % 2 ? 1 : -1) * 6 * (1 - Math.abs(u - 0.5)); c.lineTo(F.x + dx * u + nx * w, F.y + dy * u + ny * w); }
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(Fi.x, Fi.y, 13, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#3aa6e8'; c.lineWidth = 4; c.stroke();
    }
    if (!a.valid) return;
    var pv = a.preview, t = scene.t;
    var end = R.toScreen(pv.land.x, pv.land.y); end.y -= (pv.landLvl || 0) * h;
    // дальность (с возвышенности — больше)
    c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1.5; c.beginPath(); c.arc(G.x, G.y, a.range * sc, 0, Math.PI * 2); c.stroke();
    // дуга
    var len = Math.hypot(end.x - F.x, end.y - F.y), H = FB.Sim.arcHeight(len / sc) * sc * 0.9, steps = Math.max(8, Math.round(len / 14));
    for (var k = 1; k <= steps; k++) {
      var u2 = k / steps, px = F.x + (end.x - F.x) * u2, py = F.y + (end.y - F.y) * u2 - Math.sin(Math.PI * u2) * H;
      c.fillStyle = 'rgba(' + (pv.charged ? pv.color : '140,210,255') + ',' + (0.5 + 0.5 * ((u2 + t * 1.5) % 1)) + ')'; c.beginPath(); c.arc(px, py, 3.2, 0, Math.PI * 2); c.fill();
    }
    // место приземления: у заряженной — круг лужи или реакции цветом элемента
    if (pv.areaR) {
      var lr = pv.areaR * sc;
      c.fillStyle = 'rgba(' + pv.color + ',0.2)'; c.strokeStyle = 'rgba(' + pv.color + ',0.95)'; c.lineWidth = 3; c.setLineDash([9, 6]);
      c.beginPath(); c.arc(end.x, end.y, lr, t * 0.6, t * 0.6 + Math.PI * 2); c.fill(); c.stroke(); c.setLineDash([]);
    }
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2; c.beginPath(); c.arc(end.x, end.y, f.r * sc, 0, Math.PI * 2); c.stroke();
    // стрелки: куда отнесёт каждую задетую жабу
    drawMoves(c, pv.moves, scene);
    // урон над целями — над их полоской HP
    (pv.hits || []).forEach(function (hh) {
      var tf = scene.state.frogs[hh.id], Tp = frogTop(tf, scene.disp[hh.id]);
      label(c, Tp.x, Tp.y - 40, '-' + hh.dmg + (hh.kill ? ' KO' : ''), FB.COL.damage, 17);
    });
    // лечение: приземлится в лужу своего элемента
    if (pv.heal) label(c, end.x, end.y - f.r * sc - 16, '+' + pv.heal, FB.COL.heal, 17);
    // название реакции или пометка у места приземления
    // подписи — под кругом приземления, чтобы не спорить с цифрами урона над жабами
    var ty = end.y + (pv.areaR ? pv.areaR * sc : f.r * sc) + 15;
    if (pv.title) { label(c, Math.max(70, Math.min(view.cw - 70, end.x)), ty, pv.title, pv.titleColor || '#fff', pv.react ? 19 : 14); ty += 19; }
    if (pv.note) label(c, end.x, ty, pv.note, '#ffe27a', 13);
  }
  function label(c, x, y, text, color, size) {
    c.font = '900 ' + (size || 15) + 'px Nunito, system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 4.5; c.strokeStyle = 'rgba(15,10,6,0.9)'; c.strokeText(text, x, y);
    c.fillStyle = color; c.fillText(text, x, y);
  }
  R.label = label;
})();
