'use strict';

// The lesson never calls a provider. Every receipt and allowance below is a fixture.
const operation = Object.freeze({
  id: 'preview-001', project: 'lesson-demo', environment: 'preview', revision: 'example-r1',
});
const now = 1000;
const allowance = Object.freeze({ verified: true, canRun: true, nextEligibleAt: now, noChargeConfirmed: true });
const scopeKeys = Object.keys(operation);
const receipt = Object.freeze({ ...operation, status: 'ready', receiptId: 'receipt-001' });
const examples = Object.freeze({
  'lost-log': { lookup: { kind: 'found', receipts: [receipt] }, allowance: null },
  'unknown-allowance': { lookup: { kind: 'absent' }, allowance: null },
  ready: { lookup: { kind: 'absent' }, allowance },
  'unknown-target': { lookup: { kind: 'unknown' }, allowance },
});

function sameOperation(a, b) {
  return Boolean(a && b && scopeKeys.every((key) =>
    typeof a[key] === 'string' && a[key].length > 0 && a[key] === b[key]));
}

function matchesLog(log, target) {
  return sameOperation(log, target) && log.status === target.status &&
      log.receiptId === target.receiptId;
}

function initialState(scenario = 'lost-log') {
  if (!Object.hasOwn(examples, scenario)) throw new Error('Unknown scenario');
  return {
    ...structuredClone(examples[scenario]),
    intent: { ...operation },
    time: now,
    log: null,
    previewRequests: 0,
  };
}

function decide(state) {
  const { intent, lookup, log, allowance, time } = state;
  if (!sameOperation(intent, intent)) return 'pause-intent';
  if (lookup?.kind === 'found') {
    const found = lookup.receipts;
    if (!Array.isArray(found) || found.length !== 1 || !sameOperation(intent, found[0]) ||
        found[0].status !== 'ready' || typeof found[0].receiptId !== 'string' ||
        !found[0].receiptId.trim()) {
      return 'pause-receipt';
    }
    if (!log) return 'repair-log';
    return matchesLog(log, found[0]) ? 'already-recorded' : 'pause-receipt';
  }
  if (lookup?.kind !== 'absent') return 'pause-target';
  if (log) return 'pause-receipt'; // A missing receipt and a completed log disagree.
  if (allowance?.verified !== true || typeof allowance.canRun !== 'boolean' ||
      !Number.isFinite(allowance.nextEligibleAt) || !Number.isFinite(time)) return 'pause-allowance';
  if (!allowance.canRun || time < allowance.nextEligibleAt) return 'pause-window';
  if (allowance.noChargeConfirmed !== true) return 'pause-cost';
  return 'request-preview';
}

function step(state) {
  const decision = decide(state);
  if (decision === 'repair-log') {
    return { decision, state: { ...state, log: { ...state.lookup.receipts[0] } } };
  }
  if (decision === 'request-preview') {
    const simulated = { ...state.intent, status: 'ready', receiptId: 'mock-' + state.intent.id };
    return {
      decision,
      state: {
        ...state,
        lookup: { kind: 'found', receipts: [simulated] },
        log: { ...simulated },
        previewRequests: state.previewRequests + 1,
      },
    };
  }
  return { decision, state };
}

const explanations = {
  'repair-log': ['Repair the log only', 'The receipt matches the intended operation. The worker can record that evidence without asking for another preview.'],
  'already-recorded': ['Already recorded', 'Both the receipt and the log agree. Checking again did not make a new request.'],
  'pause-allowance': ['Pause: allowance is unknown', 'The worker confirmed that nothing ran, but cannot verify allowance. It should wait for evidence rather than retry on a guess.'],
  'pause-window': ['Pause: the allowance window is closed', 'A new calendar day does not override the actual next eligible time.'],
  'pause-target': ['Pause: target status is unknown', 'A failed status check is different from proof that nothing ran. Check the target before repeating the action.'],
  'pause-receipt': ['Pause: evidence does not agree', 'The worker needs one ready receipt for this operation, revision, environment, and project. It should not guess which record is right.'],
  'pause-cost': ['Pause: no-charge operation is unverified', 'Available allowance does not prove that this action cannot incur a charge.'],
  'pause-intent': ['Pause: the original operation is unclear', 'Recover the operation ID, revision, environment, and project before taking action.'],
  'request-preview': ['Request one simulated preview', 'The worker confirmed nothing ran, verified the no-charge allowance, and recorded one mock receipt.'],
};

function mount(doc) {
  const el = (id) => doc.getElementById(id);
  const form = el('lab');
  const selected = (name) => form.querySelector('input[name="' + name + '"]:checked')?.value;
  let state = initialState(selected('scenario'));
  const put = (id, value) => { el(id).textContent = value; };
  function render(decision, guess) {
    put('operation', state.intent.id + ' / ' + state.intent.revision + ' / ' + state.intent.environment);
    put('target', state.lookup.kind === 'found' ? 'Ready · ' + state.lookup.receipts[0].receiptId :
      state.lookup.kind === 'absent' ? 'Confirmed absent' : 'Unknown · no authoritative response');
    put('log', state.log ? 'Recorded · ' + state.log.receiptId : 'Not recorded');
    put('allowance', state.allowance ? 'Verified in this scenario' : 'Unverified in this scenario');
    put('requests', String(state.previewRequests));
    put('decision-title', decision ? explanations[decision][0] : 'Pick a scenario, then check the decision.');
    put('decision-explanation', decision ? explanations[decision][1] : '');
    const key = decision?.startsWith('pause-') ? 'pause' : decision;
    put('prediction', guess && key && key !== 'already-recorded' ?
        (guess === key ? 'Your prediction matched.' : 'Compare your prediction with the evidence above.') : '');
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const next = step(state);
    state = next.state;
    render(next.decision, selected('guess'));
  });
  form.addEventListener('change', (event) => {
    if (event.target.name !== 'scenario') return;
    state = initialState(selected('scenario'));
    for (const input of form.querySelectorAll('input[name="guess"]')) input.checked = false;
    render();
  });
  el('reset-lesson').addEventListener('click', () => {
    form.reset();
    state = initialState(selected('scenario'));
    render();
    form.querySelector('input[name="scenario"]:checked')?.focus();
  });
  render();
}

if (typeof module === 'object' && module.exports) {
  module.exports = { initialState, decide, step, mount };
} else {
  mount(document);
}
