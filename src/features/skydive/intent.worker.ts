import { env, pipeline, type TextGenerationPipeline } from '@huggingface/transformers';
import { MODEL, MODEL_REVISION, intents, type IntentContext } from './intent';

type Device = 'webgpu' | 'wasm';
env.allowLocalModels = false;
env.useBrowserCache = typeof caches !== 'undefined';
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.proxy = false;
}
let pipe: TextGenerationPipeline | undefined;
let device: Device | undefined;
let busy = false;
self.onmessage = async ({data}: MessageEvent<{id:number,text:string,context:IntentContext}>) => {
  if (busy) return;
  busy = true;
  const {id,text,context}=data;
  const started=performance.now();
  const send=(message:object)=>self.postMessage({id,...message});
  async function run(next:Device) {
    if (!pipe || device !== next) {
      device=next;
      send({type:'loading',device});
      pipe=await pipeline<'text-generation'>('text-generation',MODEL,{device,revision:MODEL_REVISION,dtype:'q4',progress_callback:e=>{
        if(e.status==='progress' && Number.isFinite(e.progress)) send({type:'progress',device,file:e.file,percent:Math.max(0,Math.min(100,Math.floor(e.progress)))});
      }});
    }
    send({type:'generating',device});
    const prompt = pipe.tokenizer.apply_chat_template([
      {role:'system',content:`Classify the retail demo request. Reply with exactly one compact JSON object. Allowed intents: ${intents.join(', ')}. Optional keys: orderId (5 digits, shown or supplied), productId (explicit), query (exact product words from request), months (1–12). Never return URLs, tools or code. Unknown requests: {"intent":"CLARIFY"}. Example: track 10002 -> {"intent":"TRACK_ORDER","orderId":"10002"}.`},
      {role:'user',content:JSON.stringify({request:text,visibleOrders:context.visibleOrders.slice(0,30),activeOrderId:context.activeOrderId,activeProductId:context.activeProductId})},
    ],{tokenize:false,add_generation_prompt:true});
    if(typeof prompt!=='string') throw new Error('Invalid template');
    const generationStart=performance.now();
    const output=await pipe(prompt,{max_new_tokens:65,do_sample:false,return_full_text:false});
    const first=output[0];
    if(!first || !('generated_text' in first) || typeof first.generated_text!=='string') throw new Error('Missing intent');
    send({type:'answer',device,raw:first.generated_text,elapsedMs:performance.now()-started,generationMs:performance.now()-generationStart});
  }
  try {
    const gpu=(navigator as Navigator & {gpu?:{requestAdapter:()=>Promise<object|null>}}).gpu;
    let preferred=device;
    if(!preferred) {
      try { preferred=(await gpu?.requestAdapter()) ? 'webgpu' : 'wasm'; } catch { preferred='wasm'; }
    }
    try { await run(preferred); } catch {
      if(preferred==='wasm') throw new Error('WASM unavailable');
      if(pipe) { try { await pipe.dispose(); } catch { /* the failed device is no longer used */ } }
      pipe=undefined;
      await run('wasm');
    }
  } catch {
    pipe=undefined;
    send({type:'error',device});
  } finally { busy=false; }
};
