import { env, pipeline, TextStreamer, type TextGenerationPipeline } from '@huggingface/transformers';
import type { ChatDevice, ChatEvent, GenerateRequest } from './chatProtocol';
import { MODEL, MODEL_REVISION, sanaPrompt } from './sanaKnowledge';

// Use one ORT CPU thread: works on sites without cross-origin isolation.
env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
const wasmOptions = env.backends.onnx.wasm;
if (wasmOptions) {
  wasmOptions.numThreads = 1;
  wasmOptions.proxy = false; // This pipeline already runs in a dedicated worker.
}

let runtime: TextGenerationPipeline | undefined;
let device: ChatDevice | undefined;
let busy = false;

async function preferredDevice(): Promise<ChatDevice> {
  // WebGPU may be exposed but unavailable (policy, drivers, or device limits).
  const gpu = (navigator as Navigator & {
    gpu?: { requestAdapter: () => Promise<object | null> };
  }).gpu;
  try {
    return await gpu?.requestAdapter() ? 'webgpu' : 'wasm';
  } catch {
    return 'wasm';
  }
}

self.onmessage = async ({ data: { id, turns, forceWasm } }: MessageEvent<GenerateRequest>) => {
  if (busy) return;
  busy = true;
  const send = (event: ChatEvent) => self.postMessage(event);

  try {
    device ??= forceWasm ? 'wasm' : await preferredDevice();
    if (!runtime) {
      send({ id, type: 'loading', device });
      runtime = await pipeline<'text-generation'>('text-generation', MODEL, {
        revision: MODEL_REVISION,
        device,
        dtype: 'q4',
        progress_callback: (event) => {
          if (event.status === 'progress' && event.file.endsWith('/model_q4.onnx') &&
              Number.isFinite(event.progress)) {
            send({ id, type: 'progress', percent: Math.floor(event.progress) });
          }
        },
      });
    }

    send({ id, type: 'generating', device });
    const output = await runtime(sanaPrompt(turns), {
      max_new_tokens: 220,
      do_sample: false,
      repetition_penalty: 1.12,
      return_full_text: false,
      streamer: new TextStreamer(runtime.tokenizer, {
        skip_prompt: true,
        callback_function: (text) => { if (text) send({ id, type: 'chunk', text }); },
      }),
    });
    const first = output[0];
    const answer = first && 'generated_text' in first ? first.generated_text : undefined;
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('Empty model output');
    send({ id, type: 'answer', text: answer.trim() });
  } catch {
    // The UI terminates this worker on error. A fallback gets a clean ONNX
    // runtime rather than inheriting a failed WebGPU session or execution queue.
    send({ id, type: 'error', device });
  } finally {
    busy = false;
  }
};
