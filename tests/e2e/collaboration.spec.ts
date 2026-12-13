import { expect, test } from '@playwright/test';
import type { GenerateRequest } from '../../src/features/collaboration/chatProtocol';

test('Collaboration is reachable on mobile and loads no model until asked', async ({ page }) => {
  const external = new Set<string>();
  page.on('request', (request) => {
    const host = new URL(request.url()).hostname;
    if (host === 'huggingface.co' || host === 'cdn.jsdelivr.net') external.add(host);
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  await page.getByRole('button', { name: 'open drawer' }).click();
  await page.getByRole('button', { name: 'Collaboration', exact: true }).click();
  await expect(page).toHaveURL(/\/collaboration$/);
  await expect(page.getByRole('heading', { name: 'Hugging Face browser chat' })).toBeVisible();
  await expect(page.getByText(/137 MB of weights/)).toBeVisible();
  await expect(page.getByText(/\bSana\b/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Hub download vs. inference' }).click();
  await expect(page.getByRole('textbox', { name: 'Ask about on-device AI' })).toHaveValue(/send my question to Hugging Face/);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('CogArc reference · no model download');
  await expect(page.getByRole('log')).toContainText('It does not send your question to a server.');
  await page.getByRole('button', { name: 'Try the local model' }).click();
  await expect(page.getByRole('textbox', { name: 'Ask about on-device AI' })).toHaveValue(/Write a two-line poem/);
  await page.getByRole('button', { name: 'Hugging Face integration reference' }).click();
  await expect(page.getByRole('link', { name: 'Hugging Face: Transformers.js v3' })).toBeVisible();
  expect(external.size).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

// Exercise the chat UI and message contract without downloading the 137 MB checkpoint.
test('chat shows errors, retries once, preserves sessions, and keeps answer text inert', async ({ page }) => {
  await page.addInitScript(() => {
    let attempts = 0;
    class TestWorker {
      onmessage?: (event: { data: unknown }) => void;
      terminate() {}
      postMessage({ id, turns }: GenerateRequest) {
        attempts++;
        setTimeout(() => {
          if (attempts === 1) {
            this.onmessage?.({ data: { id, type: 'error' } });
            return;
          }
          this.onmessage?.({ data: { id, type: 'generating', device: 'wasm' } });
          this.onmessage?.({ data: {
            id, type: 'answer', text: `Answer to ${turns.at(-1)?.content}: <strong>sample</strong>`,
          } });
        }, 0);
      }
    }
    window.Worker = TestWorker as unknown as typeof Worker;
  });
  await page.goto('/collaboration');
  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  const box = page.getByRole('textbox', { name: 'Ask about on-device AI' });
  await box.fill('Could you write a tiny poem?');
  await box.press('Enter');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('The local model could not answer');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  const chat = page.getByRole('log');
  await expect(chat.getByText('Could you write a tiny poem?', { exact: true })).toHaveCount(1);
  await expect(chat.getByText('Answer to Could you write a tiny poem?: <strong>sample</strong>')).toBeVisible();
  await expect(chat.locator('strong')).toHaveCount(0);
  await expect(page.getByText('WASM (CPU)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Helpful answer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Helpful answer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'New session' }).click();
  await expect(chat).toHaveText('');
  await page.getByRole('button', { name: 'Session 1 (2)' }).click();
  await expect(chat.getByText('Could you write a tiny poem?', { exact: true })).toBeVisible();
});

test('a failed WebGPU generation retries the same prompt in a fresh WASM worker', async ({ page }) => {
  await page.addInitScript(() => {
    let generation = 0;
    class TestWorker {
      readonly workerNumber = ++generation;
      onmessage?: (event: { data: unknown }) => void;
      terminate() {}
      postMessage({ id, turns, forceWasm }: GenerateRequest) {
        setTimeout(() => {
          if (!forceWasm) {
            this.onmessage?.({ data: { id, type: 'generating', device: 'webgpu' } });
            this.onmessage?.({ data: { id, type: 'error', device: 'webgpu' } });
          } else {
            this.onmessage?.({ data: { id, type: 'generating', device: 'wasm' } });
            this.onmessage?.({ data: {
              id, type: 'answer', text: `Worker ${this.workerNumber}: ${turns.at(-1)?.content}`,
            } });
          }
        }, 0);
      }
    }
    window.Worker = TestWorker as unknown as typeof Worker;
  });
  await page.goto('/collaboration');
  await page.getByRole('button', { name: 'Decline performance tracking' }).click();
  const question = 'Write a limerick about a rainy night.';
  await page.getByRole('textbox', { name: 'Ask about on-device AI' }).fill(question);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  const chat = page.getByRole('log');
  await expect(chat.getByText(`Worker 2: ${question}`, { exact: true })).toBeVisible();
  await expect(chat.getByText(question, { exact: true })).toHaveCount(1);
  await expect(page.getByText('WASM (CPU)', { exact: true })).toBeVisible();
});
