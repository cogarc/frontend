import type { ChatTurn } from './browserChatKnowledge';

export type ChatDevice = 'webgpu' | 'wasm';
export type GenerateRequest = { id: number; turns: ChatTurn[]; forceWasm: boolean };
export type ChatEvent = { id: number } & (
  | { type: 'loading'; device: ChatDevice }
  | { type: 'progress'; percent: number }
  | { type: 'generating'; device: ChatDevice }
  | { type: 'chunk' | 'answer'; text: string }
  | { type: 'error'; device?: ChatDevice }
);
