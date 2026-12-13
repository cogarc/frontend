import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import recovery from './recovery.js';

const { initialState, step } = recovery;
const asset = new URL('../../public/lessons/agent-recovery/index.html', import.meta.url);
const html = readFileSync(asset, 'utf8');
const vanillaScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
const css = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
const ready = () => initialState('ready');
const lost = () => initialState('lost-log');

test('matching ready receipt repairs a lost log even with allowance unknown', () => {
  const input = lost();
  const resumed = step(input);
  assert.equal(resumed.decision, 'repair-log');
  assert.equal(resumed.state.previewRequests, 0);
  assert.deepEqual(resumed.state.log, input.lookup.receipts[0]);
  assert.equal(input.log, null);
  assert.equal(step(resumed.state).decision, 'already-recorded');
});

test('a verified scenario permits one action, never a second one', () => {
  const first = step(ready());
  assert.equal(first.decision, 'request-preview');
  assert.equal(first.state.previewRequests, 1);
  for (let n = 0; n < 10; n++) {
    const again = step(first.state);
    assert.equal(again.decision, 'already-recorded');
    assert.equal(again.state.previewRequests, 1);
  }
});

const guards = [
  ['uncertain target', () => initialState('unknown-target'), 'pause-target'],
  ['allowance unknown', () => initialState('unknown-allowance'), 'pause-allowance'],
  ['clock moved but window still closed', () => ({ ...ready(), time: 1500, allowance: { ...ready().allowance, nextEligibleAt: 2000 } }), 'pause-window'],
  ['allowance denied', () => ({ ...ready(), allowance: { ...ready().allowance, canRun: false } }), 'pause-window'],
  ['billing behavior unknown', () => ({ ...ready(), allowance: { ...ready().allowance, noChargeConfirmed: false } }), 'pause-cost'],
  ['intent missing', () => ({ ...ready(), intent: null }), 'pause-intent'],
  ['malformed allowance', () => ({ ...ready(), allowance: { verified: true, canRun: 'yes', noChargeConfirmed: true } }), 'pause-allowance'],
  ['receipt not ready', () => withReceipt({ status: 'pending' }), 'pause-receipt'],
  ['wrong revision', () => withReceipt({ revision: 'old-r0' }), 'pause-receipt'],
  ['wrong environment', () => withReceipt({ environment: 'production' }), 'pause-receipt'],
  ['wrong project', () => withReceipt({ project: 'other-demo' }), 'pause-receipt'],
  ['wrong operation ID', () => withReceipt({ id: 'other-op' }), 'pause-receipt'],
  ['duplicate receipts', () => ({ ...lost(), lookup: { kind: 'found', receipts: [lost().lookup.receipts[0], lost().lookup.receipts[0]] } }), 'pause-receipt'],
  ['existing log conflicts with receipt', () => ({ ...lost(), log: { ...lost().lookup.receipts[0], receiptId: 'other' } }), 'pause-receipt'],
  ['existing log but target confirms absent', () => ({ ...ready(), log: { ...lost().lookup.receipts[0] } }), 'pause-receipt'],
];

function withReceipt(changes) {
  const state = lost();
  return { ...state, lookup: { kind: 'found', receipts: [{ ...state.lookup.receipts[0], ...changes }] } };
}
for (const [label, setup, expected] of guards) test(label + ' does not cause a request', () => {
  const input = setup();
  const result = step(input);
  assert.equal(result.decision, expected);
  assert.equal(result.state.previewRequests, 0);
  assert.equal(result.state, input);
});

test('the generated asset is self-contained and restricts all network calls', () => {
  const digest = (s) => createHash('sha256').update(s).digest('base64');
  assert.ok(vanillaScript && css);
  assert.ok(html.includes("script-src 'sha256-" + digest(vanillaScript) + "'"));
  assert.ok(html.includes("style-src 'sha256-" + digest(css) + "'"));
  assert.match(html, /default-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<(?:script|link|img|iframe|form)\b[^>]*\b(?:src|href|action)\s*=/i);
  assert.doesNotMatch(vanillaScript, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|document\.cookie)\b/);
});

test('visible controls are natively labeled, show mode and expose a live result', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /Offline simulation/);
  assert.match(html, /<button type="submit" id="check">Check the decision/);
  assert.match(html, /<button type="button" id="reset-lesson"[^>]*>Reset/);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.doesNotMatch(html, /(?:id|name)="reset"/); // A named control can shadow form.reset().
  assert.equal((html.match(/<label><input type="radio" name="scenario"/g) ?? []).length, 4);
});

// Run the shipped, hashed script in its browser mode, with only a minimal DOM
// double. This catches selector, event, rendering and reset errors without Chromium.
function mountPage() {
  const elements = {};
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    elements[id] = { textContent: '', addEventListener(evt, fn) { this[evt] = fn; } };
  }
  const inputs = [...html.matchAll(/<input type="radio" name="([^"]+)" value="([^"]+)"([^>]*)>/g)].map((m) => ({
    name: m[1], value: m[2], defaultChecked: /\bchecked\b/.test(m[3]),
    checked: /\bchecked\b/.test(m[3]), focus() { this.focused = true; },
  }));
  const form = elements.lab;
  const nameOf = (s) => s.match(/\[name="([^"]+)"\]/)?.[1];
  form.querySelectorAll = (s) => inputs.filter((i) => i.name === nameOf(s));
  form.querySelector = (s) => form.querySelectorAll(s).find((i) => i.checked);
  form.reset = () => inputs.forEach((i) => { i.checked = i.defaultChecked; });
  runInNewContext(vanillaScript, { document: { getElementById: (id) => elements[id] }, structuredClone });
  return {
    text: (id) => elements[id].textContent,
    pick(name, value) {
      for (const i of inputs.filter((i) => i.name === name)) i.checked = i.value === value;
      form.change({ target: { name } });
    },
    go() {
      let prevented = false;
      form.submit({ preventDefault: () => { prevented = true; } });
      assert.equal(prevented, true);
    },
    reset: () => elements['reset-lesson'].click(),
    defaultFocused: () => inputs[0].focused === true,
  };
}

test('shipped script shows the lost-log result and correctly scores a prediction', () => {
  const page = mountPage();
  assert.equal(page.text('log'), 'Not recorded');
  page.pick('guess', 'repair-log');
  page.go();
  assert.equal(page.text('decision-title'), 'Repair the log only');
  assert.equal(page.text('prediction'), 'Your prediction matched.');
  assert.match(page.text('log'), /Recorded/);
  assert.equal(page.text('requests'), '0');
  page.go();
  assert.equal(page.text('decision-title'), 'Already recorded');
  assert.equal(page.text('requests'), '0');
});

test('switching cases keeps decisions separate; reset returns focus and clears state', () => {
  const page = mountPage();
  page.pick('guess', 'repair-log');
  page.pick('scenario', 'unknown-allowance');
  page.go();
  assert.equal(page.text('decision-title'), 'Pause: allowance is unknown');
  assert.equal(page.text('prediction'), '');
  page.pick('scenario', 'unknown-target');
  page.go();
  assert.equal(page.text('decision-title'), 'Pause: target status is unknown');
  page.pick('scenario', 'ready');
  page.go();
  page.go();
  assert.equal(page.text('requests'), '1');
  page.reset();
  assert.match(page.text('decision-title'), /Pick a scenario/);
  assert.equal(page.text('requests'), '0');
  assert.equal(page.defaultFocused(), true);
});
