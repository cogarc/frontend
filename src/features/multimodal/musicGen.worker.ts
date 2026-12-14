import { AutoTokenizer, env, MusicgenForConditionalGeneration } from '@huggingface/transformers';
import {
  MUSIC_CLIP_SAMPLES, MUSIC_CLIP_SECONDS, MUSIC_DTYPES, MUSIC_MAX_PROMPT, MUSIC_MODEL, MUSIC_REVISION, MUSIC_SAMPLE_RATE,
  MUSIC_TOKEN_LIMIT, MUSIC_TOTAL_BYTES, MUSIC_WEIGHT_BYTES, type MusicEvent, type MusicRequest,
} from './musicGenConfig';
import { encodeMusicWav } from './musicWav';

env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
const wasm = env.backends.onnx.wasm;
if (wasm) {
  // The ordinary site works without cross-origin isolation. Isolated hosts can use more cores.
  wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  wasm.proxy = false; // We're already in a dedicated worker.
}

let runtime: Awaited<ReturnType<typeof MusicgenForConditionalGeneration.from_pretrained>> | undefined;
let tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>> | undefined;
let busy = false;

self.onmessage = async ({ data: { id, prompt } }: MessageEvent<MusicRequest>) => {
  if (busy) return;
  busy = true;
  const send = (event: MusicEvent, transfer?: Transferable[]) => {
    // These are worker messages, never network requests.
    self.postMessage(event, { transfer });
  };

  try {
    const text = prompt.trim().slice(0, MUSIC_MAX_PROMPT);
    if (!text) throw new Error('Empty prompt');

    if (!runtime || !tokenizer) {
      send({ type: 'loading', id });
      const loaded = new Map<string, number>();
      let lastPercent = -1;
      let lastSentAt = 0;
      const token = await AutoTokenizer.from_pretrained(MUSIC_MODEL, { revision: MUSIC_REVISION });
      const model = await MusicgenForConditionalGeneration.from_pretrained(MUSIC_MODEL, {
        revision: MUSIC_REVISION,
        dtype: MUSIC_DTYPES,
        device: 'wasm',
        progress_callback: (event) => {
          if (event.status !== 'done' && event.status !== 'progress') return;
          const size = MUSIC_WEIGHT_BYTES[event.file];
          if (!size) return;
          if (event.status === 'done') loaded.set(event.file, size);
          else if (event.status === 'progress' && Number.isFinite(event.loaded)) {
            loaded.set(event.file, Math.min(size, Math.max(event.loaded, loaded.get(event.file) ?? 0)));
          } else return;
          const total = [...loaded.values()].reduce((sum, bytes) => sum + bytes, 0);
          const percent = Math.floor(100 * total / MUSIC_TOTAL_BYTES);
          const now = performance.now();
          // Progress can be real even when the displayed integer percentage has not changed.
          if (percent === lastPercent && now - lastSentAt < 2000) return;
          lastPercent = percent;
          lastSentAt = now;
          send({ id, type: 'progress', percent });
        },
      });
      runtime = model;
      tokenizer = token;
    }

    send({ id, type: 'generating', steps: 0 });
    // The streamer is called once for the initial IDs, then once per generated step.
    let steps = -1;
    const audio = await runtime.generate({
      ...tokenizer(text),
      max_new_tokens: MUSIC_TOKEN_LIMIT,
      do_sample: true,
      guidance_scale: 1,
      streamer: {
        put() {
          steps++;
          if (steps > 0 && (steps % 10 === 0 || steps === MUSIC_TOKEN_LIMIT)) {
            send({ id, type: 'generating', steps });
          }
        },
        end() { send({ id, type: 'decoding' }); },
      },
    });
    if (!('data' in audio) || !(audio.data instanceof Float32Array) ||
        audio.data.length !== MUSIC_CLIP_SAMPLES ||
        audio.data.some((sample) => !Number.isFinite(sample))) {
      throw new Error('MusicGen did not return a complete 30-second clip');
    }
    const wav = encodeMusicWav(audio.data, MUSIC_SAMPLE_RATE);
    send({ id, type: 'audio', wav, seconds: MUSIC_CLIP_SECONDS }, [wav]);
  } catch {
    // The UI closes a failed worker before another attempt.
    send({ id, type: 'error' });
  } finally {
    busy = false;
  }
};
