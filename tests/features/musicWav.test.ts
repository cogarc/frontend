import { encodeMusicWav } from '@/features/multimodal/musicWav';

test('encodes playable little-endian mono PCM16 and clips out-of-range samples', () => {
  const bytes = encodeMusicWav(new Float32Array([-2, -0.5, 0, 0.5, 2]), 32000);
  const wav = new DataView(bytes);
  expect(Array.from(new Uint8Array(bytes, 0, 4))).toEqual([82, 73, 70, 70]);
  expect(wav.getUint32(4, true)).toBe(bytes.byteLength - 8);
  expect(wav.getUint16(20, true)).toBe(1);
  expect(wav.getUint16(22, true)).toBe(1);
  expect(wav.getUint32(24, true)).toBe(32000);
  expect(wav.getUint16(34, true)).toBe(16);
  expect(wav.getUint32(40, true)).toBe(10);
  expect(Array.from({ length: 5 }, (_, i) => wav.getInt16(44 + i * 2, true))).toEqual([
    -32768, -16384, 0, 16384, 32767,
  ]);
});
