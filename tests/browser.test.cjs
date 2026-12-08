const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
let chromium;
({ chromium } = require('playwright'));

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1120 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    async function selectPreset(key) {
      await page.locator(key === 'gamma' || key === 's' || key.startsWith('s_') ? '#group-s' : '#group-p').click();
      await page.locator(`[data-preset="${key}"]`).click();
    }

    await page.goto(process.env.ORBITS_RESTRICTED_URL || 'http://127.0.0.1:8765/');
    await page.waitForFunction(() => window.orbitLab?.simulation.t > 0);
    await page.getByRole('button', { name: 'Pause simulation', exact: true }).click();
    const start = await page.evaluate(() => orbitLab.simulation.t);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => orbitLab.simulation.t), start);
    await page.evaluate(() => orbitLab.advance(8));
    assert.equal(await page.evaluate(() => orbitLab.playing), false);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => [...document.fonts].some(f => f.family === 'Raleway' && f.status === 'loaded')));
    assert.equal(await page.locator('[data-tex] .katex').count(), await page.locator('[data-tex]').count());
    assert.equal(await page.locator('.katex-error').count(), 0);
    assert.equal(await page.locator('.model-tag').count(), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(250, 250, 248)');
    await page.screenshot({ path: path.resolve(__dirname, '../preview.png'), fullPage: true });
    await page.locator('.method summary').click();
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.method').screenshot({ path: path.resolve(__dirname, '../preview-equations.png') });
    for (const tex of await page.locator('[data-display]').evaluateAll(nodes => nodes.map(n => n.dataset.tex))) {
      assert.ok(!tex.includes('\\\\') && !tex.includes('aligned'), 'Display formulas should have no forced line breaks');
    }
    const beforeTheme = await page.evaluate(() => ({ t: orbitLab.simulation.t, C: orbitLab.simulation.C0 }));
    await page.getByRole('button', { name: 'Switch to dark mode', exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(14, 20, 32)');
    assert.deepEqual(await page.evaluate(() => ({ t: orbitLab.simulation.t, C: orbitLab.simulation.C0 })), beforeTheme);
    assert.deepEqual(await page.evaluate(() => [...document.getElementById('trajectory').getContext('2d').getImageData(0, 0, 1, 1).data]), [17, 27, 41, 255]);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gold').trim()), '#f3ca83');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--coral').trim()), '#ee9b86');
    await page.screenshot({ path: path.resolve(__dirname, '../preview-dark.png'), fullPage: true });
    const savedThemePage = await page.context().newPage();
    await savedThemePage.goto(process.env.ORBITS_RESTRICTED_URL || 'http://127.0.0.1:8765/');
    assert.equal(await savedThemePage.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await savedThemePage.close();
    await page.getByRole('button', { name: 'Switch to light mode', exact: true }).click();
    await page.locator('.method summary').click();

    // Every open Hill-energy case must be reachable through ordinary controls.
    for (const [radius, speed, expected] of [[6, 1, 1], [3, 1, 2], [2.05, 1, 3], [2, 0.9, 4], [2, 0.5, 5]]) {
      await selectPreset('p');
      await page.locator('#radius-number').fill(String(radius));
      await page.locator('#radius-number').press('Tab');
      await page.locator('#launch-number').fill(String(speed));
      await page.locator('#launch-number').press('Tab');
      assert.equal(await page.locator('#hill-case-label').getAttribute('data-case'), String(expected));
      assert.equal(await page.locator('.energy-band.is-active').getAttribute('data-case'), String(expected));
      const geometry = await page.evaluate(() => {
        const marker = document.getElementById('energy-orbit-marker').getBoundingClientRect();
        const band = document.querySelector('.energy-band.is-active').getBoundingClientRect();
        return { center: marker.y + marker.height / 2, top: band.top, bottom: band.bottom };
      });
      assert.ok(geometry.center > geometry.top && geometry.center < geometry.bottom);
      const energyBefore = await page.locator('#energy-orbit-marker').getAttribute('data-energy');
      await page.evaluate(() => orbitLab.advance(0.01));
      assert.equal(await page.locator('#energy-orbit-marker').getAttribute('data-energy'), energyBefore);
    }
    await page.locator('#mu-number').fill('0.5');
    await page.locator('#mu-number').press('Tab');
    assert.equal(await page.locator('.energy-band').count(), 4);
    assert.equal(await page.locator('.energy-band[data-case="3"]').count(), 0);
    assert.equal(await page.locator('.energy-level[data-levels="2,3"]').count(), 1);
    assert.match(await page.locator('#energy-degeneracy').textContent(), /zero width/);
    await selectPreset('p');
    const thresholdSpeed = await page.evaluate(() => {
      const mu = orbitLab.config.mu, R = orbitLab.config.radius, C1 = CR3BP.equilibria(mu)[0].C;
      return (R - Math.sqrt(2 * CR3BP.potential(R, 0, mu) - C1)) * Math.sqrt(R);
    });
    await page.locator('#launch-number').fill(String(thresholdSpeed));
    await page.locator('#launch-number').press('Tab');
    assert.equal(await page.locator('#hill-case-label').getAttribute('data-case'), 'threshold');
    assert.equal(await page.locator('.energy-band.is-active').count(), 0);
    assert.equal(await page.locator('.energy-level.is-threshold[data-levels="1"]').count(), 1);
    await selectPreset('p');
    await page.locator('#radius-number').fill('2.05');
    await page.locator('#radius-number').press('Tab');
    await page.locator('.energy-panel').screenshot({ path: path.resolve(__dirname, '../preview-energy.png') });
    await page.getByRole('button', { name: 'Switch to dark mode', exact: true }).click();
    await page.locator('.energy-panel').screenshot({ path: path.resolve(__dirname, '../preview-energy-dark.png') });
    await page.getByRole('button', { name: 'Switch to light mode', exact: true }).click();

    const inputs = [
      ['Stellar mass fraction', '0.4', 'mu'],
      ['Initial radius', '2.5', 'radius'],
      ['Initial speed multiplier', '0.9', 'speed'],
      ['Initial phase', '90', 'phase']
    ];
    for (const [name, value, key] of inputs) {
      await page.getByRole('slider', { name, exact: true }).evaluate((el, v) => {
        el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
      }, value);
      await page.waitForFunction(([key, value]) => orbitLab.config[key] === +value && orbitLab.simulation.t === 0 && orbitLab.simulation.config[key] === +value, [key, value]);
      assert.equal(await page.evaluate(() => orbitLab.playing), false);
    }
    await page.getByRole('combobox', { name: 'Trajectory reference frame' }).selectOption('rotating');
    const C = await page.evaluate(() => orbitLab.simulation.C0);
    await page.getByRole('checkbox', { name: 'Initial circular reference' }).uncheck();
    assert.equal(await page.evaluate(() => orbitLab.simulation.C0), C);
    await page.getByRole('button', { name: /S-type/ }).click();
    assert.equal(await page.evaluate(() => orbitLab.config.kind), 'S');
    assert.equal(await page.locator('#frame').inputValue(), 'host');
    assert.equal(await page.locator('#radius-number').inputValue(), '0.15');

    await selectPreset('gamma');
    assert.ok(await page.evaluate(() => Math.abs(orbitLab.simulation.C0 - 8.808523406509272) < 1e-10));
    await page.evaluate(() => orbitLab.advance(3));
    await page.screenshot({ path: path.resolve(__dirname, '../preview-s-type.png'), fullPage: true });
    await selectPreset('kepler');
    await page.getByRole('button', { name: /Trace 100 binary periods/ }).click();
    await page.waitForFunction(() => !orbitLab.tracing && orbitLab.simulation.t / CR3BP.TAU >= 100 - 1e-8, { timeout: 60000 });
    assert.equal(await page.evaluate(() => orbitLab.playing), false);
    assert.ok(await page.evaluate(() => orbitLab.simulation.maxError < 1e-8));
    await page.screenshot({ path: path.resolve(__dirname, '../preview-kepler.png'), fullPage: true });
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export run/ }).click();
    const download = await downloadPromise;
    const csv = await fs.readFile(await download.path(), 'utf8');
    assert.match(csv, /time,binary_periods,x,y,vx_rotating,vy_rotating,C,C_minus_C0/);
    const last = csv.trim().split('\n').at(-1).split(',').map(Number);
    assert.ok(last.every(Number.isFinite));
    assert.ok(Math.abs(last[1] - 100) < 1e-8);
    assert.ok(Math.abs(last[6] - await page.evaluate(() => orbitLab.simulation.C0) - last[7]) < 1e-13);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    assert.equal(await page.evaluate(() => orbitLab.simulation.t), 0);
    await page.getByRole('button', { name: 'Play simulation', exact: true }).click();
    await page.waitForFunction(() => orbitLab.simulation.t > 0);
    await page.getByRole('button', { name: 'Pause simulation', exact: true }).click();

    for (const width of [768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(100);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px layout must not overflow`);
      for (const id of ['trajectory', 'hill', 'jacobi']) {
        const box = await page.locator('#' + id).boundingBox();
        assert.ok(box.width > 180 && box.height > 100, `${id} must remain visible at ${width}px`);
      }
      if (width === 390) await page.screenshot({ path: path.resolve(__dirname, '../preview-mobile.png'), fullPage: true });
      if (width === 320) await page.locator('.energy-panel').screenshot({ path: path.resolve(__dirname, '../preview-energy-mobile.png') });
    }
    await page.locator('.method summary').click();
    assert.ok(await page.locator('.method').evaluate(el => el.open));
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('.method').screenshot({ path: path.resolve(__dirname, '../preview-equations-mobile.png') });
    await page.getByRole('button', { name: 'Switch to dark mode', exact: true }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.locator('.katex-error').count(), 0);
    await page.screenshot({ path: path.resolve(__dirname, '../preview-dark-mobile.png'), fullPage: true });
    for (const equation of await page.locator('.equation [data-display]').evaluateAll(nodes => nodes.map(n => ({
      available: n.clientWidth, width: n.querySelector('.katex-html').getBoundingClientRect().width
    })))) assert.ok(equation.width <= equation.available + 1, 'Single-line formula must fit its panel');
    assert.deepEqual(errors, []);

    // The actual delivered tool must also work without a server or internet.
    const offline = await browser.newContext({ offline: true });
    const filePage = await offline.newPage();
    const fileErrors = [];
    filePage.on('pageerror', e => fileErrors.push(e.message));
    await filePage.goto('file://' + path.resolve(__dirname, '../index.html'));
    await filePage.waitForFunction(() => window.orbitLab?.simulation.t > 0);
    await filePage.evaluate(() => orbitLab.advance(1));
    await filePage.evaluate(() => document.fonts.ready);
    assert.ok(await filePage.evaluate(() => [...document.fonts].some(f => f.family === 'Raleway' && f.status === 'loaded')));
    assert.equal(await filePage.locator('[data-tex] .katex').count(), await filePage.locator('[data-tex]').count());
    assert.equal(await filePage.locator('.katex-error').count(), 0);
    assert.deepEqual(fileErrors, []);
    await offline.close();
    console.log('PASS browser: all five energy cases, marker placement, exact thresholds, equal-mass degeneracy, controls, trace, CSV, responsive light/dark themes, LaTeX and offline operation.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
