/* Exact two-body reduction, integrated in relative Cartesian coordinates.
 * Units: G(m1+m2)=1. Energies and angular momenta are per unit reduced mass.
 * The mass fraction changes barycentric positions, not the relative equation.
 */
(function (root) {
  'use strict';
  const TAU = 2 * Math.PI, GM = 1;
  const PRESETS = {
    circular: { name: 'Circular', radius: 1, tangential: 1, radial: 0, phase: 0, fraction: 0.1 },
    elliptical: { name: 'Elliptical', radius: 1, tangential: Math.sqrt(1.5), radial: 0, phase: 0, fraction: 0.1 },
    parabolic: { name: 'Parabolic', radius: 5, tangential: Math.sqrt(0.4), radial: -Math.sqrt(1.6), phase: 360 - Math.acos(-0.6) * 180 / Math.PI, fraction: 0.1 },
    hyperbolic: { name: 'Hyperbolic', radius: 5, tangential: Math.sqrt(0.5), radial: -2, phase: 360 - Math.acos(-1 / 3) * 180 / Math.PI, fraction: 0.1 }
  };
  function initialState(c) {
    if (!(c.radius > 0) || ![c.radius, c.tangential, c.radial, c.phase, c.fraction].every(Number.isFinite)
      || c.fraction <= 0 || c.fraction > 0.5 || c.tangential <= 0) throw new Error('Invalid two-body initial conditions.');
    const phi = c.phase * Math.PI / 180, co = Math.cos(phi), si = Math.sin(phi), vc = Math.sqrt(GM / c.radius);
    return [c.radius * co, c.radius * si, vc * (c.radial * co - c.tangential * si), vc * (c.radial * si + c.tangential * co)];
  }
  function derivative(z) {
    const r = Math.hypot(z[0], z[1]), f = GM / (r * r * r);
    return [z[2], z[3], -f * z[0], -f * z[1]];
  }
  function quantities(z) {
    const [x, y, vx, vy] = z, r = Math.hypot(x, y), h = x * vy - y * vx;
    const radialVelocity = (x * vx + y * vy) / r;
    const kinetic = 0.5 * (vx * vx + vy * vy), potential = -GM / r;
    const radialKinetic = 0.5 * radialVelocity * radialVelocity;
    const angularKinetic = h * h / (2 * r * r);
    const ex = vy * h / GM - x / r, ey = -vx * h / GM - y / r;
    return { r, h, radialVelocity, kinetic, potential, energy: kinetic + potential,
      radialKinetic, angularKinetic, effective: potential + angularKinetic, eccentricity: Math.hypot(ex, ey), ex, ey };
  }
  function orbitInfo(z) {
    const q = quantities(z), eps = 2e-12 * GM / q.r;
    const type = q.eccentricity < 1e-10 ? 'circular' : Math.abs(q.energy) < eps ? 'parabolic' : q.energy < 0 ? 'elliptical' : 'hyperbolic';
    const e = type === 'circular' ? 0 : type === 'parabolic' ? 1 : q.eccentricity;
    const p = q.h * q.h / GM, periapsis = p / (1 + e), apoapsis = e < 1 ? p / (1 - e) : Infinity;
    const a = type === 'parabolic' ? Infinity : -GM / (2 * q.energy);
    return { ...q, type, eccentricity: e, p, periapsis, apoapsis, a,
      orientation: e < 1e-10 ? Math.atan2(z[1], z[0]) : Math.atan2(q.ey, q.ex),
      period: e < 1 ? TAU * Math.sqrt(a ** 3 / GM) : Infinity,
      circularRadius: p, minimum: -GM * GM / (2 * q.h * q.h) };
  }
  function positions(z, fraction, frame = 'relative') {
    if (frame === 'relative') return [[0, 0], [z[0], z[1]]];
    return [[-fraction * z[0], -fraction * z[1]], [(1 - fraction) * z[0], (1 - fraction) * z[1]]];
  }
  function conic(info, limit = 20, count = 800) {
    let end = Math.PI;
    if (info.eccentricity >= 1) end = Math.acos(Math.max(-1, Math.min(1, (info.p / Math.max(limit, info.periapsis * 1.01) - 1) / info.eccentricity)));
    const co = Math.cos(info.orientation), si = Math.sin(info.orientation), points = [];
    for (let i = 0; i <= count; i++) {
      const nu = -end + 2 * end * i / count, r = info.p / (1 + info.eccentricity * Math.cos(nu));
      const x = r * Math.cos(nu), y = r * Math.sin(nu);
      points.push([co * x - si * y, si * x + co * y]);
    }
    return points;
  }
  const A = [[], [1 / 5], [3 / 40, 9 / 40], [44 / 45, -56 / 15, 32 / 9],
    [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
    [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]];
  const B4 = [5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40];
  function trial(z, h, rtol, atol) {
    const k = [derivative(z)]; let next;
    for (let i = 1; i < 7; i++) {
      next = z.map((v, d) => v + h * A[i].reduce((s, a, j) => s + a * k[j][d], 0));
      k.push(derivative(next));
    }
    let error = 0;
    for (let d = 0; d < 4; d++) {
      const fourth = z[d] + h * B4.reduce((s, b, j) => s + b * k[j][d], 0);
      error = Math.max(error, Math.abs(next[d] - fourth) / (atol + rtol * Math.max(Math.abs(z[d]), Math.abs(next[d]))));
    }
    return { next, error };
  }
  class Simulation {
    constructor(config, options = {}) {
      this.config = { ...config }; this.z = initialState(config); this.initial = orbitInfo(this.z);
      this.t = 0; this.h = 0.005; this.rtol = options.rtol ?? 2e-12; this.atol = options.atol ?? 2e-14;
      this.maxStep = options.maxStep ?? 0.08; this.cutoff = options.cutoff ?? 0.005; this.outerLimit = options.outerLimit ?? 50;
      this.maxEnergyError = 0; this.maxAngularError = 0; this.accepted = 0; this.rejected = 0;
      this.status = ''; this.history = []; this.sampleEvery = Math.max(0.002, Math.min(0.04, 0.03 * Math.sqrt(this.initial.periapsis ** 3 / GM)));
      this.nextSample = this.sampleEvery; this.sample(); this.checkEvent();
    }
    sample() {
      const p = { t: this.t, z: [...this.z], ...quantities(this.z) };
      if (this.history.length && Math.abs(this.history.at(-1).t - this.t) < 1e-12) this.history[this.history.length - 1] = p;
      else this.history.push(p);
      if (this.history.length > 10000) { this.history = this.history.filter((_, i, a) => i % 2 === 0 || i === a.length - 1); this.sampleEvery *= 2; }
    }
    checkEvent() {
      const q = quantities(this.z);
      if (!this.z.every(Number.isFinite)) this.status = 'Numerical failure; reset the initial conditions.';
      else if (q.r <= this.cutoff) this.status = `Close-approach cutoff at r = ${this.cutoff}. This is a numerical limit, not a physical body radius.`;
      else if (q.r >= this.outerLimit && q.radialVelocity > 0) this.status = `Stopped at the outer display limit, r = ${this.outerLimit}. The orbit type is determined by its initial energy.`;
      return !!this.status;
    }
    step(target = Infinity) {
      if (this.status || target <= this.t + 1e-13) return false;
      const r = Math.hypot(this.z[0], this.z[1]);
      let h = Math.min(this.h, this.maxStep, 0.08 * Math.sqrt(r ** 3 / GM), target - this.t);
      for (let tries = 0; tries < 35; tries++) {
        if (h < 1e-13) { this.status = 'Minimum integration step reached; reset the initial conditions.'; return false; }
        const out = trial(this.z, h, this.rtol, this.atol);
        if (Number.isFinite(out.error) && out.error <= 1 && out.next.every(Number.isFinite)) {
          this.z = out.next; this.t += h; this.accepted++;
          this.h = Math.min(this.maxStep, h * Math.max(0.2, Math.min(4, out.error ? 0.9 * out.error ** -0.2 : 4)));
          const q = quantities(this.z);
          this.maxEnergyError = Math.max(this.maxEnergyError, Math.abs(q.energy - this.initial.energy));
          this.maxAngularError = Math.max(this.maxAngularError, Math.abs(q.h - this.initial.h));
          if (this.t >= this.nextSample - 1e-12) { this.sample(); this.nextSample = this.t + this.sampleEvery; }
          if (this.checkEvent()) this.sample();
          return true;
        }
        this.rejected++; h *= Number.isFinite(out.error) ? Math.max(0.1, Math.min(0.5, 0.9 * out.error ** -0.2)) : 0.2;
      }
      this.status = 'Integration error control failed; reset the initial conditions.'; return false;
    }
    advanceTo(target, budget = 2000000) {
      let count = 0;
      while (this.t < target - 1e-12 && !this.status && count++ < budget) if (!this.step(target)) break;
      if (count >= budget) throw new Error('Two-body integration budget exceeded.');
      this.sample(); return this;
    }
  }
  const api = { GM, TAU, PRESETS, initialState, derivative, quantities, orbitInfo, positions, conic, Simulation };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TwoBody = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
