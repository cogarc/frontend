import {
  MUSIC_CLIP_SAMPLES, MUSIC_SAMPLE_RATE, MUSIC_TOKEN_LIMIT, musicPhaseTimeout,
} from '@/features/multimodal/musicGenConfig';

test('requests 1,503 MusicGen steps for 30 seconds of mono output', () => {
  expect(MUSIC_TOKEN_LIMIT).toBe(1503);
  expect(MUSIC_CLIP_SAMPLES).toBe(960000);
  expect(MUSIC_CLIP_SAMPLES / MUSIC_SAMPLE_RATE).toBe(30);
});

test('generation progresses past six minutes without losing the stall or phase cap', () => {
  expect(musicPhaseTimeout('generating', 8 * 60_000)).toBe(4 * 60_000);
  expect(musicPhaseTimeout('generating', 59 * 60_000)).toBe(60_000);
  expect(musicPhaseTimeout('generating', 60 * 60_000)).toBe(0);
  expect(musicPhaseTimeout('loading', 29 * 60_000)).toBe(60_000);
  expect(musicPhaseTimeout('loading', 30 * 60_000)).toBe(0);
  expect(musicPhaseTimeout('decoding', 5 * 60_000)).toBe(3 * 60_000);
});
