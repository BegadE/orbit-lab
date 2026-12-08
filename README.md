# Orbit Lab

An interactive classical mechanics lab for exploring two-body orbits and planetary trajectories in binary star systems.

**[Launch the simulator](https://begade.github.io/orbit-lab/)** · **[About the project](https://begade.github.io/rocky/projects/orbit-lab/)**

![Orbit Lab showing trajectories, Hill regions and Jacobi energy](docs/screenshot.webp)

## Explore

- **Two-body system:** circular, elliptical, parabolic and hyperbolic examples, effective potential, turning points and kinetic/potential energy exchange.
- **Binary-star system:** P-type and S-type massless-planet trajectories, stellar mass ratio and launch controls, inertial and rotating frames, Hill regions and Jacobi conservation.
- Light/dark themes, local LaTeX rendering, PNG snapshots and CSV exports.

All numerical integration runs in the browser. There is no server, analytics, account or external API requirement.

## Run locally

Open `index.html` directly, or run:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Visit `http://127.0.0.1:8765/`. Both HTML pages use relative asset links and work under the GitHub Pages `/orbit-lab/` subpath.

## Checks

Node.js is sufficient for the numerical checks:

```sh
npm test
```

For browser checks, install the development dependency with `npm install`, install Chrome if needed, start the local server, and set the binary-test URL:

```sh
ORBITS_RESTRICTED_URL=http://127.0.0.1:8765/ npm run test:browser
```

The GitHub Actions workflow runs numerical checks and publishes only the runtime app files to Pages. The working report, raw simulation datasets and temporary outputs are not part of this repository or the published app.

## Third-party notices

Bundled Raleway font and KaTeX retain their upstream licenses in `assets/fonts/OFL-Raleway.txt` and `vendor/katex/LICENSE`. See the documentation below for the physical model, assumptions and numerical limitations.

## Two-body tab

The top navigation switches between **Two-body system** (`two-body.html`) and the existing **Binary-star system** (`index.html`). Both work offline and share Raleway typography, light/dark themes, and PNG exports.

The two-body view follows the central-force and effective-potential construction in the supplied `dynrel.pdf`, §§4.2–4.3. It numerically integrates the exact relative equation `r̈ = −G(m1+m2)r/r³` and reconstructs both bodies about their common centre of mass. The alternative relative view holds body 1 at the coordinate origin. Changing the mass fraction at fixed total mass changes those barycentric positions, while leaving the relative dynamics unchanged.

All energies on this tab are **per unit reduced mass**: `ε = K + u`, with `u = −GM/r`, `u_eff = −GM/r + ℓ²/(2r²)`, and `ε = ṙ²/2 + u_eff`. The blue particle marker moves on `u_eff`; the coral marker moves on the true gravitational potential. The vertical gap from the blue marker to the fixed initial energy line is radial kinetic energy. Shading marks the radially allowed interval, and the energy-history plot shows kinetic and gravitational potential energy exchanging while their sum stays constant.

| Example | Eccentricity | Initial separation | Initial specific energy | Turning points |
|---|---|---|---|---|
| Circular | 0 | 1 | −0.5 | r = 1 fixed |
| Elliptical | 0.5 | 1 | −0.25 | r = 1 and 3 |
| Parabolic | 1 | 5, incoming | 0 | periapsis 1, no outer turning point |
| Hyperbolic | 1.5 | 5, incoming | +0.25 | periapsis 1, no outer turning point |

The circular and elliptical examples start at periapsis. Both open examples start on approach so their potential energy first decreases, then increases after periapsis. Their radial and tangential launch velocities and initial angles are shown in the controls. Editing any launch condition restarts the run and reclassifies its conic using the initial invariants; an initially parabolic orbit is not relabelled because of small integration drift.

Time is displayed in **reference periods**, `Tref = 2π`, the circular period at separation 1 when `GM=1`. This avoids assigning an orbital period to an open trajectory. **Trace one orbit** advances a bound example by its actual period. **Trace fly-by** follows an incoming open example through closest approach to an outgoing separation of at least 8. Pause, reset, playback speed, conic-reference visibility, both PNG exports, and CSV export are available. PNG export pauses the simulation and renders at twice the displayed resolution.

`two-body-physics.js` implements adaptive Dormand–Prince RK5(4), with `rtol=2e−12`, `atol=2e−14`, maximum time step 0.08 and a local dynamical-time ceiling. Energy and angular-momentum drift are tracked at every accepted step. Histories longer than 10,000 points are decimated. Integration stops at a numerical separation cutoff of 0.005 or an outward display limit of 50; neither is a physical stellar radius. The analytic conic is a reference curve, not the animated trajectory.

Run the two-body checks from the repository root:

```sh
node tests/two-body.test.cjs
node tests/two-body.browser.test.cjs
```

The numerical checks compare with the analytic circular solution, the elliptic Kepler equation, Barker's parabolic time-of-flight equation, and the hyperbolic Kepler equation. They also check centre-of-mass reconstruction, long-run conservation, convergence, and integration cutoffs. Browser checks cover all four presets, complete orbit/fly-by traces, custom controls, both frames, PNG/CSV export, light/dark mode, offline navigation back to the binary model, and 320–1440-pixel layouts.

## Controls and views

- **Light / dark mode:** the header toggle changes the interface and all plots, retains the current run, and remembers the choice locally. Both themes use blue accents with the original gold and coral stars.
- **Stellar mass fraction:** μ = M_B/(M_A + M_B), from 0.001 to 0.5. Total stellar mass and separation stay fixed. Both gravitational terms and both stellar barycentric positions change with μ.
- **P-type:** the initial radius is measured from the stellar centre of mass. The reference circular speed is sqrt(1/R).
- **S-type:** the initial radius is measured from star A. The reference circular speed is sqrt((1−μ)/ρ).
- **Initial speed:** multiplies the prograde, inertial tangential reference speed, before transformation into the binary-rotating frame. It does not change playback speed.
- **Initial phase:** counterclockwise angle from the rotating +x axis. The planet begins on the side toward star B at S-type phase zero.
- **Grouped scenario dropdown:** P-type offers five examples and S-type offers six. Choosing an example restores its initial conditions and playback speed. The original unequal-star examples use 0.2 periods/s, Kepler-16 uses 0.3, and γ Cephei uses 0.05. All seven new examples use stellar mass fraction 0.25, phase zero and playback 0.3 periods/s. Examples are nested under P-type and S-type headings; Custom initial conditions is a separate option. Labels contain names rather than launch values.
- **Custom initial conditions:** retains the current launch values and reveals the P/S launch selector. Editing any launch value also switches to Custom and starts a new trajectory, preserving play/pause state. Selecting a named example restores its settings. Playback remains independently adjustable.
- **Inertial view** rotates each historical point by its own time; **binary-rotating view** fixes the stars; **star-A rotating view** translates that same rotating frame to the host star. The Hill map always uses the binary-rotating frame.
- **Trace 100 binary periods** adds 100 periods to the current run and pauses at completion. It runs in small chunks so the controls remain responsive. Reset cancels a trace.
- **Save image · PNG:** beneath the trajectory plot, saves a picture of its current frame, theme, axes, stars, and trajectory at twice the displayed resolution. It pauses a running simulation or trace before capturing. The filename includes the example, frame, and elapsed binary periods.
- **Export CSV** downloads sampled rotating-frame states, times, Jacobi values, and run metadata. Long histories are thinned; the maximum Jacobi error is tracked separately over **every accepted integration step**.

The Jacobi chart shows signed absolute drift C(t)−C(0), with a dynamically scaled vertical axis. This is an integration diagnostic, not a stability measure. The displayed trajectory is numerically integrated, not a prescribed ellipse.

### Added scenario launches

Here, the radius is barycentric for P-type and measured from star A for S-type; the speed is the circular-speed multiplier described above.

| Group | Example | Initial radius | Speed multiplier |
|---|---|---:|---:|
| P-type | Ejection | 3 | 0.8 |
| P-type | Collision | 2 | 0.8 |
| P-type | Orbiting another star | 1.05 | 0.0 |
| S-type | Ejection | 0.45 | 1.2 |
| S-type | Collision | 0.25 | 1.2 |
| S-type | Resonance | 0.45 | 0.9 |
| S-type | Orbiting another star | 0.8 | 0.5 |

Both ejection launches meet the existing far-field ejection criterion. Both collision examples stop at the close-encounter cutoff, rather than at a physical stellar surface. The requested Resonance example reaches a close encounter near star B after approximately 16.5 binary periods in the default model; its name does not establish an exact resonance. The companion-orbit examples remain bounded over the checked 100-period interval, which does not prove permanent stability. The app preserves the supplied launch values rather than retuning them to force a named outcome.

Run `npm run test:scenarios` for browser checks of the grouped dropdown, all eleven launches, Custom transitions, keyboard focus, encounter examples and responsive themes.

## Equations and initialization

Units are binary separation a_b = 1, binary angular speed n_b = 1, and G(M_A+M_B) = 1. Time is measured in 1/n_b; one binary period is 2π. The stars are A = (−μ,0), B = (1−μ,0).

The planet's state is z = [x,y,u,v] in the binary-rotating frame:

```text
Ω = (x²+y²)/2 + (1−μ)/r_A + μ/r_B
L = (u²+v²)/2 + xv−yu + Ω

dx/dt = u
dy/dt = v
du/dt = 2v+x − (1−μ)(x+μ)/r_A³ − μ(x−1+μ)/r_B³
dv/dt = −2u+y − (1−μ)y/r_A³ − μy/r_B³

C = 2Ω−u²−v²
E_J = −C/2
```

For phase φ and speed factor f, define w = f sqrt(M_c/r)−r, with M_c=1 for P-type or M_c=1−μ for S-type. The initial state is:

```text
x = x_center + r cos φ       u = −w sin φ
y = r sin φ                  v =  w cos φ
x_center = 0 (P) or −μ (S)
```

This includes star A's inertial translational velocity for S-type launches. A factor of one initializes a two-body circular-speed estimate; it need not produce an exact circle under the binary's full field.

## Hill's regions and equilibria

The allowed region satisfies 2Ω≥C(0); its zero-velocity boundary satisfies 2Ω=C(0). Shading uses the initial constant, not a drifting numerical C. The map evaluates the potential on a grid and contours it with marching squares. Its finite spatial resolution cannot resolve arbitrarily thin necks or tiny lobes.

L₁–L₃ are found by bisection of Ω_x along y=0; L₄–L₅ use their analytic coordinates. Critical constants use **no additive shift of Ω**. Lagrange markers do not designate stable orbits.

Allowed does not mean dynamically stable. A closed S-type component prevents transfers and escape but does not rule out collision with the host. The exterior P-type component can extend to infinity. A finite trajectory does not prove permanent stability.

## Equilibrium-energy diagram

The energy panel shows E_i = −Ω(L_i) = −C_i/2, the orbit's initial Jacobi energy E_J = −C(0)/2, and the corresponding Hill-region case. It updates when the mass fraction or initial conditions change. During a run, its marker stays at the initial conserved energy; the separate conservation plot measures numerical drift.

The diagram uses **schematic interval spacing**, rather than a linear energy scale, to keep every interval legible even when the orbit's energy is far below the equilibrium values. Exact normalized energies are printed next to the levels. Energy increases upward, and the active case is highlighted.

| Case | Jacobi-energy interval | Connectivity |
|---|---|---|
| 1 | E_J < E_1 | Stellar neighbourhoods and exterior are disconnected |
| 2 | E_1 < E_J < E_2 | L1 passage open; exterior disconnected |
| 3 | E_2 < E_J < E_3 | L2 also opens to the exterior |
| 4 | E_3 < E_J < E_4 | L3 also opens; forbidden regions remain |
| 5 | E_J > E_4 = E_5 | No forbidden region in the plane |

E4 and E5 share one critical level. With equal stellar masses E2=E3 as well, so Case 3 has zero width and is omitted. Exact critical energies are labelled as thresholds, not assigned to one of the open intervals. All values use the app's existing potential zero, which can differ by an additive constant from textbook conventions. The intervals describe accessibility, not a stability classification.

## Numerical method

`physics.js` implements adaptive **Dormand–Prince Runge–Kutta 5(4)** in JavaScript, not DOP853, SciPy, or REBOUND. Seven derivative stages give a fifth-order step and an embedded fourth-order estimate. The maximum componentwise scaled error controls step rejection and subsequent step size, with rtol=2e−13 and atol=2e−15. A maximum step of 0.06 normalized time units and local stellar dynamical-timescale ceilings supplement error control. The method is not symplectic and does not enforce Jacobi conservation by projection.

Playback changes the requested amount of simulated time, never the error tolerances. The Jacobi maximum is evaluated at every accepted step; the plot uses sampled history. Presentation-time frame boundaries can change the adaptive step sequence slightly, so runs agree to numerical accuracy rather than bit for bit.

Integration stops at a star-approach cutoff of **0.01 a_b**. This is an adopted numerical diagnostic, not a physical stellar radius. Beyond **100 a_b**, the tool reports ejection only if the planet is outward moving with positive instantaneous inertial energy in the far field; otherwise it reports an outer integration limit. Close approaches are unsoftened. Numerical failures are identified separately.

## Exoplanet examples

| Preset | Stellar masses, solar units | Planet radius / binary separation | Binary separation, AU |
|---|---|---|---|
| Kepler-16-like | 0.6897, 0.20255 | 0.7048 / 0.22431 = 3.14208016 | 0.22431 |
| γ Cephei-like | 1.26, 0.396 | 1.978 / 20.07 = 0.09855506 | 20.07 |

Both preset speed factors are one and both phases are zero. **All stellar and initial planetary eccentricities are set to zero.** The real stellar eccentricities are about 0.159 and 0.422 respectively, so these are circularized educational analogues, not fitted ephemerides or stability proofs for the observed systems. The planet masses are omitted entirely.

Sources: [Doyle et al., Kepler-16](https://arxiv.org/abs/1109.3432), [Van Zandt et al., γ Cephei](https://arxiv.org/html/2608.30030v2), [Dormand–Prince RK45 description and original-method reference](https://docs.scipy.org/doc/scipy/reference/generated/scipy.integrate.RK45.html).

## Validation

With Node.js installed, from the repository root:

```sh
node tests/physics.test.cjs
```

Checks include the exact circular two-body limit, launch velocities relative to the moving host, potential gradients, an independent inertial-frame Newtonian RK4 calculation, all five equilibria, analytic triangular-point energies, conservation, tolerance convergence, and encounter handling.

At default tolerances, the four presets each completed 100 binary periods without triggering a termination event. Maximum absolute Jacobi errors measured in the numerical checks were approximately:

| Preset | Maximum absolute Jacobi drift |
|---|---|
| Generic P | 1.17e−10 |
| Generic S | 1.47e−9 |
| Kepler-16-like | 1.09e−10 |
| γ Cephei-like | 5.74e−9 |

Browser checks require Playwright and Chrome, plus the local server:

```sh
node tests/browser.test.cjs
```

They exercise controls, pause/reset, the 100-period trace, both exoplanet presets, frame changes, CSV export, 768/390/320-pixel layouts, and operation from an offline local HTML file. Preview PNGs show the tested interface.

## Typography and equation rendering

The interface and plot labels use the bundled variable **Raleway** font, with an off-white and blue theme. The two stellar markers retain their original gold and coral colours. Display equations are kept on individual lines, with responsive sizing on small screens. Static and dynamic inline expressions, including the mass ratio and critical Jacobi values, are rendered as LaTeX by bundled **KaTeX 0.19.1** into visual mathematics plus accessible MathML. No CDN connection is needed.

Third-party assets: Raleway from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/raleway), licensed under the SIL Open Font License (`assets/fonts/OFL-Raleway.txt`); KaTeX under the MIT License (`vendor/katex/LICENSE`).
