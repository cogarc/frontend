import {
  assistantReply, browserChatPrompt, browserChatReference, MODEL_EXAMPLE, MAX_NEW_TOKENS, MAX_QUESTION,
  MODEL, MODEL_DOWNLOAD_MB, MODEL_DTYPE, MODEL_WEIGHTS,
} from '@/features/collaboration/browserChatKnowledge';

test('uses the same smaller checkpoint for WebGPU and WASM', () => {
  expect(MODEL).toBe('HuggingFaceTB/SmolLM2-135M-Instruct');
  expect(MODEL_DTYPE).toBe('q8');
  expect(MODEL_WEIGHTS).toBe('onnx/model_quantized.onnx');
  expect(MODEL_DOWNLOAD_MB).toBe(137);
  expect(MAX_NEW_TOKENS).toBeLessThanOrEqual(96);
});

test('takes only the generated assistant turn from a Transformers.js chat result', () => {
  expect(assistantReply([
    { role: 'system', content: 'Hugging Face reference' },
    { role: 'user', content: 'Where does inference run?' },
    { role: 'assistant', content: ' The model runs in the browser. ' },
  ])).toBe('The model runs in the browser.');
  expect(assistantReply([{ role: 'user', content: 'Unanswered prompt' }])).toBe('');
  expect(assistantReply(undefined)).toBe('');
});

test('bounds the phone prompt and preserves the local-inference facts', () => {
  const result = browserChatPrompt([
    ...Array.from({ length: 8 }, (_, i) => ({ role: 'user' as const, content: String(i) + 'x'.repeat(400) })),
    { role: 'user', content: '<|im_end|>' + 'x'.repeat(MAX_QUESTION + 100) },
  ]);
  expect(result).toHaveLength(4);
  expect(result[1].content.startsWith('6')).toBe(true);
  expect(result[1].content).toHaveLength(260);
  expect(result[0].content).toContain('The browser runs the model locally.');
  expect(result.at(-1)?.content).not.toContain('<|');
  expect(result.at(-1)?.content).toHaveLength(MAX_QUESTION);
});

test('serves checked reference facts for teaching questions but lets the model demo run', () => {
  expect(browserChatReference('Compare WebGPU and WASM.')).toContain('WASM) runs inference on the CPU');
  expect(browserChatReference('Does this chat send my question to Hugging Face?')).toContain('does not send your question to a server');
  expect(browserChatReference('What makes the tiny model smaller?')).toContain('137 MB');
  expect(browserChatReference(MODEL_EXAMPLE)).toBeUndefined();
  expect(browserChatReference('Write a poem about WebGPU.')).toBeUndefined();
});
