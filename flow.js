// Page background: air flowing left to right past a cylinder.
// Potential flow around the cylinder, plus swirls shed alternately from its top and
// bottom edge (a vortex street). Streaks turn orange where the cylinder disturbs the air.
// The cylinder follows the mouse. With reduced motion, one still frame is drawn.
(function () {
  var canvas = document.getElementById('flow');
  var ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  var toggle = document.getElementById('flow-toggle');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  var U = 95;            // free-stream speed, px/s
  var TRAIL = 20;        // points kept per streak
  var SAMPLE = 0.045;    // seconds between trail points
  var SHED = 1.9;        // seconds between swirls

  var w = 0, h = 0, a = 46;
  var cyl = { x: 0, y: 0 };
  var mouse = null;
  var parts = [], swirls = [];
  var t = 0, sampleClock = 0, shedClock = 0, side = 1;
  var outline = 1;       // fades out once you scroll into the content
  var pace = 0.0167;     // smoothed frame time, s
  var running = false, paused = false, last = 0, frame = 0;

  // Undisturbed air is cool grey, disturbed air is the site's orange
  var COLORS = [];
  for (var i = 0; i < 12; i++) {
    var k = i / 11;
    COLORS.push('rgb(' + Math.round(132 + 123 * k) + ',' + Math.round(144 - 6 * k) + ',' + Math.round(162 - 86 * k) + ')');
  }

  function home() {
    var wide = w >= 900;
    return {
      x: w * (wide ? 0.75 : 0.72) + Math.sin(t * 0.31) * w * 0.02,
      y: h * (wide ? 0.47 : w >= 600 ? 0.46 : 0.57) + Math.sin(t * 0.47) * h * 0.035
    };
  }

  var vx = 0, vy = 0;
  function velocity(x, y) {
    var dx = x - cyl.x, dy = y - cyl.y;
    var r2 = Math.max(dx * dx + dy * dy, a * a);
    var q = (a * a) / (r2 * r2);
    vx = U * (1 - q * (dx * dx - dy * dy));
    vy = -U * q * 2 * dx * dy;
    for (var i = 0; i < swirls.length; i++) {
      var s = swirls[i];
      var sx = x - s.x, sy = y - s.y;
      var f = s.g / (sx * sx + sy * sy + s.core * s.core);
      vx -= f * sy;
      vy += f * sx;
    }
  }

  function spawn(p, anywhere) {
    if (anywhere && Math.random() < 0.45) {
      // Extra streaks around the cylinder and in its wake, where the action is
      p.x = cyl.x - a * 3 + Math.random() * (w - cyl.x + a * 3);
      p.y = cyl.y + (Math.random() + Math.random() - 1) * a * 5;
    } else {
      p.x = anywhere ? Math.random() * w : -10;
      p.y = Math.random() * h;
    }
    p.age = 0;
    p.life = 5 + Math.random() * 9;
    p.stir = 0;
    p.trail = [];
    return p;
  }

  function step(dt) {
    t += dt;

    var goal = mouse || home();
    var ease = 1 - Math.exp(-dt * 3.2);
    cyl.x += (goal.x - cyl.x) * ease;
    cyl.y += (goal.y - cyl.y) * ease;

    shedClock += dt;
    if (shedClock > SHED) {
      shedClock = 0;
      side = -side;
      swirls.push({ x: cyl.x + a * 1.15, y: cyl.y - side * a * 0.6, sign: side, age: 0, g: 0, core: a * 0.5 });
    }
    for (var i = swirls.length - 1; i >= 0; i--) {
      var s = swirls[i];
      s.age += dt;
      s.x += U * 0.82 * dt;
      s.core = a * (0.5 + s.age * 0.06);
      s.g = s.sign * U * a * 1.25 * Math.min(1, s.age / 0.7) * Math.exp(-s.age * 0.11);
      if (s.x > w + 200) swirls.splice(i, 1);
    }

    sampleClock += dt;
    var sample = sampleClock >= SAMPLE;
    if (sample) sampleClock = 0;

    for (var j = 0; j < parts.length; j++) {
      var p = parts[j];
      velocity(p.x, p.y);
      p.x += vx * dt;
      p.y += vy * dt;
      p.stir += (Math.sqrt((vx - U) * (vx - U) + vy * vy) / U - p.stir) * Math.min(1, dt * 8);
      p.age += dt;

      // Keep streaks on the outside of the cylinder
      var dx = p.x - cyl.x, dy = p.y - cyl.y, r = Math.sqrt(dx * dx + dy * dy);
      if (r < a) {
        var out = (a + 1) / (r || 1);
        p.x = cyl.x + dx * out;
        p.y = cyl.y + dy * out;
      }
      if (sample) {
        p.trail.push(p.x, p.y);
        if (p.trail.length > TRAIL * 2) p.trail.splice(0, 2);
      }
      if (p.age > p.life || p.x > w + 80) spawn(p, Math.random() < 0.8);
    }
  }

  function trace(p, from) {
    var tr = p.trail;
    ctx.moveTo(tr[from], tr[from + 1]);
    for (var i = from + 2; i < tr.length; i += 2) ctx.lineTo(tr[i], tr[i + 1]);
    ctx.lineTo(p.x, p.y);
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    var calm = [[], [], [], []], hot = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.trail.length < 4) continue;
      p.heat = Math.max(0, Math.min(1, (p.stir - 0.14) / 0.6));
      p.fade = Math.max(0, Math.min(1, p.age / 0.8, (p.life - p.age) / 0.8));
      if (p.heat < 0.05) calm[Math.min(3, Math.floor(p.fade * 4))].push(p);
      else hot.push(p);
    }

    // Calm streaks share a colour, so each brightness level is one stroke
    ctx.lineCap = 'butt';
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = COLORS[0];
    for (var c = 0; c < 4; c++) {
      ctx.globalAlpha = 0.055 * (c + 1);
      ctx.beginPath();
      for (var n = 0; n < calm[c].length; n++) trace(calm[c][n], 0);
      ctx.stroke();
    }

    // Disturbed streaks: each has its own heat, with a brighter front half
    for (var m = 0; m < hot.length; m++) {
      var q = hot[m];
      ctx.strokeStyle = COLORS[Math.round(q.heat * 11)];
      ctx.globalAlpha = q.fade * (0.13 + q.heat * 0.42);
      ctx.lineWidth = 1.1 + q.heat * 0.9;
      ctx.beginPath(); trace(q, 0); ctx.stroke();
      ctx.beginPath(); trace(q, Math.floor(q.trail.length / 4) * 2); ctx.stroke();
    }

    if (outline <= 0) { ctx.globalAlpha = 1; return; }

    // The cylinder, drawn like a hole on a drawing: outline plus centre lines
    ctx.strokeStyle = '#ff8a4c';
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = 0.95 * outline;
    ctx.beginPath();
    ctx.arc(cyl.x, cyl.y, a - 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.5 * outline;
    ctx.lineWidth = 1;
    ctx.setLineDash([14, 4, 3, 4]);
    ctx.beginPath();
    ctx.moveTo(cyl.x - a * 1.35, cyl.y); ctx.lineTo(cyl.x + a * 1.35, cyl.y);
    ctx.moveTo(cyl.x, cyl.y - a * 1.35); ctx.lineTo(cyl.x, cyl.y + a * 1.35);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  function size() {
    var oldW = w;
    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    a = w >= 900 ? 50 : 28;

    // Phone address bars change the height all the time; only a new width restarts the flow
    if (w !== oldW) {
      var n = Math.round(Math.min(760, (w * h) / 1600));
      parts = [];
      swirls = [];
      var start = home();
      cyl.x = start.x;
      cyl.y = start.y;
      for (var i = 0; i < n; i++) parts.push(spawn({}, true));
      for (var s = 0; s < 260; s++) step(0.033);
    }
    draw();
  }

  // Strong behind the intro, faint behind everything you need to read
  function dim() {
    var k = Math.min(1, window.scrollY / (window.innerHeight * 0.6));
    outline = 1 - k;
    if (!running) draw();
    canvas.style.opacity = (1 - k * 0.8).toFixed(3);
  }

  function tick(now) {
    if (!running) return;
    var real = (now - last) / 1000;
    var dt = Math.min(0.033, real);
    last = now;

    // Slow machine: drop streaks until it keeps up. Long gaps are just a hidden tab.
    if (real < 0.25) pace += (real - pace) * 0.05;
    if (pace > 0.021 && parts.length > 220) {
      parts.length = Math.round(parts.length * 0.88);
      pace = 0.0167;
    }
    step(dt);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function update() {
    var should = !paused && !reduce.matches;
    if (should && !running) {
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(frame);
    }
    if (toggle) {
      toggle.hidden = reduce.matches;
      toggle.textContent = paused ? 'Play background' : 'Pause background';
    }
  }

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'mouse') mouse = { x: e.clientX, y: e.clientY };
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', function () { mouse = null; });
  window.addEventListener('resize', size);
  window.addEventListener('scroll', dim, { passive: true });
  if (reduce.addEventListener) reduce.addEventListener('change', update);
  if (toggle) toggle.addEventListener('click', function () { paused = !paused; update(); });

  size();
  dim();
  update();
})();
