import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:4190').origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const path = '/lessons/agent-recovery/index.html';
const browser = await chromium.launch({ executablePath: process.env.COGARC_TEST_CHROMIUM });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const network = [];
    const scriptErrors = [];
    let phase = 'app';
    page.on('pageerror', error => scriptErrors.push({ phase, error: error.message }));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      network.push({ phase, origin: url.origin });
      return route.abort();
    });
    const response = await page.goto(origin + '/agentic');
    assert.equal(response?.status(), 200);
    const decline = page.getByRole('button', { name: 'Decline performance tracking' });
    await decline.waitFor({ timeout: 8000 });
    await decline.click();
    const link = page.getByRole('link', { name: 'Try the recovery simulation' });
    assert.equal(await link.getAttribute('href'), path);
    phase = 'lesson';
    await link.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(origin + path);
    const check = page.getByRole('button', { name: 'Check the decision' });
    await check.focus();
    await page.keyboard.press('Enter');
    const result = page.getByRole('status');
    assert.match(await result.innerText(), /Repair the log only/);
    assert.equal(await page.locator('#requests').innerText(), '0');
    await page.keyboard.press('Enter');
    assert.match(await result.innerText(), /Already recorded/);
    await page.getByRole('radio', { name: /no-charge allowance is verified/i }).check();
    await check.click();
    await check.click();
    assert.equal(await page.locator('#requests').innerText(), '1');
    await page.getByRole('radio', { name: /can’t tell whether the preview service accepted/i }).check();
    await check.click();
    assert.match(await result.innerText(), /target status is unknown/);
    assert.equal(await page.locator('#requests').innerText(), '0');
    await page.getByRole('button', { name: 'Reset' }).click();
    assert.equal(await page.locator('input[name=scenario]:checked').evaluate(e => e === document.activeElement), true);
    assert.equal(await page.locator('html').evaluate(e => e.scrollWidth <= e.clientWidth), true);
    assert.deepEqual(scriptErrors, []);
    assert.deepEqual(network, []);
    console.log('PASS /agentic → lesson at ' + width + 'px: keyboard, recovery, pause, reset, no external network or page errors.');
    await page.close();
  }
} finally {
  await browser.close();
}
