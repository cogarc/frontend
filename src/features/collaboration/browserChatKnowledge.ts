export const MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';
export const MODEL_REVISION = '12fd25f77366fa6b3b4b768ec3050bf629380bac';
export const MODEL_DTYPE = 'q8';
export const MODEL_WEIGHTS = 'onnx/model_quantized.onnx';
export const MODEL_DOWNLOAD_MB = 137;
export const MAX_QUESTION = 700;
export const MAX_NEW_TOKENS = 96;

export const browserSources = {
  hub: {
    label: 'Hugging Face: Hub documentation',
    url: 'https://huggingface.co/docs/hub/index',
  },
  transformers: {
    label: 'Hugging Face: Transformers.js v3',
    url: 'https://huggingface.co/docs/transformers.js/v3.8.1/index',
  },
};

export const browserTopics = [
  {
    label: 'Hub download vs. inference',
    question: 'Does this chat send my question to Hugging Face, or run the model in my browser?',
    notes: 'Hugging Face Hub hosts the model files. This demo downloads those files, then your browser generates the answer on your device. It does not send your question to a server.',
  },
  {
    label: 'WebGPU vs. WASM',
    question: 'What is the difference between WebGPU and WASM in this Hugging Face demo?',
    notes: 'WebGPU lets the browser use a compatible GPU. WebAssembly (WASM) runs inference on the CPU when WebGPU is unavailable or fails. Both paths use the same local model and weights. WASM can be slower, particularly on older phones.',
  },
  {
    label: 'Why a tiny model?',
    question: 'How do a small model and 8-bit quantization make this Hugging Face demo easier to run on a phone?',
    notes: 'SmolLM2-135M has about 135 million parameters. The quantized q8 model stores much of the weight data at 8-bit precision. This reduces the weight download to about 137 MB and can reduce memory needs, at the cost of some answer quality. The browser still needs extra memory to run the model.',
  },
] as const;

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export function browserChatPrompt(turns: ChatTurn[]): { role: 'system' | ChatTurn['role']; content: string }[] {
  const recent = turns.slice(-3).map(({ role, content }, i, all) => ({
    role,
    // Bound the past turn more tightly to keep inference practical on a phone.
    content: content.slice(0, i === all.length - 1 ? MAX_QUESTION : 260).replaceAll('<|', '‹|'),
  }));
  const question = recent.pop()?.content ?? '';
  // Give the small model the nearest matching fact instead of mixing three topics.
  const aboutEngine = /webgpu|webassembly|wasm|\bcpu\b|\bgpu\b/i.test(question);
  const aboutSize = /quantiz|\bq8\b|\b8.bit\b|weight size|137\s*mb|135\s*million|tiny model/i.test(question);
  const matches = [aboutEngine && browserTopics[1].notes, aboutSize && browserTopics[2].notes].filter(Boolean);
  const facts = matches.length ? matches.join(' ') : browserTopics[0].notes;
  return [
    {
      role: 'system',
      content: 'Explain how this browser demo works. Use the facts in the question. Answer in one or two short sentences. Do not add details you are not given.',
    },
    ...recent,
    {
      role: 'user',
      content: `Fact: ${facts}\nQuestion: ${question}\nShort answer:`,
    },
  ];
}

export function assistantReply(generated: string | { role: string; content: string }[] | undefined): string {
  if (typeof generated === 'string') return generated.trim();
  const last = generated?.at(-1);
  return last?.role === 'assistant' ? last.content.trim() : '';
}
