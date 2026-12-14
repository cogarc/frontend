export const MUSIC_MODEL = 'Xenova/musicgen-small';
export const MUSIC_REVISION = '6a8096dabfff72909ef5eae41461408e29ae20fd';
export const MUSIC_DTYPES = {
  text_encoder: 'q8',
  decoder_model_merged: 'q4',
  encodec_decode: 'fp32',
} as const;

export const MUSIC_WEIGHT_BYTES: Readonly<Record<string, number>> = {
  'onnx/text_encoder_quantized.onnx': 110443015,
  'onnx/decoder_model_merged_q4.onnx': 302373739,
  'onnx/encodec_decode.onnx': 118056304,
};
export const MUSIC_TOTAL_BYTES = Object.values(MUSIC_WEIGHT_BYTES).reduce((total, bytes) => total + bytes, 0);
export const MUSIC_DOWNLOAD_MB = Math.round(MUSIC_TOTAL_BYTES / 1_000_000);
export const MUSIC_SAMPLE_RATE = 32000;
export const MUSIC_CLIP_SECONDS = 30;
export const MUSIC_FRAMES_PER_SECOND = 50;
export const MUSIC_CODEBOOK_DELAY_STEPS = 3;
export const MUSIC_TOKEN_LIMIT = MUSIC_CLIP_SECONDS * MUSIC_FRAMES_PER_SECOND + MUSIC_CODEBOOK_DELAY_STEPS;
export const MUSIC_CLIP_SAMPLES = MUSIC_CLIP_SECONDS * MUSIC_SAMPLE_RATE;
export const MUSIC_MAX_PROMPT = 300;
export const MUSIC_EXAMPLE = 'Warm electric piano chords, brushed drums and a soft bass, instrumental';

export type MusicRequest = { id: number; prompt: string };
export type MusicEvent = { id: number } & (
  | { type: 'loading' }
  | { type: 'progress'; percent: number }
  | { type: 'generating'; steps: number }
  | { type: 'decoding' }
  | { type: 'audio'; wav: ArrayBuffer; seconds: number }
  | { type: 'error' }
);

export type MusicPhase = 'loading' | 'generating' | 'decoding';

const MINUTE = 60 * 1000;
const PHASE_BUDGET: Record<MusicPhase, { idle: number; limit: number }> = {
  loading: { idle: 3 * MINUTE, limit: 30 * MINUTE },
  generating: { idle: 4 * MINUTE, limit: 60 * MINUTE },
  decoding: { idle: 8 * MINUTE, limit: 8 * MINUTE },
};

/** Activity extends the idle window, never the phase's fixed deadline. */
export function musicPhaseTimeout(phase: MusicPhase, elapsedMs: number): number {
  const { idle, limit } = PHASE_BUDGET[phase];
  return Math.max(0, Math.min(idle, limit - elapsedMs));
}
