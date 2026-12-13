import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = new URL('../../public/lessons/agent-recovery/index.html', import.meta.url).href;
const browser = await chromium.launch({ executablePath: process.env.COGARC_TEST_CHROMIUM });
try {
  for (const viewport of [{ width: 390, height: 820 }, { width: 1280, height: 900 }]) {
    const page = await browser.newPage({ viewport });
    const offDevice = [];
    const errors = [];
    page.on('request', (request) => {
      if (/^https?:\/\//i.test(request.url())) offDevice.push(request.url());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/^https?:\/\//i, (route) => route.abort());
    await page.goto(url);
    await page.getByRole('heading', { name: 'Resume an interrupted agent run' }).waitFor();
    const check = page.getByRole('button', { name: 'Check the decision' });
    const status = page.getByRole('status');
    await check.focus();
    await page.keyboard.press('Enter');
    assert.match(await status.textContent(), /Repair the log only/);
    await page.keyboard.press('Enter');
    assert.match(await status.textContent(), /Already recorded/);
    assert.equal(await page.locator('#requests').textContent(), '0');
    await page.getByRole('radio', { name: /no-charge allowance is verified/i }).check();
    await check.click();
    await check.click();
    assert.equal(await page.locator('#requests').textContent(), '1');
    await page.getByRole('radio', { name: /accepted the request/i }).check();
    await check.click();
    assert.match(await status.textContent(), /target status is unknown/);
    await page.getByRole('button', { name: 'Reset' }).click();
    assert.equal(await page.locator('#requests').textContent(), '0');
    assert.equal(await page.locator('input[name=scenario]:checked').evaluate((el) => document.activeElement === el), true);
    assert.equal(await page.locator('html').evaluate((e) => e.scrollWidth <= e.clientWidth), true);
    assert.deepEqual(errors, []);
    assert.deepEqual(offDevice, []);
    await page.close();
    console.log('Browser smoke checks passed at ' + viewport.width + 'px.');
  }
} finally {
  await browser.close();
}
