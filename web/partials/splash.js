
/* The splash, one camera move: track the ring as loading draws it, pull back to the whole mark, dive through its eye into the hero.
   Inlined into index.html so it runs before any other file arrives. src/splash.ts reports progress to it. */
(function () {
  var root = document.documentElement, el = document.getElementById('splash');
  if (!root.classList.contains('splashing')) { el.remove(); return; }
  var cv = el.firstChild, still = matchMedia('(prefers-reduced-motion: reduce)').matches, opened = false, waiting = [], send, live, rolling = new Promise(function (f) { live = f; });

  function open() { if (opened) return; opened = true; el.classList.add('open'); waiting.forEach(function (f) { f(); }); }
  function hear(m) {
    if (m === 'live') requestAnimationFrame(function () { requestAnimationFrame(live); }); // on screen
    else if (m === 'open') open();
    else if (m === 'end') { open(); root.classList.remove('splashing'); history.scrollRestoration = 'auto'; removeEventListener('resize', fit); el.remove(); if (worker) worker.terminate(); }
  }
  function room() { return { W: innerWidth, H: innerHeight, d: Math.min(devicePixelRatio || 1, 2) }; }
  function fit() { send(room()); }

  /* Draws the film. Self-contained, because it normally runs in a worker, where 3D start-up cannot stall it. */
  function film(cv, still, say) {
  var g = cv.getContext('2d'), INK = '#10131a', SUN = '#ffa51f', PAPER = '#f4f6f3', TAU = Math.PI * 2, TOP = -Math.PI / 2;
  var goal = 0, shown = 0, pace = 0, last = performance.now(), age = 0, t = 0, sealed = false, font = false, over = false, told = false, frames = 0, rehearsed = 0, W = 1, H = 1, d = 1;
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var inOut = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(2 - 2 * x, 3) / 2; };
  function open() { if (!told) { told = true; say('open'); } }
  function end() { over = true; say('end'); }

  /* Mark units: ring centre is 0,0, eye radius 17, outer radius 38; the plate is the bar under its right side. */
  function shape(sweep, plate) {
    g.beginPath();
    g.arc(0, 0, 38, TOP, TOP + sweep * TAU); g.arc(0, 0, 17, TOP + sweep * TAU, TOP, true); g.closePath();
    if (plate < 1) g.rect(-2 + plate * 420, 30, 52, 20);
  }
  /* The browser prepares a drawing routine the first time it meets each shape and size. Draw the coming ones early, ink on ink. */
  function rehearse(k, near, rest, far) {
    var s = k < 8 ? near * Math.pow(rest / near, (k + 1) / 8) : rest * Math.pow(far / rest, (k - 7) / 4);
    g.save(); g.translate(W / 2, H * 0.47); g.rotate(-0.1 - k * 0.03); g.scale(s, s); g.fillStyle = INK;
    shape(k < 8 ? 0.2 + k * 0.1 : 1, k < 8 ? 1 : 0.5); g.fill(); g.save(); g.clip();
    g.setTransform(d, 0, 0, d, 0, 0); g.font = (100 + 70 * k) + ' ' + Math.min(W * 0.2, H * 0.34) + 'px "Anybody Variable"'; g.fillText('0123456789', 0, H * 0.9); g.restore();
    g.fillText(String(k * 9), 18, H * 0.95);
    if (k > 7) { g.globalAlpha = 0.004; g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, 0, 5 + k, 0, TAU); g.fill(); }
    g.restore();
  }
  function frame(now) {
    // film time: a late frame holds the shot for a moment, it never skips ahead
    var dt = Math.min(0.034, Math.max(0, (now - last) / 1000)); last = now; age += dt;
    // While the 3D set is being prepared the graphics chip is shared, so the shot is a slow close-up. Once the set
    // is ready (90 and up) the chip is free, and the ring is swept shut at full speed.
    pace += ((goal < 90 ? 5 : 150) - pace) * (1 - Math.exp(-dt * (goal < 90 ? 6 : 3.2)));
    shown = still ? goal : Math.min(goal, shown + pace * dt);
    if (sealed) t += dt; else if (shown >= 100) sealed = true;
    var veil = 1, p = shown / 100;
    if (still && t > 0.35) { open(); veil = clamp(1 - (t - 0.35) / 0.3); if (t > 0.65) return end(); }

    var rest = Math.min(W, H) * 0.0058, near = Math.max(W, H) / 30;
    var pull = still ? 1 : inOut(clamp(p * 0.92 + Math.min(t, 0.3) / 0.3 * 0.08));
    var s = near * Math.pow(rest / near, pull);
    var a = TOP + p * TAU, fx = Math.cos(a) * 27.5 * (1 - pull), fy = Math.sin(a) * 27.5 * (1 - pull);
    // the plate slides in and locks; the frame takes the knock
    var plate = still ? 0 : 1 - Math.pow(clamp(t / 0.26), 3), hit = t - 0.26;
    var knock = !still && hit > 0 ? Math.exp(-hit * 11) * Math.cos(hit * 42) * 2.2 * rest : 0;
    // the dive: constant-rate zoom, easing in, with a slight roll
    var dive = still ? 0 : clamp((t - 0.56) / 1.15), far = Math.hypot(W, H) * 0.56 / 17;
    if (dive > 0) { open(); s = rest * Math.pow(far / rest, Math.pow(dive, 1.7)); }
    if (dive >= 1) return end();
    var eye = 17 * (1 - Math.pow(1 - clamp(dive / 0.3), 3)), roll = dive * dive * -0.5;
    if (!still) roll += (1 - pull) * -0.34 * (1 - Math.exp(-age / 2.6)); // a slow drift keeps the shot alive while a step takes its time

    g.setTransform(d, 0, 0, d, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalAlpha = veil; g.fillStyle = INK; g.fillRect(0, 0, W, H);
    if (!still && font && rehearsed < 12 && !sealed) rehearse(rehearsed++, near, rest, far);
    g.translate(W / 2 + knock, H * 0.47); g.rotate(roll); g.scale(s, s); g.translate(-fx, -fy);
    g.fillStyle = SUN; shape(p, sealed ? plate : 1); g.fill();
    if (eye > 0) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(0, 0, eye + 0.05, 0, TAU); g.fill(); g.globalCompositeOperation = 'source-over'; }

    if (font && !still) { // the reading: heavier as it climbs, ink where it crosses the ring
      var fade = 1 - clamp((t - 0.1) / 0.3), size = Math.min(W * 0.2, H * 0.34), n = String(Math.round(shown));
      if (fade > 0) {
        var m = g.getTransform(), x = Math.max(18, W * 0.026), y = H - Math.max(20, W * 0.026);
        var text = function (c) { g.setTransform(d, 0, 0, d, 0, 0); g.globalAlpha = fade; g.fillStyle = c; g.font = Math.round(100 + 8 * shown) + ' ' + size + 'px "Anybody Variable"'; g.fillText(n, x, y); g.globalAlpha = 1; };
        text(PAPER); g.save(); g.setTransform(m); shape(p, sealed ? plate : 1); g.clip(); text(INK); g.restore();
      }
    }
    if (++frames === 2) say('live');
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return function (m) {
    if (over) return;
    if (m.goal) goal = Math.max(goal, Math.min(100, m.goal));
    if (m.font) font = true;
    if (m.W) { W = m.W; H = m.H; d = m.d; cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
  };
  }

  var worker = null;
  if (cv.transferControlToOffscreen && window.Worker) try {
    var code = 'var film=' + film + ';var go;onmessage=function(e){var m=e.data;if(m.cv){go=film(m.cv,m.still,function(x){postMessage(x)});'
      + 'new FontFace("Anybody Variable","url("+m.url+")",{weight:"100 900",stretch:"50% 150%"}).load().then(function(f){self.fonts.add(f);go({font:1})}).catch(function(){})}else go(m)}';
    worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    worker.onmessage = function (e) { hear(e.data); };
    var off = cv.transferControlToOffscreen();
    worker.postMessage({ cv: off, still: still, url: new URL('./fonts/anybody-v1.woff2', document.baseURI).href }, [off]);
    send = function (m) { worker.postMessage(m); };
  } catch (e) { worker = null; cv = el.replaceChild(cv.cloneNode(), cv) && el.firstChild; }
  if (!worker) {
    send = film(cv, still, hear);
    document.fonts.load('900 100px "Anybody Variable"').then(function () { send({ font: 1 }); });
  }
  fit(); addEventListener('resize', fit);
  setTimeout(function () { send({ goal: 100 }); }, 7000); // never hold anyone
  setTimeout(live, 600);
  setTimeout(function () { hear('end'); }, 11000);
  window.__splash = {
    rolling: rolling,
    progress: function (n) { send({ goal: n }); },
    finish: function () { send({ goal: 100 }); return new Promise(function (f) { opened ? f() : waiting.push(f); }); }
  };
})();
