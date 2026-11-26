/* Offline two-body interface. Potential and energy are per unit reduced mass. */
(function () {
  'use strict';
  const M = window.TwoBody, $ = id => document.getElementById(id);
  let config = { ...M.PRESETS.elliptical }, presetKey = 'elliptical', sim;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, trace = null, targetTime = 0;
  let lastFrame = 0, lastPaint = 0, extent = 4, palette;
  const names = { circular: 'Circular · fixed separation', elliptical: 'Elliptical · bound', parabolic: 'Parabolic · escape threshold', hyperbolic: 'Hyperbolic · unbound' };
  const fmt = (v, n = 5) => Math.abs(v) < 5e-12 ? '0' : Number.isFinite(v) ? v.toFixed(n) : '∞';
  function readPalette() {
    const s = getComputedStyle(document.documentElement), get = name => s.getPropertyValue('--' + name).trim();
    palette = { bg: get('plot'), grid: get('plot-grid'), text: get('plot-text'), muted: get('plot-muted'),
      planet: get('accent'), gold: get('gold'), coral: get('coral'), total: get('plot-text'), guide: get('plot-reference'), allowed: get('accent-soft') };
  }
  function themeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('theme-toggle').setAttribute('aria-pressed', String(dark));
    $('theme-toggle').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    $('theme-toggle').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    $('theme-icon').textContent = dark ? '☀' : '☾';
  }
  function surface(id) {
    const canvas = $(id), box = canvas.getBoundingClientRect(), ratio = Math.min(devicePixelRatio || 1, 2);
    const width = Math.round(box.width * ratio), height = Math.round(box.height * ratio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext('2d'); ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { ctx, w: box.width, h: box.height };
  }
  function tickStep(span) {
    const raw = span / 4, power = 10 ** Math.floor(Math.log10(raw)), fraction = raw / power;
    return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
  }
  function tickText(v, step) {
    return Math.abs(v) < step * 1e-6 ? '0' : Number(v.toFixed(Math.max(0, 1 - Math.floor(Math.log10(step))))).toString();
  }
  function chart(ctx, w, h, xmin, xmax, ymin, ymax, xLabel, yLabel) {
    const left = w < 350 ? 46 : 55, right = w - 16, top = 28, bottom = h - 40;
    const xp = x => left + (x - xmin) / (xmax - xmin) * (right - left), yp = y => bottom - (y - ymin) / (ymax - ymin) * (bottom - top);
    ctx.fillStyle = palette.bg; ctx.fillRect(0, 0, w, h); ctx.font = '9px Raleway,sans-serif'; ctx.lineWidth = 0.6;
    const sx = tickStep(xmax - xmin), sy = tickStep(ymax - ymin);
    for (let x = Math.ceil(xmin / sx) * sx; x <= xmax + sx * 1e-8; x += sx) {
      const px = xp(x); ctx.strokeStyle = palette.grid; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, bottom); ctx.stroke();
      ctx.fillStyle = palette.muted; ctx.textAlign = 'center'; ctx.fillText(tickText(x, sx), px, bottom + 15);
    }
    for (let y = Math.ceil(ymin / sy) * sy; y <= ymax + sy * 1e-8; y += sy) {
      const py = yp(y); ctx.strokeStyle = palette.grid; ctx.beginPath(); ctx.moveTo(left, py); ctx.lineTo(right, py); ctx.stroke();
      ctx.fillStyle = palette.muted; ctx.textAlign = 'right'; ctx.fillText(tickText(y, sy), left - 7, py + 3);
    }
    ctx.fillStyle = palette.muted; ctx.textAlign = 'left'; ctx.fillText(yLabel, 10, 14);
    ctx.textAlign = 'right'; ctx.fillText(xLabel, right, h - 6);
    return { left, right, top, bottom, xp, yp, p: (x, y) => [xp(x), yp(y)] };
  }
  function clip(ctx, v) { ctx.save(); ctx.beginPath(); ctx.rect(v.left, v.top, v.right - v.left, v.bottom - v.top); ctx.clip(); }
  function line(ctx, coords, color, width = 1.4, dash = []) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
    coords.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]);
  }
  function dot(ctx, x, y, color, radius = 4, glow = false) {
    if (glow) { ctx.fillStyle = color + '25'; ctx.beginPath(); ctx.arc(x, y, radius + 5, 0, M.TAU); ctx.fill(); }
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, radius, 0, M.TAU); ctx.fill();
  }
  function currentHistory() {
    const h = sim.history.slice();
    if (Math.abs(h.at(-1).t - sim.t) > 1e-12) h.push({ t: sim.t, z: sim.z, ...M.quantities(sim.z) });
    return h;
  }
  function drawOrbit(s = surface('two-trajectory')) {
    const { ctx, w, h } = s, frame = $('two-frame').value;
    const q = M.quantities(sim.z), current = M.positions(sim.z, config.fraction, frame);
    const need = Math.max(...current.flat().map(Math.abs));
    if (need > extent * 0.9) extent = Math.min(60, Math.max(extent, need * 1.25));
    const pw = w - (w < 350 ? 46 : 55) - 16, ph = h - 68, unit = Math.min(pw, ph) / (2 * extent);
    const xextent = pw / unit / 2, yextent = ph / unit / 2;
    const v = chart(ctx, w, h, -xextent, xextent, -yextent, yextent, 'x / length unit', 'y / length unit');
    clip(ctx, v);
    if ($('two-reference').checked) {
      const reference = M.conic(sim.initial, Math.max(12, q.r * 1.3));
      const factors = frame === 'relative' ? [1] : [-config.fraction, 1 - config.fraction];
      factors.forEach(f => line(ctx, reference.map(p => v.p(p[0] * f, p[1] * f)), palette.guide, 0.9, [4, 5]));
    }
    const history = currentHistory();
    for (const index of frame === 'relative' ? [1] : [0, 1]) {
      const points = history.map(p => M.positions(p.z, config.fraction, frame)[index]);
      line(ctx, points.map(p => v.p(...p)), index ? palette.planet : palette.gold, index ? 1.65 : 1.15);
    }
    const cm = frame === 'relative' ? [config.fraction * sim.z[0], config.fraction * sim.z[1]] : [0, 0];
    const [cx, cy] = v.p(...cm); line(ctx, [[cx - 4, cy], [cx + 4, cy]], palette.muted, 1); line(ctx, [[cx, cy - 4], [cx, cy + 4]], palette.muted, 1);
    current.forEach((p, i) => { const [x, y] = v.p(...p); dot(ctx, x, y, i ? palette.planet : palette.gold, i ? 4 : 6.3, true);
      ctx.font = '10px Raleway,sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = palette.text; ctx.fillText(i ? '2' : '1', x + 10, y - 9); });
    ctx.restore();
  }
  function drawPotential(s = surface('two-potential')) {
    const { ctx, w, h } = s, i = sim.initial, q = M.quantities(sim.z), E = Math.abs(i.energy) < 1e-12 ? 0 : i.energy;
    const rmin = Math.max(0.001, i.periapsis * 0.35);
    const boundRange = Number.isFinite(i.apoapsis) ? Math.min(60, i.apoapsis * 1.3) : 0;
    const rmax = Math.max(i.periapsis * 3, boundRange, config.radius * 1.25, q.r * 1.2);
    const depth = M.GM / i.periapsis;
    const ymin = Math.min(-depth, i.minimum, E) - 0.12 * depth, ymax = Math.max(depth * 0.25, E + 0.18 * depth);
    const v = chart(ctx, w, h, 0, rmax, ymin, ymax, 'Separation r', 'Energy / reduced mass');
    clip(ctx, v);
    ctx.fillStyle = palette.allowed;
    ctx.fillRect(v.xp(i.periapsis), v.top, v.xp(Math.min(rmax, i.apoapsis)) - v.xp(i.periapsis), v.bottom - v.top);
    // Curves are fixed by the initial angular momentum. Only markers move.
    const grav = [], effective = [];
    for (let n = 0; n <= 700; n++) {
      const r = rmin + (rmax - rmin) * n / 700, u = -M.GM / r;
      grav.push(v.p(r, u)); effective.push(v.p(r, u + i.h * i.h / (2 * r * r)));
    }
    line(ctx, grav, palette.coral, 1.7); line(ctx, effective, palette.planet, 1.8);
    line(ctx, [[v.left, v.yp(E)], [v.right, v.yp(E)]], palette.total, 1.2, [6, 4]);
    const rx = v.xp(q.r), eff = -M.GM / q.r + i.h * i.h / (2 * q.r * q.r);
    ctx.fillStyle = palette.planet + '25'; ctx.fillRect(rx - 4, v.yp(E), 8, Math.max(0, v.yp(eff) - v.yp(E)));
    line(ctx, [[rx, v.bottom], [rx, v.yp(E)]], palette.muted, 0.8, [2, 4]);
    for (const [r, label] of [[i.periapsis, 'rₚ'], [i.apoapsis, 'rₐ']]) {
      if (!Number.isFinite(r) || r >= rmax || (label === 'rₐ' && i.type === 'circular')) continue;
      const x = v.xp(r); line(ctx, [[x, v.yp(E)], [x, v.bottom]], palette.guide, 0.8, [3, 4]);
      ctx.fillStyle = palette.muted; ctx.textAlign = 'center'; ctx.font = '10px Raleway,sans-serif'; ctx.fillText(label, x, v.bottom - 7);
    }
    dot(ctx, rx, v.yp(q.potential), palette.coral, 3.7, false);
    dot(ctx, rx, v.yp(eff), palette.planet, 4.6, true);
    ctx.restore();
    ctx.font = '10px Raleway,sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = palette.text;
    ctx.fillText(`ε = ${fmt(E, 4)}`, v.right - 6, Math.max(v.top + 13, v.yp(E) - 8));
  }
  function drawHistory(s = surface('two-history')) {
    const { ctx, w, h } = s, history = currentHistory(), E = sim.initial.energy;
    const values = history.flatMap(p => [p.potential, p.kinetic]);
    const low = Math.min(...values, E, 0), high = Math.max(...values, E, 0), span = high - low || 1;
    const v = chart(ctx, w, h, 0, Math.max(0.2, sim.t / M.TAU), low - span * 0.12, high + span * 0.15, 'Elapsed reference periods', 'Energy / reduced mass');
    clip(ctx, v);
    line(ctx, history.map(p => v.p(p.t / M.TAU, p.kinetic)), palette.planet, 1.5);
    line(ctx, history.map(p => v.p(p.t / M.TAU, p.potential)), palette.coral, 1.5);
    line(ctx, [[v.left, v.yp(E)], [v.right, v.yp(E)]], palette.total, 1.1, [6, 4]);
    const last = history.at(-1); dot(ctx, ...v.p(last.t / M.TAU, last.kinetic), palette.planet, 2.8); dot(ctx, ...v.p(last.t / M.TAU, last.potential), palette.coral, 2.8);
    ctx.restore();
  }
  function drawAll() { drawOrbit(); drawPotential(); drawHistory(); }
  function syncControls() {
    $('two-preset').value = presetKey;
    for (const key of ['fraction', 'radius', 'tangential', 'radial']) {
      $('two-' + key).value = config[key]; $('two-' + key + '-number').value = Number(config[key].toPrecision(12));
    }
    $('two-phase').value = config.phase; $('two-phase-label').textContent = `${config.phase.toFixed(1)}°`;
    $('two-playback-label').textContent = `${(10 ** +$('two-playback').value).toFixed(2)} Tref/s`;
  }
  function updateUI() {
    const q = M.quantities(sim.z), i = sim.initial;
    $('two-orbit-label').textContent = names[i.type];
    $('two-clock').textContent = (sim.t / M.TAU).toFixed(2);
    $('two-run-state').textContent = sim.status ? 'Stopped' : trace ? 'Tracing' : playing ? 'Running' : 'Paused';
    $('two-play').textContent = trace ? 'Pause trace' : playing && !sim.status ? 'Pause' : 'Play';
    $('two-play').setAttribute('aria-label', trace ? 'Pause trace' : playing && !sim.status ? 'Pause simulation' : 'Play simulation');
    $('two-trace').innerHTML = (Number.isFinite(i.period) ? 'Trace one orbit' : config.radial < 0 ? 'Trace fly-by' : 'Trace escape') + ' <span aria-hidden="true">↗</span>';
    $('two-r').textContent = fmt(q.r, 4); $('two-e').textContent = fmt(i.eccentricity, 4); $('two-E').textContent = fmt(q.energy, 5);
    $('two-error').textContent = sim.maxEnergyError.toExponential(2); $('two-K').textContent = fmt(q.kinetic, 5); $('two-U').textContent = fmt(q.potential, 5); $('two-h').textContent = fmt(q.h, 5);
    $('two-steps').textContent = `${sim.accepted.toLocaleString()} steps · max |Δℓ| = ${sim.maxAngularError.toExponential(1)}`;
    $('two-status').textContent = sim.status;
    let exchange = i.type === 'circular' ? 'Fixed separation: kinetic and potential energies stay constant.'
      : Math.abs(q.radialVelocity) < 1e-7 ? 'At a turning point: radial kinetic energy is zero.'
      : q.radialVelocity < 0 ? 'Moving inward: potential energy decreases and kinetic energy increases.'
      : 'Moving outward: potential energy increases toward zero and kinetic energy decreases.';
    exchange += ` Periapsis ${fmt(i.periapsis, 3)}${Number.isFinite(i.apoapsis) ? ` · Apoapsis ${fmt(i.apoapsis, 3)}` : ' · No outer turning point'}.`;
    $('two-explanation').textContent = exchange;
  }
  function reset() {
    sim = new M.Simulation(config); trace = null; targetTime = 0;
    extent = Math.max(1.3, config.radius * 1.12, Number.isFinite(sim.initial.apoapsis) && sim.initial.apoapsis < 12 ? sim.initial.apoapsis * 1.1 : 0);
    syncControls(); updateUI(); drawAll();
  }
  function setPlaying(value) { playing = value; trace = null; targetTime = sim.t; updateUI(); }
  function applyPreset(key) {
    if (!M.PRESETS[key]) return;
    config = { ...M.PRESETS[key] }; presetKey = key; reset();
  }
  function download(blob, filename) {
    if (!blob) return;
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function savePlot(id, painter, name) {
    setPlaying(false); drawAll();
    const box = $(id).getBoundingClientRect(), canvas = document.createElement('canvas'); canvas.width = Math.round(box.width * 2); canvas.height = Math.round(box.height * 2);
    const ctx = canvas.getContext('2d'); ctx.setTransform(canvas.width / box.width, 0, 0, canvas.height / box.height, 0, 0);
    painter({ ctx, w: box.width, h: box.height });
    const filename = `two-body-${sim.initial.type}-${name}-${(sim.t / M.TAU).toFixed(3)}-Tref.png`;
    canvas.toBlob(blob => download(blob, filename), 'image/png');
  }
  function exportCSV() {
    sim.sample();
    const rows = ['# Two-body model; G(total mass)=1; energies per reduced mass; Tref=2*pi', `# ${JSON.stringify({ ...config, initialEnergy: sim.initial.energy, initialAngularMomentum: sim.initial.h, rtol: sim.rtol, atol: sim.atol, maxEnergyErrorAllSteps: sim.maxEnergyError })}`,
      'time,reference_periods,x_relative,y_relative,vx_relative,vy_relative,separation,kinetic,potential,effective,energy,angular_momentum'];
    for (const p of sim.history) rows.push([p.t, p.t / M.TAU, ...p.z, p.r, p.kinetic, p.potential, p.effective, p.energy, p.h].map(x => x.toPrecision(16)).join(','));
    download(new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `two-body-${sim.initial.type}.csv`);
  }
  function animate(now) {
    const dt = Math.min(0.08, (now - (lastFrame || now)) / 1000); lastFrame = now;
    if (!sim.status && (playing || trace)) {
      const target = trace ? trace.time ?? sim.t + 200 : (targetTime += dt * 10 ** +$('two-playback').value * M.TAU);
      const deadline = performance.now() + 7;
      while (sim.t < target - 1e-12 && !sim.status && performance.now() < deadline) {
        if (!sim.step(target)) break;
        if (trace?.radius) { const q = M.quantities(sim.z); if (q.r >= trace.radius && q.radialVelocity > 0) { setPlaying(false); sim.sample(); break; } }
      }
      if (trace?.time && sim.t >= trace.time - 1e-10) { setPlaying(false); sim.sample(); }
      if (!trace && target - sim.t > M.TAU * 2) targetTime = sim.t;
      if (sim.status) setPlaying(false);
    }
    if (now - lastPaint > 40) { updateUI(); drawAll(); lastPaint = now; }
    requestAnimationFrame(animate);
  }
  $('two-preset').addEventListener('change', () => applyPreset($('two-preset').value));
  for (const key of ['fraction', 'radius', 'tangential', 'radial']) {
    const range = $('two-' + key), input = $('two-' + key + '-number');
    const change = value => { config[key] = value; presetKey = 'custom'; reset(); };
    range.addEventListener('input', () => change(+range.value));
    input.addEventListener('change', () => {
      const v = +input.value;
      if (!input.value || !Number.isFinite(v) || v < +input.min || v > +input.max) { syncControls(); return; }
      change(v);
    });
  }
  $('two-phase').addEventListener('input', () => { config.phase = +$('two-phase').value; presetKey = 'custom'; reset(); });
  $('two-playback').addEventListener('input', syncControls);
  $('two-play').addEventListener('click', () => { if (sim.status) reset(); setPlaying(trace ? false : !playing); });
  $('two-reset').addEventListener('click', reset);
  $('two-trace').addEventListener('click', () => {
    if (sim.status || (!Number.isFinite(sim.initial.period) && sim.t > 0 && M.quantities(sim.z).radialVelocity > 0)) reset();
    playing = false; trace = Number.isFinite(sim.initial.period) ? { time: sim.t + sim.initial.period } : { radius: Math.max(8, config.radius * 1.5) }; updateUI();
  });
  $('two-frame').addEventListener('change', drawAll); $('two-reference').addEventListener('change', drawAll);
  $('two-save-orbit').addEventListener('click', () => savePlot('two-trajectory', drawOrbit, $('two-frame').value));
  $('two-save-potential').addEventListener('click', () => savePlot('two-potential', drawPotential, 'potential'));
  $('two-export').addEventListener('click', exportCSV);
  $('theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('binary-orbit-theme', theme); } catch {}
    readPalette(); themeButton(); drawAll();
  });
  new ResizeObserver(drawAll).observe(document.querySelector('.workspace'));
  document.fonts.ready.then(() => { drawAll(); window.LabMath.fit(); });
  window.twoBodyLab = { get simulation() { return sim; }, get config() { return { ...config }; }, get playing() { return playing; }, get tracing() { return trace !== null; },
    applyPreset, redraw: drawAll, advance(time) { setPlaying(false); sim.advanceTo(sim.t + time); updateUI(); drawAll(); } };
  readPalette(); themeButton(); reset(); requestAnimationFrame(animate);
})();
