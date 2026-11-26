const assert = require('node:assert/strict');
const M = require('../physics.js');
const near = (a, b, tol, label) => assert.ok(Math.abs(a - b) < tol, `${label}: ${a} versus ${b} (tolerance ${tol})`);

// Energy-case classification reverses the C ordering; exact critical levels
// and equal-mass degeneracies must not be assigned to a finite open interval.
{
  const eq = M.equilibria(0.25), e = eq.map(p => -p.C / 2);
  const examples = [e[0] - 1, (e[0] + e[1]) / 2, (e[1] + e[2]) / 2, (e[2] + e[3]) / 2, e[3] + 1];
  examples.forEach((energy, i) => {
    const result = M.energyRegime(-2 * energy, eq);
    assert.equal(result.number, i + 1);
    assert.equal(result.energy, energy);
    assert.equal(result.boundary.length, 0);
    assert.ok(energy > result.current.lower && energy < result.current.upper);
  });
  eq.forEach((p, i) => {
    const result = M.energyRegime(p.C, eq);
    assert.equal(result.number, null);
    assert.ok(result.boundary.includes(i + 1));
  });
  assert.deepEqual(M.energyRegime(eq[3].C, eq).boundary, [4, 5]);
  const equal = M.equilibria(0.5), middle = -equal[1].C / 2;
  assert.ok(M.energyRegime(0, equal).degenerate);
  assert.deepEqual(M.energyRegime(equal[1].C, equal).boundary, [2, 3]);
  assert.equal(M.energyRegime(-2 * (middle - 1e-6), equal).number, 2);
  assert.equal(M.energyRegime(-2 * (middle + 1e-6), equal).number, 4);
  near(e[0], -1.935329401439718, 1e-12, 'E1 uses the app potential convention');
  near(e[3], -1.40625, 1e-12, 'E4 uses the app potential convention');
}

// Exact two-body limit, including velocity and the rotating/inertial transformation.
{
  const R = 2.4, cfg = { kind: 'P', mu: 0, radius: R, speed: 1, phase: 37 };
  const s = new M.Simulation(cfg).advanceTo(50 * M.TAU);
  const phase = cfg.phase * Math.PI / 180 + (R ** -1.5 - 1) * s.t;
  near(s.z[0], R * Math.cos(phase), 3e-8, 'Analytic rotating x');
  near(s.z[1], R * Math.sin(phase), 3e-8, 'Analytic rotating y');
  const inertial = M.inertialState(s.z, s.t);
  near(Math.hypot(...inertial.slice(0, 2)), R, 2e-9, 'Circular radius');
  near(Math.hypot(...inertial.slice(2)), Math.sqrt(1 / R), 2e-9, 'Circular speed');
  assert.ok(s.maxError < 1e-9);
}

// The S launch must include the host's inertial translational velocity.
for (const kind of ['P', 'S']) for (const phase of [0, 63, 180, 271]) {
  const mu = 0.23, radius = kind === 'P' ? 3.1 : 0.13, speed = 0.82;
  const cfg = { kind, mu, radius, speed, phase }, z = M.initialState(cfg);
  const inertial = M.inertialState(z, 0);
  const vx = inertial[2], vy = inertial[3] + (kind === 'S' ? mu : 0);
  near(Math.hypot(vx, vy), speed * Math.sqrt((kind === 'S' ? 1 - mu : 1) / radius), 1e-13, 'Inertial relative launch speed');
  near(Math.hypot(z[0] + (kind === 'S' ? mu : 0), z[1]), radius, 1e-14, 'Initial radius');
}

// The RHS matches a finite-difference gradient of the independently evaluated Ω.
for (const [x, y, u, v] of [[2.2, 1.1, 0.3, -0.4], [-0.2, 0.14, 2, 0.4], [0.4, -0.6, -1, 0.1]]) {
  const mu = 0.25, eps = 1e-6, d = M.derivative([x, y, u, v], mu);
  const gx = (M.potential(x + eps, y, mu) - M.potential(x - eps, y, mu)) / (2 * eps);
  const gy = (M.potential(x, y + eps, mu) - M.potential(x, y - eps, mu)) / (2 * eps);
  near(d[2] - 2 * v, gx, 5e-8, 'Potential x gradient');
  near(d[3] + 2 * u, gy, 5e-8, 'Potential y gradient');
}

// Independent inertial-frame Newtonian RK4 integration, with analytically moving stars.
// Agreement checks the rotating fictitious forces and full history transformations.
function inertialRHS(t, z, mu) {
  const c = Math.cos(t), s = Math.sin(t);
  let ax = 0, ay = 0;
  for (const [mass, r] of [[1 - mu, -mu], [mu, 1 - mu]]) {
    const dx = r * c - z[0], dy = r * s - z[1], r3 = Math.hypot(dx, dy) ** 3;
    ax += mass * dx / r3; ay += mass * dy / r3;
  }
  return [z[2], z[3], ax, ay];
}
function referenceInertial(z, mu, duration) {
  const steps = 12000, h = duration / steps;
  for (let i = 0; i < steps; i++) {
    const t = i * h, a = inertialRHS(t, z, mu);
    const b = inertialRHS(t + h / 2, z.map((v, d) => v + h * a[d] / 2), mu);
    const c = inertialRHS(t + h / 2, z.map((v, d) => v + h * b[d] / 2), mu);
    const d = inertialRHS(t + h, z.map((v, j) => v + h * c[j]), mu);
    z = z.map((v, j) => v + h * (a[j] + 2 * b[j] + 2 * c[j] + d[j]) / 6);
  }
  return z;
}
for (const key of ['p', 's']) {
  const cfg = M.PRESETS[key], duration = 0.5;
  const result = new M.Simulation(cfg).advanceTo(duration);
  const reference = referenceInertial(M.inertialState(M.initialState(cfg), 0), cfg.mu, duration);
  M.inertialState(result.z, duration).forEach((v, i) => near(v, reference[i], 2e-9, `Independent ${key} inertial comparison ${i}`));
}

for (const mu of [0.001, 0.1, 0.25, 0.5]) {
  const eq = M.equilibria(mu);
  assert.equal(eq.length, 5);
  for (const p of eq) {
    const d = M.derivative([p.x, p.y, 0, 0], mu);
    near(d[2], 0, 2e-11, `${p.name} equilibrium x`);
    near(d[3], 0, 2e-11, `${p.name} equilibrium y`);
  }
  near(eq[3].C, 3 - mu + mu * mu, 1e-13, 'Analytic triangular Jacobi value');
}

// Reference preset values independently calculated in the project discussion.
near(M.jacobi(M.initialState(M.PRESETS.kepler), M.PRESETS.kepler.mu), 3.877437102461072, 1e-12, 'Kepler circularized C');
near(M.jacobi(M.initialState(M.PRESETS.gamma), M.PRESETS.gamma.mu), 8.808523406509272, 1e-12, 'Gamma circularized C');

for (const key of ['p', 's', 'kepler', 'gamma']) {
  const s = new M.Simulation(M.PRESETS[key]).advanceTo(100 * M.TAU);
  assert.equal(s.status, '', `${key} reference run should finish without an event`);
  near(s.t, 100 * M.TAU, 1e-10, `${key} final time`);
  assert.ok(s.maxError < 1e-8, `${key} max |ΔC| = ${s.maxError}`);
  assert.ok(s.history.length <= 12000);
  assert.equal(s.history[0].t, 0);
  assert.equal(s.history[s.history.length - 1].t, s.t);
  console.log(`PASS ${key}: 100 binary periods, max |ΔC|=${s.maxError.toExponential(3)}, ${s.accepted} steps`);
}

{
  const tight = new M.Simulation(M.PRESETS.s).advanceTo(2 * M.TAU);
  const loose = new M.Simulation(M.PRESETS.s, { rtol: 2e-8, atol: 2e-10 }).advanceTo(2 * M.TAU);
  assert.ok(tight.maxError < loose.maxError / 100, 'Tighter tolerances must improve Jacobi conservation');
  const encounter = new M.Simulation({ ...M.PRESETS.s, radius: 0.005 });
  assert.equal(encounter.outcome, 'encounter');
  assert.equal(encounter.step(), false);
  const cold = new M.Simulation({ ...M.PRESETS.s, speed: 0 }).advanceTo(5);
  assert.equal(cold.outcome, 'encounter', 'Radial fall should hit the diagnostic cutoff');
  assert.ok(cold.z.every(Number.isFinite));
  const eq = M.equilibria(0.25);
  assert.match(M.topology(eq[0].C + 0.1, eq), /three separate/);
  assert.match(M.topology(eq[3].C - 0.1, eq), /No forbidden/);
}
console.log('PASS analytic limit, launch conversion, potential gradients, independent inertial integration, all five equilibria, reference energies, conservation, convergence and close-encounter handling.');
