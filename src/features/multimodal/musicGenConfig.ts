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
export const MUSIC_TOKEN_LIMIT = 100;
export const MUSIC_MAX_PROMPT = 300;
export const MUSIC_EXAMPLE = 'Warm electric piano chords, brushed drums and a soft bass, instrumental';

export type MusicRequest = { id: number; prompt: string };
export type MusicEvent = { id: number } & (
  | { type: 'loading' }
  | { type: 'progress'; percent: number }
  | { type: 'generating' }
  | { type: 'audio'; wav: ArrayBuffer; seconds: number }
  | { type: 'error' }
);
