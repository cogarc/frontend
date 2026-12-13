export const MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';
export const MODEL_REVISION = '12fd25f77366fa6b3b4b768ec3050bf629380bac';
export const MODEL_DTYPE = 'q8';
export const MODEL_WEIGHTS = 'onnx/model_quantized.onnx';
export const MODEL_DOWNLOAD_MB = 137;
export const MAX_QUESTION = 700;
export const MAX_NEW_TOKENS = 128;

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
    notes: 'Hugging Face Hub hosts the public model files. This demo downloads the SmolLM2 weights and tokenizer from the Hub. Transformers.js generates the answer in your browser, without a hosted inference API. The model files come over the network; your question stays on the device.',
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
  const facts = [
    'Hugging Face Hub only hosts the model files for this demo. The browser generates answers locally. User prompts are never sent to Hugging Face or a hosted inference endpoint.',
    'Transformers.js runs the pinned SmolLM2-135M-Instruct checkpoint in a worker. It tries WebGPU (GPU) and falls back to WASM (CPU) with the same q8 model.',
    'The 8-bit quantized weights are about 137 MB. Lower precision reduces file size but the small model can make mistakes. Nothing is downloaded until the first Send.',
  ].join('\n');
  const recent = turns.slice(-3).map(({ role, content }, i, all) => ({
    role,
    // Bound the past turn more tightly to keep inference practical on a phone.
    content: content.slice(0, i === all.length - 1 ? MAX_QUESTION : 260).replaceAll('<|', '‹|'),
  }));
  const question = recent.pop()?.content ?? '';
  return [
    {
      role: 'system',
      content: 'Explain browser AI for beginners using the Hugging Face integration. Use the supplied facts, never invent capabilities, and answer directly in plain English.',
    },
    ...recent,
    {
      role: 'user',
      content: `Verified facts about this demo:\n${facts}\n\nUsing these facts, give a short answer.\nQuestion: ${question}`,
    },
  ];
}

export function assistantReply(generated: string | { role: string; content: string }[] | undefined): string {
  if (typeof generated === 'string') return generated.trim();
  const last = generated?.at(-1);
  return last?.role === 'assistant' ? last.content.trim() : '';
}
