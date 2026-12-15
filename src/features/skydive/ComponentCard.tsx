'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { componentEvent, orderId as orderIdSchema, type ComponentEvent, type ComponentResult } from './contracts';

const protocol = '2026-01-26';
type BridgeMessage = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: { protocolVersion?: unknown } };
const resourceTitle = 'MCP Apps resource';
const resourceCsp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">';

export function ComponentCard({ result, onEvent, onRender }: {
  result: ComponentResult; onEvent: (event: ComponentEvent, result: ComponentResult) => void; onRender: (elapsedMs: number) => void;
}) {
  const base = useRef<HTMLIFrameElement>(null);
  const app = useRef<HTMLIFrameElement>(null);
  const id = result.trace.requestId;
  const delivered = useRef(false);
  const started = useRef(0);
  const initialized = useRef(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showApp, setShowApp] = useState(false);
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    started.current = performance.now();
    const timer = setTimeout(() => setFailed(true), 9000);
    function receive(e: MessageEvent) {
      const child = base.current?.contentWindow;
      if (!child || e.source !== child || e.origin !== 'null' || e.data?.channel !== 'cogarc-skydive' || e.data.instanceId !== id) return;
      const event = componentEvent.safeParse(e.data);
      if (!event.success) return;
      const value = event.data;
      if (value.type === 'READY') {
        delivered.current = true;
        child.postMessage({ channel:'cogarc-skydive', type:'DATA', instanceId:id, props:result.props }, '*');
      } else if (delivered.current && value.type === 'RENDERED') {
        clearTimeout(timer);
        setReady(true);
        setFailed(false);
        onRender(Math.round(performance.now() - started.current));
      } else if (delivered.current) {
        if (value.type === 'ACTION' && !result.component.actions.includes(value.action)) return;
        // Cross-frame messages may refer only to records actually present in this card.
        const props = result.props;
        const rows = Array.isArray(props.orders) ? props.orders : [];
        const visible = [props.orderId, ...rows.map(row => row.orderId)].filter(x => orderIdSchema.safeParse(x).success);
        const products = [props.productId, ...rows.map(row => row.productId),
          ...(Array.isArray(props.products) ? props.products.map(row => row.productId) : [])];
        if ('orderId' in value && value.orderId && !visible.includes(value.orderId)) return;
        if ('productId' in value && value.productId && !products.includes(value.productId)) return;
        if (value.type === 'VISIBLE_ORDERS' && (new Set(value.orderIds).size !== value.orderIds.length || !value.orderIds.every(key => visible.includes(key)))) return;
        onEvent(value, result);
      }
    }
    window.addEventListener('message', receive);
    return () => { clearTimeout(timer); window.removeEventListener('message', receive); };
  }, [id, onEvent, onRender, result]);

  useEffect(() => {
    if (!showApp) return;
    const appWindow = app.current?.contentWindow;
    function receive(event: MessageEvent<BridgeMessage>) {
      const child = app.current?.contentWindow;
      if (!child || event.source !== child || event.origin !== 'null' || event.data?.jsonrpc !== '2.0') return;
      const message = event.data;
      if (message.method === 'ui/initialize' && message.params?.protocolVersion === protocol && typeof message.id === 'number') {
        initialized.current = true;
        child.postMessage({ jsonrpc:'2.0', id:message.id, result: {
          protocolVersion: protocol, hostInfo:{ name:'CogArc Skydive', version:'1.0.0' },
          hostCapabilities:{}, hostContext:{ theme: window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' },
        } }, '*');
      } else if (initialized.current && message.method === 'ui/notifications/initialized') {
        child.postMessage({ jsonrpc:'2.0', method:'ui/notifications/tool-result', params: { content:[{type:'text',text:JSON.stringify(result.props)}], structuredContent:result.props } }, '*');
        setAppReady(true);
      } else if (typeof message.id === 'number' && typeof message.method === 'string') {
        child.postMessage({jsonrpc:'2.0',id:message.id,error:{code:-32601,message:'Method not supported by the read-only demo host'}}, '*');
      }
    }
    window.addEventListener('message', receive);
    return () => {
      initialized.current = false;
      appWindow?.postMessage({jsonrpc:'2.0', id:2, method:'ui/resource-teardown',params:{}}, '*');
      window.removeEventListener('message', receive);
    };
  }, [showApp, result.props]);

  const scoped = new URL(result.displayUrl);
  scoped.searchParams.set('instanceId', id);

  return <Paper variant="outlined" sx={{ mt: 1.5, overflow: 'hidden' }}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{px:1.5,py:0.75,flexWrap:'wrap'}}>
      <Typography fontWeight={700}>{result.component.name}</Typography>
      {result.resourceHtml && <Button size="small" aria-expanded={showApp} onClick={() => {setAppReady(false);setShowApp(!showApp);}}> {showApp ? 'Hide' : 'Inspect'} {resourceTitle}</Button>}
    </Stack>
    {!ready && !failed && <Typography sx={{px:1.5}} role="status">Loading the independent UI component…</Typography>}
    {failed && !ready && <Alert severity="warning">The UI component service did not respond. Check port 3001 or open the MCP Apps resource below.</Alert>}
    <Box component="iframe" ref={base} title={result.component.name} src={scoped.toString()} sandbox="allow-scripts"
      referrerPolicy="no-referrer" sx={{width:'100%',height: result.component.id.includes('orders') || result.component.id.includes('list') ? 380 : 335,border:0,display:'block',bgcolor:'#f8fafc'}} />
    {showApp && result.resourceHtml && <Box sx={{px:1.5,pb:1}}>
      <Typography color="text.secondary" role="status">{appReady ? 'MCP Apps handshake completed. This resource cannot call tools.' : 'Waiting for the MCP Apps handshake…'}</Typography>
      <Box component="iframe" ref={app} title={resourceTitle} srcDoc={resourceCsp + result.resourceHtml} sandbox="allow-scripts" referrerPolicy="no-referrer"
        sx={{width:'100%',height:245,border:0,display:'block',bgcolor:'#f8fafc'}} />
    </Box>}
  </Paper>;
}
