# On-device Sana integration chat

Open **Collaboration** in the left navigation. Pick a starter question or type your own, then select **Send**. The chat is an independent teaching demo for Sana Agents; it does not connect to Sana, fetch workspace data, or execute MCP tools.

## How it works

- The first send starts a dedicated browser worker. It loads `HuggingFaceTB/SmolLM2-360M-Instruct` via `@huggingface/transformers` 3.8.1, with a pinned Hub revision and a quantized q4 checkpoint. The weights are about 388 MB; the browser also fetches tokenizer/config files and the versioned ONNX WASM runtime. Those are asset downloads, not inference requests.
- The worker tries **WebGPU** when it can get an adapter. If initialization or generation fails, it retries that question once with **WASM** and keeps using WASM for the session. Devices without an adapter go directly to WASM. ONNX CPU inference uses one thread so the site does not need cross-origin isolation.
- A small, local reference based on [Sana's integrations overview](https://support.sana.ai/en/articles/148543-integrations-101) and [MCP guide](https://support.sana.ai/en/articles/357502-mcp-integration-guide) grounds the prompt. Only two completed turns plus the current question are kept in model context. Generated text is displayed as text; the separate reference is available even if the download fails.
- No API key or inference server is used. Messages and ratings last until the page is left or reloaded. Model assets can stay in the browser's cache. **Stop** closes the worker, so retrying may need to reinitialize the model. WASM can be slow on phones, and memory-limited devices may not fit the model.

## Verify

Run the collaboration Playwright tests with `npx playwright test tests/e2e/collaboration.spec.ts --project=chromium`. They exercise navigation and chat UI without downloading weights.

For an actual inference smoke test, run the production build in a current secure-context browser (HTTPS or localhost). In DevTools, start with a fresh browser profile and confirm no model requests before clicking **Send**. Ask how centralized and shared integrations differ. Wait for the locally generated answer and check the device label. Repeat on a device with no WebGPU adapter; the label should read **WASM (CPU)**. Confirm that model/CDN requests only fetch assets and do not contain the question or conversation. Compare the result with the built-in Sana reference before relying on permission advice.
