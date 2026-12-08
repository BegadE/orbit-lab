const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1120 }, reducedMotion: 'reduce' });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.ORBITS_SCENARIOS_URL || pathToFileURL(path.resolve(__dirname, '../index.html')).href);
    await page.waitForFunction(() => window.orbitLab);
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-11, `${a} versus ${b}`);
    const groups = {
      P: ['P-type of unequal stars', 'Kepler-16', 'Ejection', 'Collision', 'Orbiting another star'],
      S: ['S-type of unequal stars', 'γ Cephei', 'Ejection', 'Collision', 'Resonance', 'Orbiting another star']
    };
    for (const [group, labels] of Object.entries(groups)) {
      await page.locator('#group-' + group.toLowerCase()).click();
      assert.deepEqual(await page.locator('#scenario-options [role=tab]').allTextContents(), labels);
      assert.equal(await page.locator('#custom-orbit-field').isVisible(), false);
    }
    const cases = [
      ['p', 'P', .25, 3, 1, .2],
      ['kepler', 'P', .20255 / (.6897 + .20255), .7048 / .22431, 1, .3],
      ['p_ejection', 'P', .25, 3, .8, .3], ['p_collision', 'P', .25, 2, .8, .3],
      ['p_companion', 'P', .25, 1.05, 0, .3],
      ['s', 'S', .25, .15, 1, .2],
      ['gamma', 'S', .396 / (1.26 + .396), 1.978 / 20.07, 1, .05],
      ['s_ejection', 'S', .25, .45, 1.2, .3], ['s_collision', 'S', .25, .25, 1.2, .3],
      ['s_resonance', 'S', .25, .45, .9, .3], ['s_companion', 'S', .25, .8, .5, .3]
    ];
    async function choose(key, kind) {
      await page.locator('#group-' + kind.toLowerCase()).click();
      await page.locator(`[data-preset="${key}"]`).click();
    }
    for (const [key, kind, mu, radius, speed, playback] of cases) {
      await choose(key, kind);
      const result = await page.evaluate(() => ({ config: orbitLab.config, state: orbitLab.simulation.z,
        t: orbitLab.simulation.t, playing: orbitLab.playing, playback: 10 ** +document.getElementById('playback').value }));
      assert.equal(result.config.kind, kind); near(result.config.mu, mu); near(result.config.radius, radius);
      near(result.config.speed, speed); near(result.config.phase, 0); near(result.playback, playback);
      near(result.t, 0); assert.equal(result.playing, false);
      assert.equal(await page.locator('#scenario-options [aria-selected=true]').getAttribute('data-preset'), key);
      assert.equal(await page.locator('#frame').inputValue(), kind === 'P' ? 'inertial' : 'host');
      assert.equal(await page.locator('#scenario-values').getAttribute('aria-labelledby'), 'scenario-' + key);
      near(+await page.locator('#launch-number').inputValue(), speed);
    }
    // Editing a named example and choosing Custom both retain usable launch controls.
    await choose('gamma', 'S');
    const named = await page.evaluate(() => orbitLab.config);
    await page.locator('#group-custom').click();
    assert.equal(await page.locator('#scenario-options').isVisible(), false);
    assert.equal(await page.locator('#custom-orbit-field').isVisible(), true);
    const custom = await page.evaluate(() => orbitLab.config);
    for (const key of ['mu', 'radius', 'speed', 'phase', 'kind']) assert.equal(custom[key], named[key]);
    await page.locator('#type-p').click();
    assert.equal(await page.evaluate(() => orbitLab.config.kind), 'P');
    await page.locator('#mu-number').fill('0.4'); await page.locator('#mu-number').press('Tab');
    near(await page.evaluate(() => orbitLab.simulation.config.mu), .4);
    await choose('p_ejection', 'P');
    await page.locator('#radius-number').fill('2.5'); await page.locator('#radius-number').press('Tab');
    assert.equal(await page.locator('#group-custom').getAttribute('aria-selected'), 'true');
    near(await page.evaluate(() => orbitLab.simulation.config.radius), 2.5);
    await choose('p_collision', 'P');
    await page.evaluate(() => orbitLab.advance(2));
    assert.equal(await page.evaluate(() => orbitLab.simulation.outcome), 'encounter');
    await choose('s_collision', 'S');
    assert.equal(await page.evaluate(() => orbitLab.simulation.status), '');
    await page.evaluate(() => orbitLab.advance(2));
    assert.equal(await page.evaluate(() => orbitLab.simulation.outcome), 'encounter');
    await choose('s_resonance', 'S');
    assert.match(await page.locator('#preset-note').innerText(), /16\.5 binary periods/);
    // Arrow keys select a tab and maintain its roving keyboard focus.
    await page.locator('#group-p').focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#group-s').getAttribute('aria-selected'), 'true');
    await page.locator('#scenario-s').focus(); await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('#scenario-gamma').getAttribute('aria-selected'), 'true');
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1120 });
      for (const group of ['P', 'S', 'custom']) {
        await page.locator('#group-' + group.toLowerCase()).click();
        for (let theme = 0; theme < 2; theme++) {
          await page.locator('#theme-toggle').click();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${group} overflow at ${width}px`);
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS scenario tabs: 11 launches, original presets, new playback speeds, Custom transitions, encounter events, keyboard navigation and responsive themes.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
