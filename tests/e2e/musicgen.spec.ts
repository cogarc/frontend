import { expect, test } from '@playwright/test';

test('mobile Audio Generation is opt-in and no longer plays canned audio', async ({ page }) => {
  const externalAudioOrWeights: string[] = [];
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('request', (r) => {
    if (/huggingface\.co|cdn\.hf\.co|soundhelix\.com/.test(new URL(r.url()).hostname)) {
      externalAudioOrWeights.push(r.url());
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/multimodal');
  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  await page.getByRole('tab', { name: 'Audio Generation' }).click();
  await expect(page.getByRole('heading', { name: 'Make music with MusicGen' })).toBeVisible();
  await expect(page.getByText(/30-second instrumental clip/)).toBeVisible();
  await expect(page.getByText(/531 MB of model weights/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download model and generate' })).toBeDisabled();
  await page.getByRole('button', { name: 'Use an example' }).click();
  await expect(page.getByRole('textbox', { name: 'Describe your music' })).toHaveValue(/electric piano/);
  await expect(page.getByRole('button', { name: 'Download model and generate' })).toBeEnabled();
  await expect(page.locator('audio')).toHaveCount(0);
  expect(externalAudioOrWeights).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('audio controls recover from worker failure and play a returned WAV', async ({ page }) => {
  // Simulate the message contract without a 531 MB download in the regular suite.
  await page.addInitScript(() => {
    let attempts = 0;
    class TestWorker {
      onmessage?: (event: { data: unknown }) => void;
      terminate() {}
      postMessage({ id }: { id: number }) {
        attempts++;
        setTimeout(() => {
          if (attempts === 1) {
            this.onmessage?.({ data: { id, type: 'error' } });
            return;
          }
          const bytes = new ArrayBuffer(44 + 32000 * 30 * 2);
          const view = new DataView(bytes);
          const tag = (i: number, s: string) => Array.from(s, (c, offset) => view.setUint8(i + offset, c.charCodeAt(0)));
          tag(0, 'RIFF'); tag(8, 'WAVE'); tag(12, 'fmt '); tag(36, 'data');
          view.setUint32(4, bytes.byteLength - 8, true);
          view.setUint32(16, 16, true);
          view.setUint16(20, 1, true); view.setUint16(22, 1, true);
          view.setUint32(24, 32000, true); view.setUint32(28, 64000, true);
          view.setUint16(32, 2, true); view.setUint16(34, 16, true); view.setUint32(40, 32000 * 30 * 2, true);
          this.onmessage?.({ data: { id, type: 'generating', steps: 750 } });
          this.onmessage?.({ data: { id, type: 'audio', seconds: 30, wav: bytes } });
        }, 0);
      }
    }
    window.Worker = TestWorker as unknown as typeof Worker;
  });
  await page.goto('/multimodal');
  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  await page.getByRole('tab', { name: 'Audio Generation' }).click();
  await page.getByRole('textbox', {name: 'Describe your music'}).fill('Solo piano.');
  const generate = page.getByRole('button', {name: 'Download model and generate'});
  await generate.click();
  await expect(page.getByText(/MusicGen could not finish/)).toBeVisible();
  await generate.click();
  const audio = page.locator('audio[aria-label="Generated music"]');
  await expect(audio).toHaveJSProperty('duration', 30);
  await expect(page.getByRole('link', {name: 'Download WAV'})).toHaveAttribute('download', 'cogarc-musicgen.wav');
  await page.getByRole('tab', { name: 'Text Generation' }).click();
  await expect(audio).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Generate Text'})).toBeVisible();
});

test('a long render stays active while it progresses and Stop discards stale events', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    class TestWorker {
      onmessage?: (event: { data: unknown }) => void;
      terminate() {}
      postMessage({ id }: { id: number }) {
        const phase = (steps: number) => this.onmessage?.({ data: { id, type: 'generating', steps } });
        window.addEventListener('musicgen-test-step', (event) => phase((event as CustomEvent<number>).detail));
        phase(0);
      }
    }
    window.Worker = TestWorker as unknown as typeof Worker;
  });
  await page.goto('/multimodal');
  await page.getByRole('button', {name: 'Decline performance tracking'}).click();
  await page.getByRole('tab', {name: 'Audio Generation'}).click();
  await page.getByRole('button', {name: 'Use an example'}).click();
  await page.getByRole('button', {name: 'Download model and generate'}).click();
  for (let count = 1; count <= 4; count++) {
    await page.clock.fastForward(120_000);
    await page.evaluate((steps) => window.dispatchEvent(new CustomEvent('musicgen-test-step', {detail: steps})), count * 100);
  }
  await expect(page.getByRole('progressbar', {name: 'MusicGen audio generation'})).toHaveAttribute('aria-valuenow', '26');
  await page.getByRole('button', {name: 'Stop'}).click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('musicgen-test-step', {detail: 1000})));
  await expect(page.getByRole('status')).toContainText('Stopped.');
  await expect(page.locator('audio')).toHaveCount(0);
  await page.getByRole('button', {name: 'Download model and generate'}).click();
  await page.clock.fastForward(241_000);
  await expect(page.getByText(/MusicGen stopped making progress/)).toBeVisible();
});
