/* Planar circular restricted three-body problem. No DOM or dependencies.
 * Units: a_binary = n_binary = G(M_A+M_B) = 1; P_binary = 2 pi.
 * State: [x, y, vx, vy] in the barycentric binary-rotating frame.
 * Integration: Dormand-Prince embedded Runge-Kutta 5(4), adaptive steps.
 */
(function (root) {
  'use strict';
  const TAU = 2 * Math.PI;
  const PRESETS = {
    p: { name: 'P-type · unequal stars', kind: 'P', mu: 0.25, radius: 3, speed: 1, phase: 0 },
    s: { name: 'S-type · unequal stars', kind: 'S', mu: 0.25, radius: 0.15, speed: 1, phase: 0 },
    kepler: { name: 'Kepler-16-like', kind: 'P', mu: 0.20255 / (0.6897 + 0.20255), radius: 0.7048 / 0.22431, speed: 1, phase: 0, binaryAU: 0.22431 },
    gamma: { name: 'γ Cephei-like', kind: 'S', mu: 0.396 / (1.26 + 0.396), radius: 1.978 / 20.07, speed: 1, phase: 0, binaryAU: 20.07 }
  };

  function potential(x, y, mu) {
    return 0.5 * (x * x + y * y) + (1 - mu) / Math.hypot(x + mu, y)
      + (mu ? mu / Math.hypot(x - 1 + mu, y) : 0);
  }
  function jacobi(z, mu) {
    return 2 * potential(z[0], z[1], mu) - z[2] * z[2] - z[3] * z[3];
  }
  function derivative(z, mu) {
    const [x, y, u, v] = z;
    const a2 = (x + mu) ** 2 + y * y, b2 = (x - 1 + mu) ** 2 + y * y;
    const fa = (1 - mu) / (a2 * Math.sqrt(a2));
    const fb = mu ? mu / (b2 * Math.sqrt(b2)) : 0;
    return [u, v, 2 * v + x - fa * (x + mu) - fb * (x - 1 + mu),
      -2 * u + y - (fa + fb) * y];
  }
  function initialState({ kind, mu, radius, speed = 1, phase = 0 }) {
    if (!['P', 'S'].includes(kind) || !(mu >= 0 && mu <= 0.5) || !(radius > 0)
      || ![mu, radius, speed, phase].every(Number.isFinite)) throw new Error('Invalid initial conditions.');
    const phi = phase * Math.PI / 180, c = Math.cos(phi), s = Math.sin(phi);
    const center = kind === 'S' ? -mu : 0;
    // Speed multiplier applies to INERTIAL motion relative to the chosen center.
    // Subtract the binary-frame rotation, including the host's translation.
    const relativeRotatingSpeed = speed * Math.sqrt((kind === 'S' ? 1 - mu : 1) / radius) - radius;
    return [center + radius * c, radius * s, -relativeRotatingSpeed * s, relativeRotatingSpeed * c];
  }
  function transform(z, t, frame, mu) {
    if (frame === 'host') return [z[0] + mu, z[1]];
    if (frame !== 'inertial') return [z[0], z[1]];
    const c = Math.cos(t), s = Math.sin(t);
    return [c * z[0] - s * z[1], s * z[0] + c * z[1]];
  }
  function inertialState(z, t) {
    const xy = transform(z, t, 'inertial', 0);
    const c = Math.cos(t), s = Math.sin(t), u = z[2] - z[1], v = z[3] + z[0];
    return [...xy, c * u - s * v, s * u + c * v];
  }
  function equilibria(mu) {
    if (!(mu > 0 && mu <= 0.5)) return [];
    const fx = x => derivative([x, 0, 0, 0], mu)[2];
    const bisect = (a, b) => {
      let fa = fx(a);
      for (let i = 0; i < 85; i++) {
        const m = (a + b) / 2, fm = fx(m);
        if (fa * fm <= 0) b = m;
        else { a = m; fa = fm; }
      }
      return (a + b) / 2;
    };
    const eps = 1e-9;
    return [
      [bisect(-mu + eps, 1 - mu - eps), 0],
      [bisect(1 - mu + eps, 4), 0],
      [bisect(-4, -mu - eps), 0],
      [0.5 - mu, Math.sqrt(3) / 2], [0.5 - mu, -Math.sqrt(3) / 2]
    ].map(([x, y], i) => ({ name: `L${i + 1}`, x, y, C: 2 * potential(x, y, mu) }));
  }
  function topology(C, points) {
    const [l1, l2, l3, l4] = points;
    const eps = 2e-10 * Math.max(1, ...points.map(p => Math.abs(p.C / 2)));
    if (points.some(p => Math.abs(C - p.C) <= eps)) return 'At an equilibrium energy threshold; a passage is pinched to zero width or a forbidden region is just disappearing.';
    if (C > l1.C) return 'L₁ closed · three separate allowed regions: one around each star, plus the exterior.';
    if (C > l2.C) return 'L₁ open · the stellar neighbourhoods connect; the exterior remains separate.';
    if (C > l3.C) return 'L₁ and L₂ open · a passage connects the stellar neighbourhoods to the exterior.';
    if (C > l4.C) return 'All three collinear passages open · forbidden regions still remain.';
    return 'No forbidden region at this Jacobi value; the entire plane is energetically accessible.';
  }

  // Energy intervals use the SAME zero of Ω as the dynamics (no additive shift).
  // E4=E5 always; E2=E3 for equal stellar masses. Thresholds are not open cases.
  function energyRegime(C, points) {
    const energy = -C / 2;
    const levels = points.map((p, i) => ({ index: i + 1, energy: -p.C / 2, C: p.C }));
    const eps = 1e-10 * Math.max(1, ...levels.map(p => Math.abs(p.energy)));
    const [e1, e2, e3, e4] = levels.map(p => p.energy);
    const cases = [
      { number: 1, title: 'Three separate regions', lower: -Infinity, upper: e1,
        interval: 'E_J<E_1', jacobiInterval: 'C>C_1',
        description: 'The neighbourhoods of A and B and the exterior are disconnected. The initial location determines which component the orbit can access.' },
      { number: 2, title: 'Stellar neighbourhoods connected', lower: e1, upper: e2,
        interval: 'E_1<E_J<E_2', jacobiInterval: 'C_2<C<C_1',
        description: 'The passage near L₁ is open between the stellar neighbourhoods. The exterior remains disconnected.' },
      { number: 3, title: 'Exterior passage open', lower: e2, upper: e3,
        interval: 'E_2<E_J<E_3', jacobiInterval: 'C_3<C<C_2',
        description: 'The L₁ and L₂ passages are open. The stellar neighbourhoods can connect to the exterior through L₂.' },
      { number: 4, title: 'All collinear passages open', lower: e3, upper: e4,
        interval: 'E_3<E_J<E_4', jacobiInterval: 'C_4<C<C_3',
        description: 'The passage near L₃ also opens. Forbidden regions remain, but all three collinear passages are accessible.' },
      { number: 5, title: 'No forbidden region', lower: e4, upper: Infinity,
        interval: 'E_J>E_4=E_5', jacobiInterval: 'C<C_4=C_5',
        description: 'No forbidden region remains in the plane at this energy. This alone does not establish a stable orbit.' }
    ];
    const boundary = levels.filter(p => Math.abs(energy - p.energy) <= eps).map(p => p.index);
    const number = boundary.length ? null : energy < e1 ? 1 : energy < e2 ? 2 : energy < e3 ? 3 : energy < e4 ? 4 : 5;
    return { energy, levels, cases, number, boundary, degenerate: Math.abs(e2 - e3) <= eps,
      current: number ? cases[number - 1] : null };
  }

  // Dormand-Prince tableau. Fifth-order propagation with embedded fourth-order error.
  const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9],
    [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
    [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
  const B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];
  function rkTrial(z, h, mu, rtol, atol) {
    const k = [derivative(z, mu)];
    let next;
    for (let stage = 1; stage < 7; stage++) {
      next = z.map((v, d) => v + h * A[stage].reduce((sum, a, j) => sum + a * k[j][d], 0));
      k.push(derivative(next, mu));
    }
    let error = 0;
    for (let d = 0; d < 4; d++) {
      const fourth = z[d] + h * B4.reduce((sum, b, j) => sum + b * k[j][d], 0);
      error = Math.max(error, Math.abs(next[d] - fourth) / (atol + rtol * Math.max(Math.abs(z[d]), Math.abs(next[d]))));
    }
    return { next, error };
  }
  class Simulation {
    constructor(config, options = {}) {
      this.config = { ...config };
      this.z = initialState(config);
      this.t = 0;
      this.C0 = jacobi(this.z, config.mu);
      this.rtol = options.rtol ?? 2e-13;
      this.atol = options.atol ?? 2e-15;
      this.cutoff = options.cutoff ?? 0.01;
      this.maxStep = options.maxStep ?? 0.06;
      this.h = Math.min(0.005, this.maxStep);
      this.accepted = 0; this.rejected = 0; this.maxError = 0;
      this.status = ''; this.outcome = '';
      this.sampleEvery = Math.min(0.025, 0.04 * Math.sqrt(config.radius ** 3 / (config.kind === 'S' ? 1 - config.mu : 1)));
      this.nextSample = this.sampleEvery;
      this.history = [];
      this.sample();
      this.checkEvent();
    }
    sample() {
      const error = jacobi(this.z, this.config.mu) - this.C0;
      const point = { t: this.t, z: [...this.z], error };
      if (this.history.length && Math.abs(this.history[this.history.length - 1].t - this.t) < 1e-12) this.history[this.history.length - 1] = point;
      else this.history.push(point);
      if (this.history.length > 12000) {
        this.history = this.history.filter((p, i, arr) => i % 2 === 0 || i === arr.length - 1);
        this.sampleEvery *= 2;
      }
    }
    checkEvent() {
      const [x, y, u, v] = this.z, mu = this.config.mu;
      const da = Math.hypot(x + mu, y), db = Math.hypot(x - 1 + mu, y);
      if (![...this.z, this.C0].every(Number.isFinite)) {
        this.status = 'Numerical failure. Reset or choose a less extreme initial condition.'; this.outcome = 'numerical';
      } else if (Math.min(da, db) <= this.cutoff) {
        this.status = `Close-encounter cutoff at star ${da < db ? 'A' : 'B'} (0.01 aᵦ). This is not a physical collision radius.`; this.outcome = 'encounter';
      } else {
        const R = Math.hypot(x, y);
        if (R > 100) {
          const E = 0.5 * ((u - y) ** 2 + (v + x) ** 2) - (1 - mu) / da - mu / db;
          this.status = x * u + y * v > 0 && E > 0
            ? 'Ejection criterion reached: beyond 100 aᵦ, outward motion and positive far-field energy.'
            : 'Outer integration limit reached (100 aᵦ). Escape has not been established.';
          this.outcome = 'outer';
        }
      }
      return !!this.status;
    }
    step(limit = Infinity) {
      if (this.status) return false;
      if (!(limit > this.t + 1e-13)) return false;
      const mu = this.config.mu;
      const da = Math.hypot(this.z[0] + mu, this.z[1]);
      const db = Math.hypot(this.z[0] - 1 + mu, this.z[1]);
      // A local dynamical-timescale ceiling supplements the embedded error control.
      const local = 0.08 * Math.min(Math.sqrt(da ** 3 / (1 - mu)), mu ? Math.sqrt(db ** 3 / mu) : Infinity);
      let h = Math.min(this.h, this.maxStep, local, limit - this.t);
      for (let attempt = 0; attempt < 35; attempt++) {
        if (!(h > 1e-13)) {
          this.status = 'Minimum numerical step reached; the trajectory needs closer numerical inspection.'; this.outcome = 'numerical'; this.sample(); return false;
        }
        const { next, error } = rkTrial(this.z, h, mu, this.rtol, this.atol);
        if (Number.isFinite(error) && error <= 1 && next.every(Number.isFinite)) {
          this.z = next; this.t += h; this.accepted++;
          this.h = Math.min(this.maxStep, h * Math.min(4, Math.max(0.2, error ? 0.9 * error ** -0.2 : 4)));
          this.maxError = Math.max(this.maxError, Math.abs(jacobi(this.z, mu) - this.C0));
          if (this.t >= this.nextSample - 1e-12) {
            this.sample(); this.nextSample = this.t + this.sampleEvery;
          }
          if (this.checkEvent()) this.sample();
          return true;
        }
        this.rejected++;
        h *= Number.isFinite(error) ? Math.max(0.1, Math.min(0.5, 0.9 * error ** -0.2)) : 0.2;
      }
      this.status = 'Error control could not accept a step; integration stopped.'; this.outcome = 'numerical'; this.sample(); return false;
    }
    advanceTo(target, maxSteps = 2000000) {
      let count = 0;
      while (this.t < target - 1e-12 && !this.status && count++ < maxSteps) {
        if (!this.step(target)) break;
      }
      if (count >= maxSteps && !this.status) throw new Error('Integration step budget exceeded.');
      this.sample();
      return this;
    }
  }
  const api = { TAU, PRESETS, potential, jacobi, derivative, initialState, transform, inertialState, equilibria, topology, energyRegime, rkTrial, Simulation };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CR3BP = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
