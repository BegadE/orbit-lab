const assert = require('node:assert/strict');
const M = require('../two-body-physics.js');
const close = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);
const stateClose = (a, b, tol) => a.forEach((v, i) => close(v, b[i], tol));
for (const [key, e, E, apo] of [['circular', 0, -.5, 1], ['elliptical', .5, -.25, 3], ['parabolic', 1, 0, Infinity], ['hyperbolic', 1.5, .25, Infinity]]) {
  const z = M.initialState(M.PRESETS[key]), q = M.quantities(z), i = M.orbitInfo(z);
  assert.equal(i.type, key); close(i.eccentricity, e); close(i.energy, E); close(i.periapsis, 1);
  if (Number.isFinite(apo)) close(i.apoapsis, apo); else assert.equal(i.apoapsis, Infinity);
  close(q.radialKinetic + q.effective, q.energy); close(q.kinetic + q.potential, q.energy);
  close(-1 / i.periapsis + q.h ** 2 / (2 * i.periapsis ** 2), E);
}
// Compare against the independent analytic circular solution over several revolutions.
const circ = new M.Simulation(M.PRESETS.circular);
const tc = 5 * M.TAU + .37; circ.advanceTo(tc);
stateClose(circ.z, [Math.cos(tc), Math.sin(tc), -Math.sin(tc), Math.cos(tc)], 3e-9);
// Compare the ellipse at a quarter period with an independently solved Kepler equation.
const ell = new M.Simulation(M.PRESETS.elliptical); ell.advanceTo(ell.initial.period / 4);
let anomaly = Math.PI / 2;
for (let n = 0; n < 15; n++) anomaly -= (anomaly - .5 * Math.sin(anomaly) - Math.PI / 2) / (1 - .5 * Math.cos(anomaly));
const edot = Math.sqrt(1 / 8) / (1 - .5 * Math.cos(anomaly));
stateClose(ell.z, [2 * (Math.cos(anomaly) - .5), Math.sqrt(3) * Math.sin(anomaly), -2 * Math.sin(anomaly) * edot, Math.sqrt(3) * Math.cos(anomaly) * edot], 3e-10);
// Barker's equation gives the independent parabolic time of periapsis.
const para = new M.Simulation(M.PRESETS.parabolic), tp = Math.sqrt(2) * (2 + 8 / 3);
para.advanceTo(tp); stateClose(para.z, [1, 0, 0, Math.sqrt(2)], 4e-10);
para.advanceTo(2 * tp); close(Math.hypot(para.z[0], para.z[1]), 5, 2e-9); assert.ok(para.z[1] > 0);
// Hyperbolic Kepler equation, starting at r=5 and periapsis r=1.
const hyp = new M.Simulation(M.PRESETS.hyperbolic), H = Math.acosh(7 / 3);
const th = Math.sqrt(8) * (1.5 * Math.sinh(H) - H);
hyp.advanceTo(th); stateClose(hyp.z, [1, 0, 0, Math.sqrt(2.5)], 5e-10);
hyp.advanceTo(2 * th); close(Math.hypot(hyp.z[0], hyp.z[1]), 5, 3e-9); assert.ok(hyp.z[1] > 0);
// The COM reconstruction agrees with the unreduced Newton equations.
for (const beta of [.001, .1, .5]) {
  const z = [1.3, -.8, .2, .7], [r1, r2] = M.positions(z, beta, 'barycentric'), a = M.derivative(z).slice(2);
  for (let d = 0; d < 2; d++) {
    close((1 - beta) * r1[d] + beta * r2[d], 0);
    close(r2[d] - r1[d], z[d]);
    close(-beta * a[d], beta * z[d] / Math.hypot(z[0], z[1]) ** 3);
    close((1 - beta) * a[d], -(1 - beta) * z[d] / Math.hypot(z[0], z[1]) ** 3);
  }
}
// Long-run drift and step-size/tolerance convergence, including the zero-energy case.
for (const [key, c] of Object.entries(M.PRESETS)) {
  const a = new M.Simulation(c), b = new M.Simulation(c, { rtol: 2e-13, atol: 2e-15, maxStep: .04 });
  const t = key === 'circular' || key === 'elliptical' ? 10 * a.initial.period : 25;
  a.advanceTo(t); b.advanceTo(t);
  assert.equal(a.status, ''); assert.equal(b.status, '');
  assert.ok(a.maxEnergyError < 3e-10); assert.ok(a.maxAngularError < 3e-10);
  stateClose(a.z, b.z, 3e-7);
  assert.equal(a.initial.type, key);
  console.log(key, 'max |ΔE|', a.maxEnergyError, 'max |Δh|', a.maxAngularError);
}
const encounter = new M.Simulation({ ...M.PRESETS.circular, radius: .25, tangential: .2, radial: -2.5 });
encounter.advanceTo(1); assert.match(encounter.status, /Close-approach/);
const outer = new M.Simulation(M.PRESETS.hyperbolic, { outerLimit: 6 });
outer.advanceTo(30); assert.match(outer.status, /outer display limit/);
console.log('Two-body analytic, reduction, conservation, convergence, and event checks passed.');
