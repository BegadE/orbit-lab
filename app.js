/* Browser interface. Fonts and LaTeX renderer are bundled for offline use. */
(function () {
  'use strict';
  const M = window.CR3BP;
  const $ = id => document.getElementById(id);
  const colors = {};
  function readPalette() {
    const style = getComputedStyle(document.documentElement);
    const variables = { bg: 'plot', grid: 'plot-grid', text: 'plot-text', muted: 'plot-muted',
      gold: 'gold', coral: 'coral', planet: 'accent', contour: 'plot-lagrange', allowed: 'allowed', forbidden: 'forbidden',
      axis: 'plot-axis', orbit: 'plot-orbit', reference: 'plot-reference', guide: 'plot-guide',
      lagrange: 'plot-lagrange', label: 'plot-label', zero: 'plot-zero', warning: 'plot-warning' };
    for (const [key, variable] of Object.entries(variables)) colors[key] = style.getPropertyValue('--' + variable).trim();
  }
  function updateThemeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('theme-toggle').setAttribute('aria-pressed', String(dark));
    $('theme-toggle').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    $('theme-toggle').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    $('theme-icon').textContent = dark ? '☀' : '☾';
  }
  readPalette();
  const presets = {
    ...M.PRESETS,
    p_ejection: { name: 'P-type · ejection', kind: 'P', mu: 0.25, radius: 3, speed: 0.8, phase: 0 },
    p_collision: { name: 'P-type · collision', kind: 'P', mu: 0.25, radius: 2, speed: 0.8, phase: 0 },
    p_companion: { name: 'P-type · orbiting another star', kind: 'P', mu: 0.25, radius: 1.05, speed: 0, phase: 0 },
    s_ejection: { name: 'S-type · ejection', kind: 'S', mu: 0.25, radius: 0.45, speed: 1.2, phase: 0 },
    s_collision: { name: 'S-type · collision', kind: 'S', mu: 0.25, radius: 0.25, speed: 1.2, phase: 0 },
    s_resonance: { name: 'S-type · resonance', kind: 'S', mu: 0.25, radius: 0.45, speed: 0.9, phase: 0 },
    s_companion: { name: 'S-type · orbiting another star', kind: 'S', mu: 0.25, radius: 0.8, speed: 0.5, phase: 0 }
  };
  const scenarioGroups = {
    P: ['p', 'kepler', 'p_ejection', 'p_collision', 'p_companion'],
    S: ['s', 'gamma', 's_ejection', 's_collision', 's_resonance', 's_companion']
  };
  const scenarioLabels = {
    p: 'P-type of unequal stars', kepler: 'Kepler-16', p_ejection: 'Ejection',
    p_collision: 'Collision', p_companion: 'Orbiting another star',
    s: 'S-type of unequal stars', gamma: 'γ Cephei', s_ejection: 'Ejection',
    s_collision: 'Collision', s_resonance: 'Resonance', s_companion: 'Orbiting another star'
  };
  const scenarioHints = {
    p_ejection: 'Watch the planet leave the stellar neighbourhoods.',
    s_ejection: 'Watch the planet leave the stellar neighbourhoods.',
    p_collision: 'A close approach stops the run at the numerical cutoff, rather than a physical stellar surface.',
    s_collision: 'A close approach stops the run at the numerical cutoff, rather than a physical stellar surface.',
    p_companion: 'This launch starts near star B. Follow the motion around the companion.',
    s_companion: 'This launch starts near star B. Follow the motion around the companion.',
    s_resonance: 'At these settings, the planet reaches a close approach to star B after about 16.5 binary periods; an exact resonance has not been established.'
  };
  const presetPlayback = { p: 0.2, s: 0.2, kepler: 0.3, gamma: 0.05 };
  const lastPreset = { P: 'p', S: 's' };
  let config = { ...presets.p }, presetKey = 'p';
  let sim, points, playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let batchTarget = null, playbackTarget = 0, lastFrame = 0, lastUI = 0;
  let hillCache = null, lastDraw = 0, extent = 4, pendingReset = null;
  const canvases = ['trajectory', 'hill', 'jacobi'].map($);

  function finiteFormat(v, digits = 5) { return Number.isFinite(v) ? v.toFixed(digits) : '—'; }
  function exponential(v, digits = 2) { return Number.isFinite(v) ? v.toExponential(digits).replace('e+', 'e') : '—'; }
  function canvasContext(canvas) {
    const r = canvas.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(r.width * ratio) || canvas.height !== Math.round(r.height * ratio)) {
      canvas.width = Math.round(r.width * ratio); canvas.height = Math.round(r.height * ratio);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = '10px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    return { ctx, w: r.width, h: r.height };
  }
  function radiusLimits() { return config.kind === 'P' ? [1.05, 8, 0.01] : [0.03, 0.8, 0.001]; }
  function syncControls() {
    syncScenarioTabs();
    $('type-p').setAttribute('aria-pressed', config.kind === 'P');
    $('type-s').setAttribute('aria-pressed', config.kind === 'S');
    $('mu').value = config.mu;
    $('mu-number').value = +config.mu.toFixed(6);
    const [min, max, step] = radiusLimits();
    for (const el of [$('radius'), $('radius-number')]) {
      el.min = min; el.max = max; el.step = step; el.value = config.radius;
    }
    $('radius-number').value = +config.radius.toFixed(6);
    $('launch').value = config.speed; $('launch-number').value = config.speed;
    $('phase').value = config.phase;
    $('phase-label').textContent = `${config.phase}°`;
    window.LabMath.set($('mass-ratio'), String.raw`\mu=\frac{M_B}{M_A+M_B}\quad A\!:\!B=${((1 - config.mu) / config.mu).toFixed(2)}:1`);
    $('mass-a').style.width = `${100 * (1 - config.mu)}%`;
    $('mass-b').style.width = `${100 * config.mu}%`;
    $('mass-a-label').textContent = (1 - config.mu).toFixed(3);
    $('mass-b-label').textContent = config.mu.toFixed(3);
    $('radius-hint').textContent = config.kind === 'P' ? 'Measured from the stellar centre of mass.' : 'Measured from star A, the more massive star.';
    $('experiment-label').textContent = config.kind === 'P' ? 'P-type / circumbinary' : 'S-type / circumstellar around A';
    $('preset-note').innerHTML = presetKey === 'kepler'
      ? `Kepler-16-like: published masses and ${LabMath.inline('a_p/a_b')}. Binary separation 0.22431 AU; all eccentricities set to zero.`
      : presetKey === 'gamma'
        ? `γ Cephei-like: published masses and ${LabMath.inline('a_p/a_b')}. Binary separation 20.07 AU; all eccentricities set to zero.`
        : `Normalized units: binary separation ${LabMath.inline('a_b=1')}, total stellar mass ${LabMath.inline('M_A+M_B=1')}. The planet has zero mass.`;
    if (scenarioHints[presetKey]) $('preset-note').innerHTML = scenarioHints[presetKey] + ' ' + $('preset-note').innerHTML;
    $('playback-label').textContent = `${Math.pow(10, +$('playback').value).toFixed(2)} periods/s`;
  }
  function syncScenarioTabs() {
    const group = presetKey === 'custom' ? 'custom' : config.kind;
    for (const button of document.querySelectorAll('[data-scenario-group]')) {
      const active = button.dataset.scenarioGroup === group;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    }
    $('scenario-panel').setAttribute('aria-labelledby', 'group-' + group.toLowerCase());
    $('custom-orbit-field').hidden = group !== 'custom';
    $('custom-scenario-hint').hidden = group !== 'custom';
    const options = $('scenario-options'); options.hidden = group === 'custom';
    if (options.dataset.group !== group) {
      options.dataset.group = group;
      options.innerHTML = (scenarioGroups[group] || []).map(key =>
        `<button type="button" id="scenario-${key}" role="tab" aria-controls="scenario-values" data-preset="${key}">${scenarioLabels[key]}</button>`).join('');
      options.setAttribute('aria-label', `${group}-type scenarios`);
    }
    for (const button of options.querySelectorAll('[data-preset]')) {
      const active = button.dataset.preset === presetKey;
      button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1;
    }
    $('scenario-values').setAttribute('aria-labelledby', group === 'custom' ? 'group-custom' : 'scenario-' + presetKey);
  }
  function reset() {
    if (pendingReset) { clearTimeout(pendingReset); pendingReset = null; }
    sim = new M.Simulation(config);
    points = M.equilibria(config.mu);
    batchTarget = null; playbackTarget = 0;
    extent = config.kind === 'P' ? Math.max(1.6, config.radius * 1.25) : Math.max(0.3, config.radius * 1.5);
    if ($('frame').value !== 'host') extent = Math.max(1.25, extent);
    hillCache = null;
    syncControls(); updateUI(); drawAll();
  }
  function setPlaying(value) {
    playing = value; batchTarget = null; playbackTarget = sim.t;
    updateUI();
  }
  function applyPreset(key) {
    if (key === 'custom') { changeConfig({}, true); return; }
    if (!presets[key]) return;
    presetKey = key; config = { ...presets[key] }; lastPreset[config.kind] = key;
    $('playback').value = Math.log10(presetPlayback[key] ?? 0.3);
    $('frame').value = config.kind === 'P' ? 'inertial' : 'host';
    reset();
  }
  function changeConfig(patch, immediate = false) {
    config = { ...config, ...patch, name: 'Custom initial conditions' }; presetKey = 'custom';
    delete config.binaryAU;
    syncControls();
    // Pause advancement while a new potential grid is pending.
    if (pendingReset) clearTimeout(pendingReset);
    if (immediate) reset();
    else pendingReset = setTimeout(reset, 50);
  }
  function paired(rangeId, numberId, key) {
    const range = $(rangeId), number = $(numberId);
    range.addEventListener('input', () => changeConfig({ [key]: +range.value }));
    number.addEventListener('change', () => {
      const v = +number.value;
      if (!number.value || !Number.isFinite(v) || v < +number.min || v > +number.max) {
        number.value = config[key]; return;
      }
      changeConfig({ [key]: v }, true);
    });
  }
  function updateUI() {
    if (pendingReset) return;
    $('play').textContent = batchTarget !== null ? 'Pause trace' : playing && !sim.status ? 'Pause' : 'Play';
    $('play').setAttribute('aria-label', batchTarget !== null ? 'Pause trace' : playing && !sim.status ? 'Pause simulation' : 'Play simulation');
    $('run-state').textContent = sim.status ? 'Stopped' : batchTarget !== null ? 'Tracing' : playing ? 'Running' : 'Paused';
    $('clock').textContent = (sim.t / M.TAU).toFixed(2);
    $('c0').textContent = finiteFormat(sim.C0, 7);
    const C = M.jacobi(sim.z, config.mu);
    $('current-c').textContent = finiteFormat(C, 7);
    $('max-error').textContent = exponential(sim.maxError);
    $('max-error').style.color = sim.maxError > 1e-7 ? colors.warning : colors.planet;
    $('energy').textContent = finiteFormat(-C / 2, 7);
    $('step-count').textContent = `${sim.accepted.toLocaleString()} accepted · ${sim.rejected.toLocaleString()} rejected steps`;
    const topologyText = M.topology(sim.C0, points);
    if ($('topology').textContent !== topologyText) $('topology').textContent = topologyText;
    const text = sim.status || (batchTarget !== null ? `Tracing to ${(batchTarget / M.TAU).toFixed(2)} binary periods. Controls remain available.` : '');
    if ($('status').textContent !== text) $('status').textContent = text;
    const signature = points.map(p => p.C.toFixed(5)).join(',');
    if ($('critical-values').dataset.values !== signature) {
      $('critical-values').dataset.values = signature;
      $('critical-values').innerHTML = 'This binary: ' + points.map((p, i) =>
        `<span class="critical-item">${LabMath.inline(`C(L_{${i + 1}})=${p.C.toFixed(5)}`)}</span>`).join(' ')
        + ' All values use the potential convention above.';
    }
    updateEnergyDiagram();
  }

  function updateEnergyDiagram() {
    const signature = `${config.mu}:${sim.C0}`;
    const diagram = $('energy-diagram');
    if (diagram.dataset.signature === signature) return;
    diagram.dataset.signature = signature;
    const regime = M.energyRegime(sim.C0, points);
    const ordered = regime.cases.filter(c => !(regime.degenerate && c.number === 3)).reverse();
    const count = ordered.length, height = 100 / count;
    $('energy-bands').innerHTML = ordered.map((c, i) =>
      `<div class="energy-band${c.number === regime.number ? ' is-active' : ''}" data-case="${c.number}" style="top:${i * height}%;height:${height}%"><span class="energy-band-name">Case ${c.number}</span><span class="energy-band-interval">${LabMath.inline(c.interval)}</span></div>`).join('');

    const groups = regime.degenerate ? [[4, 5], [2, 3], [1]] : [[4, 5], [3], [2], [1]];
    $('energy-levels').innerHTML = groups.map((indices, i) => {
      const energy = regime.levels[indices[0] - 1].energy;
      const label = indices.map(n => `E_{${n}}`).join('=');
      const atThreshold = indices.some(n => regime.boundary.includes(n));
      return `<div class="energy-level${atThreshold ? ' is-threshold' : ''}" data-levels="${indices.join(',')}" data-energy="${energy}" style="top:${(i + 1) * height}%"><div class="energy-level-label">${LabMath.inline(label)}<span class="energy-level-value">${energy.toFixed(5)}</span></div><div class="energy-level-rule"></div></div>`;
    }).join('');

    let markerY;
    if (regime.boundary.length) {
      const index = groups.findIndex(g => g.some(n => regime.boundary.includes(n)));
      markerY = (index + 1) * height;
    } else {
      const c = regime.current, index = ordered.findIndex(row => row.number === regime.number);
      const span = Math.max(0.05, regime.levels[3].energy - regime.levels[0].energy);
      let fraction;
      if (!Number.isFinite(c.upper)) {
        const d = regime.energy - c.lower;
        fraction = 1 - d / (span + d);
      } else if (!Number.isFinite(c.lower)) {
        const d = c.upper - regime.energy;
        fraction = d / (span + d);
      } else fraction = (c.upper - regime.energy) / (c.upper - c.lower);
      markerY = (index + Math.max(0.025, Math.min(0.975, fraction))) * height;
    }
    $('energy-orbit-marker').style.top = `${markerY}%`;
    $('energy-orbit-marker').dataset.energy = String(regime.energy);
    $('orbit-energy-value').textContent = regime.energy.toFixed(7);
    $('hill-case-label').dataset.case = regime.number || 'threshold';
    $('hill-case-label').textContent = regime.number ? `Case ${regime.number} · ${regime.current.title}`
      : `Critical threshold · ${regime.boundary.map(n => 'E' + '₀₁₂₃₄₅'[n]).join(' = ')}`;
    const interval = regime.number ? `${regime.current.interval}\\quad(${regime.current.jacobiInterval})`
      : `E_J=${regime.boundary.map(n => `E_{${n}}`).join('=')}`;
    LabMath.set($('hill-case-interval'), interval);
    $('hill-case-description').textContent = regime.number ? regime.current.description
      : 'The orbit lies at a boundary between energy cases. A passage is pinched to zero width, or a forbidden region is just disappearing.';
    $('energy-degeneracy').innerHTML = regime.degenerate
      ? `Equal stellar masses: ${LabMath.inline('E_2=E_3')}, so Case 3 has zero width and is omitted from the diagram.`
      : `${LabMath.inline('E_4=E_5')}: five equilibrium points give four distinct critical energy values.`;
    const classification = regime.number ? `Case ${regime.number}` : 'a critical threshold';
    diagram.setAttribute('aria-label', `Schematic energy intervals, increasing upward. Orbit Jacobi energy ${regime.energy.toFixed(7)} lies in ${classification}. `
      + regime.levels.map(l => `E${l.index} equals ${l.energy.toFixed(5)}`).join('; '));
  }

  // Canvas plotting helpers. Every view preserves equal scales on x and y.
  function makeView(w, h, half, centerX = 0, centerY = 0) {
    const left = 39, right = 18, top = 24, bottom = 34;
    const scale = Math.min((w - left - right) / (2 * half), (h - top - bottom) / (2 * half));
    const cx = left + (w - left - right) / 2, cy = top + (h - top - bottom) / 2;
    return { scale, cx, cy, centerX, centerY, left, right: w - right, top, bottom: h - bottom,
      p: (x, y) => [cx + (x - centerX) * scale, cy - (y - centerY) * scale],
      inv: (px, py) => [centerX + (px - cx) / scale, centerY - (py - cy) / scale] };
  }
  function niceStep(size) {
    const power = 10 ** Math.floor(Math.log10(size));
    return [1, 2, 2.5, 5, 10].find(n => n * power >= size) * power;
  }
  function axes(ctx, w, h, view, labels = ['x / aᵦ', 'y / aᵦ'], grid = true) {
    const [xMin, yMax] = view.inv(view.left, view.top), [xMax, yMin] = view.inv(view.right, view.bottom);
    const step = niceStep((xMax - xMin) / 4.5);
    ctx.lineWidth = 0.6;
    ctx.font = '9px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    ctx.fillStyle = colors.muted;
    for (let x = Math.ceil(xMin / step) * step; x <= xMax + 1e-9; x += step) {
      const [px] = view.p(x, 0);
      if (grid) { ctx.strokeStyle = colors.grid; ctx.beginPath(); ctx.moveTo(px, view.top); ctx.lineTo(px, view.bottom); ctx.stroke(); }
      ctx.textAlign = 'center'; ctx.fillText(formatTick(x, step), px, view.bottom + 15);
    }
    for (let y = Math.ceil(yMin / step) * step; y <= yMax + 1e-9; y += step) {
      const [, py] = view.p(0, y);
      if (grid) { ctx.strokeStyle = colors.grid; ctx.beginPath(); ctx.moveTo(view.left, py); ctx.lineTo(view.right, py); ctx.stroke(); }
      ctx.textAlign = 'right'; ctx.fillText(formatTick(y, step), view.left - 7, py + 3);
    }
    ctx.textAlign = 'right'; ctx.fillStyle = colors.muted;
    ctx.fillText(labels[0], w - 16, h - 4);
    ctx.textAlign = 'left'; ctx.fillText(labels[1], 10, 13);
    const [ox, oy] = view.p(0, 0);
    if (ox > view.left && ox < view.right && oy > view.top && oy < view.bottom) {
      ctx.strokeStyle = colors.axis; ctx.beginPath(); ctx.moveTo(ox - 4, oy); ctx.lineTo(ox + 4, oy); ctx.moveTo(ox, oy - 4); ctx.lineTo(ox, oy + 4); ctx.stroke();
    }
  }
  function formatTick(x, step) {
    return Math.abs(x) < step * 1e-5 ? '0' : Number(x.toFixed(Math.max(0, 1 - Math.floor(Math.log10(step))))).toString();
  }
  function clip(ctx, view) { ctx.save(); ctx.beginPath(); ctx.rect(view.left, view.top, view.right - view.left, view.bottom - view.top); ctx.clip(); }
  function line(ctx, coords, ink, width = 1.3, dash = []) {
    ctx.strokeStyle = ink; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
    coords.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.stroke(); ctx.setLineDash([]);
  }
  function star(ctx, point, label, ink, radius) {
    const [x, y] = point;
    ctx.fillStyle = ink + '1c'; ctx.beginPath(); ctx.arc(x, y, radius + 5, 0, M.TAU); ctx.fill();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(x, y, radius, 0, M.TAU); ctx.fill();
    ctx.font = '10px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    ctx.fillStyle = colors.text; ctx.textAlign = 'left'; ctx.fillText(label, x + radius + 5, y - radius - 4);
  }
  function planet(ctx, point, view) {
    const [x, y] = point;
    const inside = x >= view.left && x <= view.right && y >= view.top && y <= view.bottom;
    const px = Math.max(view.left + 5, Math.min(view.right - 5, x));
    const py = Math.max(view.top + 5, Math.min(view.bottom - 5, y));
    ctx.fillStyle = colors.planet; ctx.beginPath(); ctx.arc(px, py, 3.6, 0, M.TAU); ctx.fill();
    if (!inside) {
      ctx.font = '9px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
      ctx.textAlign = px > view.cx ? 'right' : 'left';
      ctx.fillText('Planet beyond view', px > view.cx ? px - 8 : px + 8, Math.max(view.top + 12, py - 9));
    }
  }
  function pointHistory(frame) {
    const out = sim.history.map(p => M.transform(p.z, p.t, frame, config.mu));
    out.push(M.transform(sim.z, sim.t, frame, config.mu));
    return out;
  }
  function drawTrajectory(surface = canvasContext($('trajectory'))) {
    const { ctx, w, h } = surface;
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, w, h);
    const frame = $('frame').value;
    const history = pointHistory(frame);
    const current = history[history.length - 1];
    const need = Math.max(Math.abs(current[0]), Math.abs(current[1]));
    if (need > extent * 0.94) extent = Math.min(110, Math.max(extent, need * 1.2));
    const view = makeView(w, h, extent);
    const axisNames = frame === 'host' ? ['X / aᵦ', 'Y / aᵦ'] : frame === 'inertial' ? ['xᵢ / aᵦ', 'yᵢ / aᵦ'] : ['x / aᵦ', 'y / aᵦ'];
    axes(ctx, w, h, view, axisNames);
    clip(ctx, view);
    if (frame === 'inertial') {
      for (const r of [config.mu, 1 - config.mu]) {
        const circle = Array.from({ length: 161 }, (_, i) => view.p(r * Math.cos(i / 160 * M.TAU), r * Math.sin(i / 160 * M.TAU)));
        line(ctx, circle, colors.orbit, 0.7);
      }
    }
    if ($('reference').checked) {
      // A circle around a moving host is only a reference curve in its host-centered view.
      const center = config.kind === 'P' ? M.transform([0, 0], sim.t, frame, config.mu)
        : M.transform([-config.mu, 0], sim.t, frame, config.mu);
      const circle = Array.from({ length: 241 }, (_, i) => view.p(center[0] + config.radius * Math.cos(i / 240 * M.TAU), center[1] + config.radius * Math.sin(i / 240 * M.TAU)));
      line(ctx, circle, colors.reference, 0.9, [4, 5]);
    }
    line(ctx, history.map(p => view.p(...p)), colors.planet, 1.45);
    const start = view.p(...M.transform(sim.history[0].z, 0, frame, config.mu));
    ctx.strokeStyle = colors.planet; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(...start, 4, 0, M.TAU); ctx.stroke();
    star(ctx, view.p(...M.transform([-config.mu, 0], sim.t, frame, config.mu)), 'A', colors.gold, 6.4);
    star(ctx, view.p(...M.transform([1 - config.mu, 0], sim.t, frame, config.mu)), 'B', colors.coral, 4.7);
    ctx.restore();
    planet(ctx, view.p(...current), view);
    const cm = view.p(...M.transform([0, 0], sim.t, frame, config.mu));
    if (cm[0] > view.left && cm[0] < view.right && cm[1] > view.top && cm[1] < view.bottom) {
      ctx.strokeStyle = colors.guide; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cm[0] - 4, cm[1]); ctx.lineTo(cm[0] + 4, cm[1]); ctx.moveTo(cm[0], cm[1] - 4); ctx.lineTo(cm[0], cm[1] + 4); ctx.stroke();
    }
  }

  function buildHill(w, h) {
    const half = config.kind === 'P' ? Math.max(2, config.radius * 1.19) : 1.65;
    const view = makeView(w, h, half);
    const cache = document.createElement('canvas');
    cache.width = Math.max(1, Math.round(w)); cache.height = Math.max(1, Math.round(h));
    const ctx = cache.getContext('2d'); ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, w, h);
    const cols = Math.max(80, Math.min(250, Math.round(view.right - view.left)));
    const rows = Math.max(80, Math.min(250, Math.round(view.bottom - view.top)));
    const dx = (view.right - view.left) / cols, dy = (view.bottom - view.top) / rows;
    const values = Array.from({ length: rows + 1 }, () => new Float64Array(cols + 1));
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [x, y] = view.inv(view.left + i * dx, view.top + j * dy);
      values[j][i] = 2 * M.potential(x, y, config.mu) - sim.C0;
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const [x, y] = view.inv(view.left + (i + 0.5) * dx, view.top + (j + 0.5) * dy);
      const allowed = 2 * M.potential(x, y, config.mu) >= sim.C0;
      ctx.fillStyle = allowed ? colors.allowed : colors.forbidden;
      ctx.fillRect(view.left + i * dx, view.top + j * dy, dx + 0.5, dy + 0.5);
    }
    // Marching squares; ambiguous cells use their actual center sign.
    ctx.strokeStyle = colors.contour; ctx.lineWidth = 0.9; ctx.beginPath();
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const v = [values[j][i], values[j][i + 1], values[j + 1][i + 1], values[j + 1][i]];
      const corners = [[view.left + i * dx, view.top + j * dy], [view.left + (i + 1) * dx, view.top + j * dy],
        [view.left + (i + 1) * dx, view.top + (j + 1) * dy], [view.left + i * dx, view.top + (j + 1) * dy]];
      const hits = [];
      for (let edge = 0; edge < 4; edge++) {
        const next = (edge + 1) % 4;
        if ((v[edge] >= 0) !== (v[next] >= 0)) {
          const f = v[edge] / (v[edge] - v[next]);
          hits.push([corners[edge][0] + f * (corners[next][0] - corners[edge][0]), corners[edge][1] + f * (corners[next][1] - corners[edge][1])]);
        }
      }
      if (hits.length === 2) { ctx.moveTo(...hits[0]); ctx.lineTo(...hits[1]); }
      else if (hits.length === 4) {
        const [cx, cy] = view.inv(view.left + (i + 0.5) * dx, view.top + (j + 0.5) * dy);
        const middle = 2 * M.potential(cx, cy, config.mu) - sim.C0;
        const pairing = (middle >= 0) === (v[0] >= 0) ? [[0, 1], [2, 3]] : [[0, 3], [1, 2]];
        for (const [a, b] of pairing) { ctx.moveTo(...hits[a]); ctx.lineTo(...hits[b]); }
      }
    }
    ctx.stroke();
    return { cache, view, w, h, C0: sim.C0 };
  }
  function drawHill() {
    const { ctx, w, h } = canvasContext($('hill'));
    if (!hillCache || hillCache.w !== w || hillCache.h !== h || hillCache.C0 !== sim.C0) hillCache = buildHill(w, h);
    const view = hillCache.view;
    ctx.drawImage(hillCache.cache, 0, 0, w, h);
    axes(ctx, w, h, view, ['x / aᵦ', 'y / aᵦ'], false);
    clip(ctx, view);
    line(ctx, pointHistory('rotating').map(p => view.p(...p)), colors.planet + 'b0', 1.05);
    for (const point of points) {
      const [x, y] = view.p(point.x, point.y);
      ctx.strokeStyle = colors.lagrange; ctx.lineWidth = 0.9; ctx.beginPath();
      ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x - 3, y + 3); ctx.lineTo(x + 3, y - 3); ctx.stroke();
      ctx.fillStyle = colors.label; ctx.font = '9px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(point.name, x + 5, y + (point.name === 'L1' ? 14 : -6));
    }
    star(ctx, view.p(-config.mu, 0), 'A', colors.gold, 5.2);
    star(ctx, view.p(1 - config.mu, 0), 'B', colors.coral, 4.2);
    ctx.restore();
    planet(ctx, view.p(sim.z[0], sim.z[1]), view);
  }
  function drawJacobi() {
    const { ctx, w, h } = canvasContext($('jacobi'));
    ctx.clearRect(0, 0, w, h);
    const left = w < 380 ? 66 : 73, right = w - 12, top = 12, bottom = h - 29;
    const maxT = Math.max(0.1, sim.t / M.TAU), bound = Math.max(1e-13, sim.maxError * 1.35);
    const xp = t => left + (right - left) * t / M.TAU / maxT;
    const yp = e => (top + bottom) / 2 - e / bound * (bottom - top) / 2;
    ctx.font = '9px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    for (const value of [-bound, 0, bound]) {
      const y = yp(value); ctx.strokeStyle = value === 0 ? colors.zero : colors.grid; ctx.lineWidth = value === 0 ? 0.8 : 0.5;
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillStyle = colors.muted; ctx.fillText(value === 0 ? '0' : exponential(value, 1), left - 8, y + 3);
    }
    for (let i = 0; i <= 4; i++) {
      const x = left + i / 4 * (right - left);
      ctx.fillStyle = colors.muted; ctx.textAlign = 'center'; ctx.fillText((maxT * i / 4).toFixed(maxT > 10 ? 1 : 2), x, bottom + 15);
    }
    const sampled = sim.history.map(p => [xp(p.t), yp(p.error)]);
    sampled.push([xp(sim.t), yp(M.jacobi(sim.z, config.mu) - sim.C0)]);
    ctx.save(); ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
    line(ctx, sampled, colors.planet, 1.1); ctx.restore();
    ctx.textAlign = 'right'; ctx.fillStyle = colors.muted; ctx.fillText('Elapsed binary periods', right, h - 1);
  }
  function drawAll() { drawTrajectory(); drawHill(); drawJacobi(); }

  function saveTrajectory() {
    if (pendingReset) reset();
    setPlaying(false);
    drawTrajectory();
    const { width: w, height: h } = $('trajectory').getBoundingClientRect();
    const snapshot = document.createElement('canvas');
    snapshot.width = Math.round(w * 2); snapshot.height = Math.round(h * 2);
    const ctx = snapshot.getContext('2d');
    ctx.setTransform(snapshot.width / w, 0, 0, snapshot.height / h, 0, 0);
    ctx.font = '10px Raleway,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    drawTrajectory({ ctx, w, h });
    const example = presetKey === 'custom' ? config.kind.toLowerCase() : presetKey;
    const filename = `binary-orbit-${example}-${$('frame').value}-${(sim.t / M.TAU).toFixed(3)}-periods.png`;
    snapshot.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  function exportCSV() {
    sim.sample();
    const comment = [`# Binary Orbit Lab: planar circular restricted three-body problem`,
      `# ${JSON.stringify({ ...config, C0: sim.C0, rtol: sim.rtol, atol: sim.atol, frame: 'binary-rotating', sampling: 'decimated for long runs', maxAbsoluteJacobiErrorAllSteps: sim.maxError })}`,
      '# Units: binary separation=1, binary angular speed=1, binary period=2*pi',
      '# Speed factor applies to initial inertial tangential circular-speed estimate; planet mass=0',
      '# Circularized presets do not reproduce eccentric real systems',
      'time,binary_periods,x,y,vx_rotating,vy_rotating,C,C_minus_C0'];
    const rows = sim.history.map(p => [p.t, p.t / M.TAU, ...p.z, M.jacobi(p.z, config.mu), p.error].map(v => v.toPrecision(16)).join(','));
    const url = URL.createObjectURL(new Blob([[...comment, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `binary-orbit-${config.kind.toLowerCase()}-mu-${config.mu.toFixed(3)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function animate(now) {
    const dt = Math.min(0.08, (now - (lastFrame || now)) / 1000); lastFrame = now;
    if (!pendingReset && !sim.status && (playing || batchTarget !== null)) {
      const target = batchTarget ?? (playbackTarget += dt * Math.pow(10, +$('playback').value) * M.TAU);
      const deadline = performance.now() + 7;
      while (sim.t < target - 1e-12 && !sim.status && performance.now() < deadline) {
        if (!sim.step(target)) break;
      }
      // Avoid a growing playback backlog on slow devices.
      if (batchTarget === null && target - sim.t > 2 * M.TAU) playbackTarget = sim.t;
      if (batchTarget !== null && (sim.t >= batchTarget - 1e-10 || sim.status)) {
        batchTarget = null; playing = false; playbackTarget = sim.t; sim.sample(); updateUI();
      }
    }
    if (now - lastUI > 120) { updateUI(); lastUI = now; }
    if (!pendingReset && now - lastDraw > 32) { drawAll(); lastDraw = now; }
    requestAnimationFrame(animate);
  }

  document.querySelectorAll('[data-scenario-group]').forEach(button => button.addEventListener('click', () => {
    const group = button.dataset.scenarioGroup;
    applyPreset(group === 'custom' ? 'custom' : lastPreset[group]);
  }));
  $('scenario-options').addEventListener('click', event => {
    const button = event.target.closest('[data-preset]');
    if (button) applyPreset(button.dataset.preset);
  });
  // Roving tab stops, with arrow-key activation for both levels of tabs.
  for (const id of ['scenario-groups', 'scenario-options']) $(id).addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const buttons = [...$(id).querySelectorAll('[role="tab"]')], index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
      : (index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1) + buttons.length) % buttons.length;
    event.preventDefault(); buttons[next].click(); buttons[next].focus();
  });
  $('theme-toggle').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('binary-orbit-theme', theme); } catch {}
    readPalette(); updateThemeButton(); hillCache = null;
    updateUI(); drawAll();
  });
  for (const kind of ['P', 'S']) $('type-' + kind.toLowerCase()).addEventListener('click', () => {
    if (kind === config.kind) return;
    $('frame').value = kind === 'P' ? 'inertial' : 'host';
    changeConfig({ kind, radius: kind === 'P' ? 3 : 0.15 }, true);
  });
  paired('mu', 'mu-number', 'mu'); paired('radius', 'radius-number', 'radius'); paired('launch', 'launch-number', 'speed');
  $('phase').addEventListener('input', () => changeConfig({ phase: +$('phase').value }));
  $('play').addEventListener('click', () => {
    if (sim.status) { reset(); setPlaying(true); }
    else setPlaying(batchTarget === null && !playing);
  });
  $('reset').addEventListener('click', reset);
  $('batch').addEventListener('click', () => {
    if (pendingReset || sim.status) reset();
    playing = false; batchTarget = sim.t + 100 * M.TAU; updateUI();
  });
  $('playback').addEventListener('input', syncControls);
  $('frame').addEventListener('change', () => {
    const frame = $('frame').value;
    const coords = pointHistory(frame);
    extent = Math.max(frame === 'host' ? 0.25 : 1.25, config.radius * 1.2,
      ...coords.flatMap(p => [Math.abs(p[0]) * 1.12, Math.abs(p[1]) * 1.12]));
    drawAll();
  });
  $('reference').addEventListener('change', drawAll);
  $('export').addEventListener('click', exportCSV);
  $('save-trajectory').addEventListener('click', saveTrajectory);
  new ResizeObserver(() => { hillCache = null; if (sim) drawAll(); }).observe(document.querySelector('.workspace'));
  window.addEventListener('resize', () => { hillCache = null; drawAll(); });
  // Read-only accessors support reproducible browser checks and console inspection.
  window.orbitLab = { get simulation() { return sim; }, get config() { return { ...config }; },
    get playing() { return playing; }, get tracing() { return batchTarget !== null; },
    advance(periods) { setPlaying(false); sim.advanceTo(sim.t + periods * M.TAU); updateUI(); drawAll(); },
    applyPreset, redraw: drawAll };
  updateThemeButton(); reset(); requestAnimationFrame(animate);
  document.fonts.ready.then(drawAll);
})();
