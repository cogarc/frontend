# Hugging Face chat in your browser

Open **Collaboration** in the left navigation. Pick a starter question and select **Send** for a checked explanation without a model download. Select **Try the local model**, then **Send**, to generate a reply with SmolLM2. Free-form prompts also use the local model.

## What runs where?

1. **On Hugging Face Hub:** The pinned [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) checkpoint, tokenizer, and configuration are public model assets. The 8-bit ONNX weight file is 137,147,981 bytes (about 137 MB), down from about 388 MB in the previous build. The browser also downloads tokenizer and ONNX runtime files.
2. **In your browser:** A dedicated worker loads the model through [Transformers.js v3.8.1](https://huggingface.co/docs/transformers.js/v3.8.1/index). On browsers with a compatible adapter it tries WebGPU. If WebGPU is unavailable or fails it runs with WebAssembly on the CPU, without switching weight files. CPU inference uses one thread and does not require cross-origin isolation.
3. **In the chat:** The worker receives your question and at most one compact prior exchange, then streams up to 96 new tokens on a model request. No inference request, API key, or prompt goes to Hugging Face or another inference provider. This tiny model can give incorrect answers; check the built-in reference.

The first generated reply can use significant data; use Wi-Fi if that matters. A phone still needs memory to load and run the model, and CPU fallback can be slow. The browser may cache assets for reuse. **Stop** ends the worker. A refresh or leaving the page clears the in-memory messages.

## Verify

Run `npx playwright test tests/e2e/collaboration.spec.ts --project=chromium` for navigation, no initial download, and simulated fallback/retry coverage. To test real generation, open a production build from a secure context (HTTPS or localhost) in a fresh profile. Try **Hub download vs. inference** and check that it uses no model assets. Then select **Try the local model** and confirm the download contains only model/runtime assets. Try a browser without a GPU adapter to verify **WASM (CPU)**. For mobile performance, run on an actual target phone, not just a narrow desktop viewport.
