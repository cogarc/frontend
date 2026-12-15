import { isBlockedInput, normalizeModelIntent, resolveDeterministic, type IntentContext, type IntentResult } from './intent';
export type Inference = {device:'webgpu'|'wasm'; generationMs:number; accepted:boolean};
export type IntentRoute = {inference?:Inference; result:IntentResult; source:'webgpu'|'wasm'|'rules'; elapsedMs:number};
export type IntentProgress = {type:'loading'|'progress'|'generating';device?:'webgpu'|'wasm';percent?:number;file?:string};

// Construct only after the user opts in. No worker or model downloads in the rules-only path.
export function createIntentWorker(onProgress: (progress: IntentProgress) => void = ()=>{}) {
  let worker:Worker|undefined;
  let closed=false;
  let seq=0;
  let cancel:(()=>void)|undefined;
  return {
    close() { closed=true; cancel?.(); worker?.terminate(); worker=undefined; },
    async route(text:string,context:IntentContext): Promise<IntentRoute> {
      const started=performance.now();
      const deterministic=resolveDeterministic(text,context);
      const rules=():IntentRoute=>({result:deterministic,source:'rules',elapsedMs:performance.now()-started});
      if(closed || cancel || isBlockedInput(text) || typeof Worker==='undefined') return rules();
      try { worker ??=new Worker(new URL('./intent.worker.ts',import.meta.url),{type:'module'}); }
      catch { return rules(); }
      const instance=worker,id=++seq;
      return new Promise(resolve=>{
        let timer:ReturnType<typeof setTimeout>;
        const finish=(route:IntentRoute,keep=true)=>{
          clearTimeout(timer);
          instance.onmessage=null; instance.onerror=null; cancel=undefined;
          if(!keep){instance.terminate();worker=undefined;}
          resolve(route);
        };
        cancel=()=>finish(rules(),false);
        timer=setTimeout(cancel,180_000);
        instance.onerror=()=>finish(rules(),false);
        instance.onmessage=({data})=>{
          if(data?.id!==id)return;
          if(data.type==='error'){finish(rules(),false);return;}
          if(data.type==='answer'){
            const result=normalizeModelIntent(data.raw,context,text);
            // Do not allow the model to change an explicit, supported operation or
            // target, or to override an ambiguity already identified by rules.
            const explicit=deterministic.intent!=='CLARIFY';
            const same=explicit && result?.intent===deterministic.intent && result.orderId===deterministic.orderId && result.productId===deterministic.productId && result.query===deterministic.query && result.months===deterministic.months;
            const alternate=!explicit && deterministic.clarification?.startsWith('Try asking') && result?.intent!=='CLARIFY';
            if ((data.device==='webgpu'||data.device==='wasm') && typeof data.generationMs==='number' && Number.isFinite(data.generationMs) && data.generationMs>=0) {
              const inference:Inference={device:data.device,generationMs:Math.round(data.generationMs),accepted:Boolean(result && (same || alternate))};
              if(result && inference.accepted) {
                finish({result,source:data.device,elapsedMs:performance.now()-started,inference});return;
              }
              finish({...rules(),inference});return;
            }
            finish(rules());return;
          }
          if(data.type==='loading'||data.type==='progress'||data.type==='generating'){
            if(data.type==='generating'){clearTimeout(timer);timer=setTimeout(()=>finish(rules(),false),90_000);}
            if(data.type==='loading'){clearTimeout(timer);timer=setTimeout(()=>finish(rules(),false),180_000);}
            onProgress(data);
          }
        };
        try { instance.postMessage({id,text,context}); } catch { finish(rules(),false); }
      });
    }
  };
}
