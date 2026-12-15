'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Chip, FormControlLabel, LinearProgress, Paper, Stack, Switch, TextField, Typography } from '@mui/material';
import { ComponentCard } from './ComponentCard';
import { catalog, orderId, type ComponentEvent, type ComponentResult, type Descriptor } from './contracts';
import { isBlockedInput, resolveDeterministic, type IntentContext, type IntentResult } from './intent';
import { createIntentWorker, type IntentProgress, type Inference } from './intent-client';
import { selectionActions, type SelectionChoice } from './SelectionProvider';

type Entry = { key: string; text?: string; user?: boolean; result?: ComponentResult; source?: string; classifyMs?: number; inference?: Inference; componentNames?: string[] };
const suggestions = ['Show me my recent orders', 'Track my order #10002', 'How much did I spend in the last six months?', 'What can you help me with?'];
const fresh = (): IntentContext => ({ visibleOrders: [] });
const api = '/api/skydive';

async function readApi(options?: RequestInit) {
  const response = await fetch(api, { cache:'no-store', ...options });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : 'The MCP services could not respond.');
  return data;
}

async function streamResult(body: string, signal: AbortSignal, onStage: (value: string)=>void): Promise<ComponentResult> {
  const response = await fetch(api, { method:'POST', headers:{'Content-Type':'application/json',Accept:'text/event-stream'},body,signal,cache:'no-store' });
  if (!response.ok) {
    const data = await response.json();
    throw new Error(typeof data.error === 'string' ? data.error : 'The MCP services could not respond.');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The response stream is missing.');
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      buffer += decoder.decode(next.value,{stream:true});
      if (buffer.length > 140_000) throw new Error('The demo response was too large.');
      let end: number;
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0,end).split('\n');
        buffer = buffer.slice(end+2);
        const event = frame.find(line=>line.startsWith('event: '))?.slice(7);
        const payload = frame.find(line=>line.startsWith('data: '))?.slice(6);
        if (!payload) continue;
        const data=JSON.parse(payload);
        if (event === 'progress' && typeof data.stage === 'string') onStage(data.stage);
        if (event === 'failure') throw new Error(typeof data.error === 'string' ? data.error : 'The MCP request failed.');
        if (event === 'result') return data as ComponentResult;
      }
    }
    throw new Error('The MCP request finished without a response.');
  } finally { await reader.cancel().catch(()=>undefined); }
}

function paramsFor(intent: IntentResult | { intent: string }) {
  const fields = intent as IntentResult;
  if (intent.intent === 'VIEW_PRODUCT' && fields.productId) return { productId: fields.productId };
  if (fields.orderId) return { orderId: fields.orderId };
  if (fields.months) return { months: fields.months };
  if (fields.query) return { query: fields.query };
  return {};
}

export function SkydiveChat({ enabled }: { enabled: boolean }) {
  const [text, setText] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [components, setComponents] = useState<Descriptor[]>([]);
  const [availability, setAvailability] = useState<string>();
  const [working, setWorking] = useState(false);
  const [modelOn, setModelOn] = useState(false);
  const [progress, setProgress] = useState<IntentProgress>();
  const [stage,setStage] = useState<string>();
  const [render, setRender] = useState<Record<string,number>>({});
  const [selected, setSelected] = useState<string>();
  const context = useRef<IntentContext>(fresh());
  const registry = useRef<Descriptor[]>([]);
  const busy = useRef(false);
  const controller = useRef<AbortController|null>(null);
  const latestList = useRef<string | undefined>(undefined);
  const worker = useRef<ReturnType<typeof createIntentWorker> | null>(null);
  const sequence = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    const data = catalog.parse(await readApi({ signal }));
    registry.current = data.components;
    setComponents(data.components);
    setAvailability(undefined);
    return data.components;
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const effect = new AbortController();
    loadCatalog(effect.signal).catch(error => { if (!effect.signal.aborted) setAvailability(error.message); });
    return () => { effect.abort(); controller.current?.abort(); worker.current?.close(); };
  }, [enabled, loadCatalog]);

  function append(entry: Omit<Entry,'key'>) {
    setEntries(items => [...items.slice(-19), { ...entry, key:crypto.randomUUID() }]);
  }

  const submit = useCallback(async (request: string, chosen?: IntentResult | {intent:string}) => {
    const content = request.trim();
    if (!enabled || busy.current || !content || content.length > 400) return;
    busy.current = true;
    const id = ++sequence.current;
    const abort = new AbortController();
    controller.current = abort;
    setWorking(true);
    setText('');
    setSelected(undefined);
    append({text:content,user:true});
    const start = performance.now();
    try {
      const label = content.toLowerCase().replace(/^(?:show|open) (?:me )?(?:my )?/, '').replace(/[?.!]$/, '');
      const registered = !isBlockedInput(content) && registry.current.find(c =>
        c.dataTool === 'get_orders' && c.name.toLowerCase() === label && c.id !== 'order-list');
      const route = chosen ? { result:chosen, source:'structured', elapsedMs:0 }
        : registered ? {result:{intent:registered.intents[0]},source:'live registry',elapsedMs:0}
          : worker.current ? await worker.current.route(content,context.current)
            : {result:resolveDeterministic(content,context.current),source:'rules',elapsedMs:performance.now()-start};
      if (abort.signal.aborted) return;
      if (route.result.intent === 'CLARIFY') {
        append({text:(route.result as IntentResult).clarification || 'Could you specify a demo order or capability?'});
        return;
      }
      if (route.result.intent === 'DISCOVER') {
        const list = await loadCatalog(abort.signal);
        append({text:'These capabilities were discovered from the Python MCP registry:', componentNames:list.map(c=>c.name)});
        return;
      }
      const body = JSON.stringify({ intent:route.result.intent, args:paramsFor(route.result) });
      setProgress(undefined);
      const result = await streamResult(body,abort.signal,setStage);
      if (abort.signal.aborted) return;
      const props = result.props;
      const usedOrder = (route.result as IntentResult).orderId;
      if (typeof props.orderId === 'string') context.current.activeOrderId = props.orderId;
      else if (usedOrder) context.current.activeOrderId = usedOrder;
      if (typeof props.productId === 'string') context.current.activeProductId = props.productId;
      if (Array.isArray(props.orders)) {
        context.current.visibleOrders = props.orders.map(x => x.orderId);
        context.current.activeOrderId = undefined;
        context.current.activeProductId = undefined;
        latestList.current = result.trace.requestId;
      }
      context.current.lastIntent = route.result.intent;
      append({result, text:`Showing ${result.component.name.toLowerCase()} from the demo services.`,source:route.source,classifyMs:Math.round(route.elapsedMs),inference:'inference' in route ? route.inference : undefined});
      setAvailability(undefined);
    } catch (error) {
      if (!abort.signal.aborted) append({text:error instanceof Error ? error.message : 'The demo request failed.'});
    } finally {
      if (sequence.current === id) {
        setProgress(undefined);
        setStage(undefined);
        busy.current = false;
        controller.current = null;
        setWorking(false);
      }
    }
  }, [enabled, loadCatalog]);

  const act = useCallback((choice: SelectionChoice | { action:'REFRESH_TRACKING'; orderId:string }) => {
    if (!orderId.safeParse(choice.orderId).success) return;
    if (choice.action === 'ASK_AI') { setText(`Tell me about order #${choice.orderId}`); inputRef.current?.focus(); return; }
    const intent = choice.action === 'REFRESH_TRACKING' ? 'TRACK_ORDER' : choice.action;
    const label = intent === 'TRACK_ORDER' ? 'Track shipment for' : intent === 'VIEW_PRODUCT' ? 'View product for' : 'View';
    void submit(`${label} order #${choice.orderId}`,{intent,orderId:choice.orderId});
  }, [submit]);

  useEffect(() => {
    if (!enabled) return;
    function receive(event: Event) { act((event as CustomEvent<SelectionChoice>).detail); }
    window.addEventListener('cogarc:skydive-selection', receive);
    try {
      const pending = sessionStorage.getItem('cogarc.skydive.pending');
      if (pending) {
        sessionStorage.removeItem('cogarc.skydive.pending');
        const choice = JSON.parse(pending) as SelectionChoice;
        if (selectionActions.some(([key]) => key === choice.action)) void Promise.resolve().then(() => act(choice));
      }
    } catch { /* no pending selection */ }
    return () => window.removeEventListener('cogarc:skydive-selection', receive);
  }, [enabled, act]);

  const onEvent = useCallback((event: ComponentEvent, result: ComponentResult) => {
    if (event.type === 'VISIBLE_ORDERS' && latestList.current === result.trace.requestId) context.current.visibleOrders = event.orderIds;
    if (event.type === 'SELECT_ORDER') { setSelected(event.orderId); inputRef.current?.focus(); }
    if (event.type !== 'ACTION') return;
    if (event.orderId) act({action:event.action,orderId:event.orderId});
    else if (event.action === 'VIEW_PRODUCT' && event.productId) void submit(`View product ${event.productId}`,{intent:'VIEW_PRODUCT',productId:event.productId});
  }, [act, submit]);
  const onRender = useCallback((requestId: string, elapsed: number) => setRender(items => ({...items,[requestId]:elapsed})), []);

  function toggle() {
    if (modelOn) { worker.current?.close(); worker.current = null; setProgress(undefined); }
    else worker.current = createIntentWorker(setProgress);
    setModelOn(!modelOn);
  }
  function reset() {
    controller.current?.abort();
    sequence.current++;
    busy.current = false;
    if (worker.current) { worker.current.close(); worker.current = createIntentWorker(setProgress); }
    context.current = fresh();
    latestList.current = undefined;
    setWorking(false); setEntries([]); setRender({}); setProgress(undefined); setStage(undefined); setSelected(undefined); setText('');
  }
  function onSubmit(event: FormEvent) { event.preventDefault(); void submit(text); }

  return <Stack spacing={2.5} sx={{ maxWidth:1000,mx:'auto', minWidth:0 }}>
    <Box>
      <Chip label="Conversational UI capability" color="primary" variant="outlined" size="small" />
      <Typography variant="h4" component="h1" sx={{mt:1}}>Skydive MCP</Typography>
      <Typography color="text.secondary" sx={{mt:0.75}}>Ask a retail question and get an interactive view inside the conversation. Python MCP discovers the component, Spring Boot MCP supplies mock data, and a separate Next.js service renders it.</Typography>
    </Box>
    {!enabled ? <>
      <Alert severity="info">This page introduces the capability. The interactive demo needs its two MCP servers and component service; they aren’t enabled for this deployment.</Alert>
      <Paper variant="outlined" sx={{p:2.5}}>
        <Typography variant="h6" component="h2">Try the full local demo</Typography>
        <Typography sx={{my:1}}>From a checkout containing Skydive, run this command and open <Link href="http://localhost:3000/skydive" prefetch={false}>localhost:3000/skydive</Link>.</Typography>
        <Box component="pre" sx={{p:1.5,overflowX:'auto',bgcolor:'action.hover'}}>docker compose -f compose.skydive.yml up --build</Box>
        <Typography color="text.secondary">Try an order lookup, track the second result, or select #10002 and choose Track shipment. No real customer data or paid model API is used.</Typography>
      </Paper>
    </> : <>
      {availability && <Alert severity="warning" action={<Button color="inherit" size="small" onClick={() => {void loadCatalog().catch(e=>setAvailability(e.message));}}>Retry</Button>}>{availability}</Alert>}
      <Stack direction={{xs:'column',sm:'row'}} spacing={1} justifyContent="space-between" alignItems={{sm:'center'}}>
        <FormControlLabel control={<Switch checked={modelOn} onChange={toggle} disabled={working} />} label="Use the local AI model" />
        <Button onClick={reset}>Reset chat</Button>
      </Stack>
      <Typography variant="body2" color="text.secondary">Rules mode needs no model download. Opt in to use SmolLM2 360M in this browser (WebGPU, then WASM); the first request downloads about 388 MB of model weights from Hugging Face. Rules mode is the faster choice on a phone. Use demo inputs only.</Typography>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        {suggestions.map(s => <Chip key={s} label={s} onClick={() => void submit(s)} disabled={working} variant="outlined" sx={{maxWidth:'100%',height:'auto',py:0.5,'& .MuiChip-label':{whiteSpace:'normal'}}} />)}
      </Stack>
      <Typography variant="body2">Selection example: highlight <Box component="span" sx={{fontWeight:800,color:'primary.main'}}>#10002</Box> or <Button size="small" onClick={()=>setSelected('10002')}>Open its actions</Button>.</Typography>
      {selected && <Paper variant="outlined" sx={{p:1.5}} role="region" aria-label="Order actions">
        <Typography fontWeight={700}>Order #{selected}</Typography>
        {selectionActions.map(([key,label]) => <Button key={key} disabled={working} onClick={() => act({action:key,orderId:selected})}>{label}</Button>)}
        <Button onClick={()=>setSelected(undefined)}>Close</Button>
      </Paper>}
      <Paper variant="outlined" sx={{ p:{xs:1.5,sm:2.5} }}>
        <Typography variant="h6" component="h2">Conversation</Typography>
        <Stack spacing={2} role="log" aria-label="Chat messages" data-skydive-private>
          {!entries.length && <Typography color="text.secondary">Start with a suggestion above or type your own question.</Typography>}
          {entries.map(entry => <Box key={entry.key} sx={{overflowWrap:'anywhere',minWidth:0}}>
            <Typography variant="caption" color="text.secondary">{entry.user ? 'You' : 'Skydive'}</Typography>
            <Typography>{entry.text}</Typography>
            {entry.componentNames && <Box component="ul" sx={{mt:0.5}}>{entry.componentNames.map(n=><li key={n}>{n}</li>)}</Box>}
            {entry.result && <ResultView result={entry.result} onEvent={onEvent} onRender={onRender} renderMs={render[entry.result.trace.requestId]} source={entry.source} classifyMs={entry.classifyMs} inference={entry.inference}/>}
          </Box>)}
        </Stack>
        {working && <Box sx={{my:1.5}} role="status">
          <Typography variant="body2">{progress?.type === 'generating' ? `Running local model on ${progress.device ?? 'this device'}…` : progress ? `Loading local model${progress.percent === undefined ? '' : ` (${Math.round(progress.percent)}% of current file)`}…` : stage ?? 'Processing the request…'}</Typography>
          <LinearProgress />
        </Box>}
        <Stack component="form" onSubmit={onSubmit} direction={{xs:'column',sm:'row'}} spacing={1} sx={{mt:2}}>
          <TextField inputRef={inputRef} label="Ask about demo orders" value={text} onChange={e=>setText(e.target.value)} fullWidth slotProps={{htmlInput:{maxLength:400}}}/>
          <Button type="submit" disabled={working || !text.trim()} variant="contained">Send</Button>
        </Stack>
      </Paper>
      {components.length > 0 && <Box component="details">
        <Box component="summary" sx={{cursor:'pointer'}}>Live registry · {components.length} components</Box>
        <Box component="ul">
          {components.map(c => <li key={c.id}><strong>{c.name}</strong> — {c.description}
            {c.dataTool === 'get_orders' && <Button disabled={working} size="small" onClick={()=>void submit(`Show ${c.name.toLowerCase()}`,{intent:c.intents[0]})}>Open view</Button>}
          </li>)}
        </Box>
      </Box>}
    </>}
  </Stack>;
}

function ResultView({result, onEvent, onRender, renderMs,source,classifyMs,inference}: {
  result:ComponentResult; onEvent:(event:ComponentEvent,result:ComponentResult)=>void; onRender:(id:string,ms:number)=>void;
  renderMs?:number; source?:string; classifyMs?:number; inference?:Inference;
}) {
  const id = result.trace.requestId;
  const report = useCallback((ms:number)=>onRender(id,ms),[id,onRender]);
  return <>
    <ComponentCard result={result} onEvent={onEvent} onRender={report}/>
    <Box component="details" sx={{mt:1}}>
      <Box component="summary" sx={{cursor:'pointer'}}>Execution inspector</Box>
      <Typography component="div" variant="body2" sx={{px:1.5,py:0.5,whiteSpace:'pre-line'}}>
        {`Routing: ${source} · ${classifyMs} ms\n${inference ? `Model generated on ${inference.device} · ${inference.generationMs} ms · ${inference.accepted ? 'accepted' : 'rules fallback'}\n` : ''}Discover UI: ${result.trace.discoveryMs} ms\nPython MCP: ${result.trace.uiTool} · ${result.trace.uiMs} ms\nSpring Boot MCP: ${result.trace.dataTool} · ${result.trace.dataMs} ms\nComponent: ${result.component.id} v${result.component.version}\nRead-only mock scope: validated\nRender: ${renderMs === undefined ? 'waiting' : `${renderMs} ms`}\nRequest: ${id}`}
      </Typography>
    </Box>
  </>;
}
