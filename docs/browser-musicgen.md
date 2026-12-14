# Browser MusicGen demo

On CogArc, open **Multi-modal Demos → Audio Generation**. Describe an instrumental sound or select **Use an example**. Select **Download model and generate** to opt into the first model download. Once the 30-second clip is ready, use the player or **Download WAV**.

## How it works

- The app fetches [Xenova/musicgen-small](https://huggingface.co/Xenova/musicgen-small) at a pinned Hub revision only after generation is requested. The q8 text encoder, q4 merged music decoder, and fp32 EnCodec decoder together weigh about 531 MB, plus a small tokenizer and the ONNX WASM runtime. Model cache reuse depends on the browser.
- Transformers.js v3.8.1 runs on the CPU in a dedicated worker using WASM. Generation is limited to 1,503 audio-token steps, and the worker produces mono 32 kHz PCM16 WAV. No prompt, clip, or API key goes to a server. No cloud inference account is required.
- **Stop** terminates the worker. Switching tabs or leaving the demo also frees the worker and releases the player URL. One worker can generate multiple clips while the audio panel is open.
- Desktop browsers and Wi-Fi are recommended. A 30-second render can take many minutes on the CPU; keep the tab open. The UI shows render progress and separates download, generation, and WAV preparation timeouts. Phone browsers may lack the memory or CPU speed to complete a run. No model is downloaded just by opening the panel or choosing an example.

This is a noncommercial educational demo. The original [MusicGen weights are by Meta](https://huggingface.co/facebook/musicgen-small), with the quantized ONNX conversion by Xenova. Weights are licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).

## Verify

Run `npx playwright test tests/e2e/musicgen.spec.ts --project=chromium` for download consent, failure recovery, and player wiring. The WAV unit test checks PCM encoding. For real-model validation, generate with the example and check that the decoded player has a 30-second duration and plays sound; the WAV must contain 960,000 mono samples at 32 kHz. A network inspection should show asset downloads only, not the prompt or the generated clip.
