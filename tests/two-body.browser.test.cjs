const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
let chromium;
({ chromium } = require('playwright'));
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1120 }, reducedMotion: 'reduce', offline: true, acceptDownloads: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    async function selectPreset(key) {
      await page.locator(key === 'gamma' || key === 's' || key.startsWith('s_') ? '#group-s' : '#group-p').click();
      await page.locator(`[data-preset="${key}"]`).click();
    }

    await page.goto(pathToFileURL(path.resolve(__dirname, '../two-body.html')).href);
    await page.waitForFunction(() => window.twoBodyLab);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.lab-tabs [aria-current=page]').textContent(), 'Single-star system');
    assert.equal(await page.locator('[data-tex] .katex').count(), await page.locator('[data-tex]').count());
    assert.equal(await page.locator('.katex-error').count(), 0);
    for (const [key, e, E] of [['circular', 0, -.5], ['elliptical', .5, -.25], ['parabolic', 1, 0], ['hyperbolic', 1.5, .25]]) {
      await page.locator('#two-preset').selectOption(key);
      const initial = await page.evaluate(() => ({ type: twoBodyLab.simulation.initial.type, e: twoBodyLab.simulation.initial.eccentricity, E: twoBodyLab.simulation.initial.energy }));
      assert.equal(initial.type, key); assert.ok(Math.abs(initial.e - e) < 1e-10); assert.ok(Math.abs(initial.E - E) < 1e-10);
      await page.locator('#two-trace').click();
      await page.waitForFunction(() => !twoBodyLab.tracing);
      assert.equal(await page.evaluate(() => twoBodyLab.playing), false);
      assert.ok(await page.evaluate(() => twoBodyLab.simulation.maxEnergyError < 1e-9));
      if (key === 'parabolic' || key === 'hyperbolic') {
        assert.ok(await page.evaluate(() => TwoBody.quantities(twoBodyLab.simulation.z).r >= 8));
        assert.ok(await page.evaluate(() => TwoBody.quantities(twoBodyLab.simulation.z).radialVelocity > 0));
      } else assert.ok(await page.evaluate(() => Math.abs(twoBodyLab.simulation.t - twoBodyLab.simulation.initial.period) < 1e-10));
      await page.locator('.workspace').screenshot({ path: `/private/tmp/two-body-${key}.png` });
      console.log(key, 'preset, trace and conservation passed');
    }
    await page.locator('#two-preset').selectOption('elliptical');
    await page.evaluate(() => twoBodyLab.advance(twoBodyLab.simulation.initial.period / 4));
    const state = await page.evaluate(() => ({ t: twoBodyLab.simulation.t, z: [...twoBodyLab.simulation.z] }));
    await page.locator('#two-frame').selectOption('relative');
    assert.deepEqual(await page.evaluate(() => ({ t: twoBodyLab.simulation.t, z: [...twoBodyLab.simulation.z] })), state);
    for (const id of ['two-save-orbit', 'two-save-potential']) {
      const pending = page.waitForEvent('download'); await page.locator('#' + id).click(); const dl = await pending;
      const png = await fs.readFile(await dl.path()); assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.ok(png.readUInt32BE(16) > 500); assert.match(dl.suggestedFilename(), /two-body-elliptical/);
      assert.deepEqual(await page.evaluate(() => ({ t: twoBodyLab.simulation.t, z: [...twoBodyLab.simulation.z] })), state);
    }
    const dlPromise = page.waitForEvent('download'); await page.locator('#two-export').click();
    const csv = await fs.readFile(await (await dlPromise).path(), 'utf8'); assert.match(csv, /x_relative,y_relative/);
    assert.equal(csv.trim().split('\n').at(-1).split(',').length, 12);
    await page.locator('#theme-toggle').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.deepEqual(await page.evaluate(() => ({ t: twoBodyLab.simulation.t, z: [...twoBodyLab.simulation.z] })), state);
    await page.locator('.workspace').screenshot({ path: '/private/tmp/two-body-dark.png' });
    await page.locator('#two-radial-number').fill('-0.2'); await page.locator('#two-radial-number').press('Tab');
    assert.equal(await page.locator('#two-preset').inputValue(), 'custom'); assert.equal(await page.evaluate(() => twoBodyLab.config.radial), -.2);
    assert.equal(await page.evaluate(() => twoBodyLab.simulation.t), 0);
    const z0 = await page.evaluate(() => [...twoBodyLab.simulation.z]);
    await page.locator('#two-fraction-number').fill('0.5'); await page.locator('#two-fraction-number').press('Tab');
    assert.deepEqual(await page.evaluate(() => [...twoBodyLab.simulation.z]), z0);
    await page.locator('#two-radius-number').fill('0'); await page.locator('#two-radius-number').press('Tab');
    assert.ok(await page.evaluate(() => twoBodyLab.config.radius > 0));
    await page.locator('#two-preset').selectOption('elliptical');
    await page.locator('.method summary').click(); await page.evaluate(() => document.fonts.ready);
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1100 });
      await page.waitForTimeout(100);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No overflow at ${width}px`);
      for (const id of ['two-trajectory', 'two-potential', 'two-history']) {
        const b = await page.locator('#' + id).boundingBox(); assert.ok(b.width > 180 && b.height > 100);
      }
      for (const equation of await page.locator('.equation [data-display]').evaluateAll(nodes => nodes.map(el => ({ available: el.clientWidth, actual: el.querySelector('.katex-html').getBoundingClientRect().width })))) assert.ok(equation.actual <= equation.available + 1);
      if (width === 390) await page.screenshot({ path: '/private/tmp/two-body-mobile.png', fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 1120 });
    await page.locator('.lab-tabs a', { hasText: 'Binary-star system' }).click();
    await page.waitForFunction(() => window.orbitLab);
    assert.equal(await page.locator('.lab-tabs [aria-current=page]').textContent(), 'Binary-star system');
    await selectPreset('kepler'); assert.equal(await page.locator('#playback-label').textContent(), '0.30 periods/s');
    await selectPreset('gamma'); assert.equal(await page.locator('#playback-label').textContent(), '0.05 periods/s');
    assert.ok(await page.locator('#save-trajectory').isVisible());
    await page.locator('.lab-tabs a', { hasText: 'Single-star system' }).click(); await page.waitForFunction(() => window.twoBodyLab);
    assert.deepEqual(errors, []);
    console.log('Offline navigation, frames, PNG/CSV, theme, custom controls, and 320–1440px layouts passed.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
