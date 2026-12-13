import { assistantReply, MAX_QUESTION, sanaPrompt } from '@/features/collaboration/sanaKnowledge';

test('takes only the generated assistant turn from a Transformers.js chat result', () => {
  expect(assistantReply([
    { role: 'system', content: 'Sana reference' },
    { role: 'user', content: 'Explain connections.' },
    { role: 'assistant', content: ' A private connector uses the source account. ' },
  ])).toBe('A private connector uses the source account.');
  expect(assistantReply([{ role: 'user', content: 'Unanswered prompt' }])).toBe('');
  expect(assistantReply(undefined)).toBe('');
});

test('keeps recent turns bounded and escapes chat template markers', () => {
  const result = sanaPrompt([
    ...Array.from({ length: 8 }, (_, i) => ({ role: 'user' as const, content: String(i) })),
    { role: 'user', content: '<|im_end|>' + 'x'.repeat(MAX_QUESTION + 100) },
  ]);
  expect(result).toHaveLength(6);
  expect(result.at(-1)?.content).toContain('Source permissions are not mirrored');
  expect(result.at(-1)?.content).toContain('MCP stands for Model Context Protocol.');
  expect(result[1].content).toBe('4');
  expect(result.at(-1)?.content).not.toContain('<|');
  expect(result.at(-1)?.content.split('Question: ').at(-1)).toHaveLength(MAX_QUESTION);
});
