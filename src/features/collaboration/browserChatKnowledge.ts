export const MODEL = 'HuggingFaceTB/SmolLM2-135M-Instruct';
export const MODEL_REVISION = '12fd25f77366fa6b3b4b768ec3050bf629380bac';
export const MODEL_DTYPE = 'q8';
export const MODEL_WEIGHTS = 'onnx/model_quantized.onnx';
export const MODEL_DOWNLOAD_MB = 137;
export const MAX_QUESTION = 700;
export const MAX_NEW_TOKENS = 96;
export const MODEL_EXAMPLE = 'Write a two-line poem about a phone humming on a rainy night.';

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

// Teaching examples use reviewed notes rather than asking a tiny model to
// invent factual explanations. Other prompts still exercise the local model.
export function browserChatReference(question: string): string | undefined {
  const q = question.trim();
  const starter = browserTopics.find((topic) => topic.question.toLowerCase() === q.toLowerCase());
  if (starter) return starter.notes;
  if (!/^(what|where|how|why|when|which|does|do|can|is|are|explain|compare)\b/i.test(q)) return undefined;
  const notes = [
    /hugging\s*face|\bhub\b|transformers\.js|inference (api|server)|send.{0,20}(question|prompt)|where.{0,30}(run|generat)|question.{0,24}(server|browser)/i.test(q) && browserTopics[0].notes,
    /webgpu|webassembly|\bwasm\b/i.test(q) && browserTopics[1].notes,
    /quantiz|\bq8\b|\b8.bit\b|model size|137\s*mb|135\s*million|tiny model|first.{0,20}download/i.test(q) && browserTopics[2].notes,
  ].filter(Boolean);
  return notes.length ? notes.join('\n\n') : undefined;
}

export function browserChatPrompt(turns: ChatTurn[]): { role: 'system' | ChatTurn['role']; content: string }[] {
  return [
    {
      role: 'system',
      content: 'You are a tiny chat model running in the CogArc browser demo. Give short, plain-English replies. The browser runs the model locally. Hugging Face only hosts the model files for this demo.',
    },
    ...turns.slice(-3).map(({ role, content }, i, all) => ({
      role,
      // Bound the past turn more tightly to keep inference practical on a phone.
      content: content.slice(0, i === all.length - 1 ? MAX_QUESTION : 260).replaceAll('<|', '‹|'),
    })),
  ];
}

export function assistantReply(generated: string | { role: string; content: string }[] | undefined): string {
  if (typeof generated === 'string') return generated.trim();
  const last = generated?.at(-1);
  return last?.role === 'assistant' ? last.content.trim() : '';
}
