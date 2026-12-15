import 'server-only';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { catalog, descriptor, orderId, tools, type ComponentResult } from './contracts';

export class DemoError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

function configuredUrl(value: string | undefined, type: 'mcp' | 'embed') {
  if (!value) throw new DemoError(503, 'Start the demo services and configure their endpoints.');
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]', 'ui-mcp-python', 'data-mcp-spring'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local)) ||
      url.username || url.password || url.search || url.hash || url.pathname !== (type === 'mcp' ? '/mcp' : '/')) {
    throw new DemoError(503, 'The demo service configuration is invalid.');
  }
  return url;
}
export function settings() {
  if (process.env.SKYDIVE_ENABLE_MCP !== '1') throw new DemoError(503, 'The full demo runs with the local MCP services. See the run guide.');
  return {
    python: configuredUrl(process.env.SKYDIVE_UI_MCP_URL, 'mcp'),
    java: configuredUrl(process.env.SKYDIVE_DATA_MCP_URL, 'mcp'),
    embed: configuredUrl(process.env.SKYDIVE_COMPONENT_ORIGIN, 'embed'),
  };
}

const timeout = { timeout: 5000 } as const;
type Peer = { client: Client; wire: StreamableHTTPClientTransport };
async function withPeer<T>(url: URL, send: (client: Client) => Promise<T>, requestId: string = crypto.randomUUID()): Promise<T> {
  const traceId = requestId.replaceAll('-', '');
  const spanId = crypto.randomUUID().replaceAll('-', '').slice(0,16);
  const peer: Peer = {
    client: new Client({ name: 'cogarc-skydive', version: '1.0.0' }),
    wire: new StreamableHTTPClientTransport(url, {
      requestInit: { redirect: 'error', headers: { traceparent: `00-${traceId}-${spanId}-01` } },
    }),
  };
  try {
    await peer.client.connect(peer.wire, timeout);
    return await send(peer.client);
  } finally {
    if (peer.wire.sessionId) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([peer.wire.terminateSession().catch(() => undefined), new Promise<void>(resolve => { timer = setTimeout(resolve, 200); })]);
      } finally { clearTimeout(timer); }
    }
    await peer.client.close().catch(() => undefined);
  }
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args }, undefined, timeout);
  if (result.isError) throw new DemoError(422, 'No demo record matched that request, or the service rejected its arguments.');
  if (result.structuredContent) return result.structuredContent;
  const block = 'content' in result && Array.isArray(result.content) ? result.content.find(item => item.type === 'text') : undefined;
  if (!block || typeof block.text !== 'string' || block.text.length > 100_000) throw new DemoError(502, 'An MCP service returned an invalid result.');
  try { return JSON.parse(block.text) as unknown; }
  catch { throw new DemoError(502, 'An MCP service returned an unreadable result.'); }
}

async function timed<T>(fn: () => Promise<T>) {
  const start = performance.now();
  const value = await fn();
  return { value, ms: Math.round(performance.now() - start) };
}
export async function discover(requestId: string) {
  const { python } = settings();
  return withPeer(python, async client => catalog.parse(await call(client, 'list_components', {})), requestId);
}
export async function renderIntent(intent: string, args: Record<string, unknown>, requestId: string): Promise<ComponentResult> {
  const { python, java, embed } = settings();
  return withPeer(python, async ui => {
    const discovery = await timed(async () => catalog.parse(await call(ui, 'list_components', {})));
    const item = discovery.value.components.find(value => value.intents.includes(intent));
    if (!item) throw new DemoError(400, 'That capability is not registered. Ask what the demo can do.');
    const spec = tools[item.dataTool];
    const orderToProduct = item.dataTool === 'get_product' && intent === 'VIEW_PRODUCT' && Object.keys(args).length === 1
      ? orderId.safeParse(args.orderId) : undefined;
    const valid = spec.args.safeParse(args);
    if (!valid.success && !orderToProduct?.success) throw new DemoError(400, 'That request needs different or more specific details.');
    // Discovery selects among known read-only contracts. Browser inputs cannot supply tools or service URLs.
    const advertised = await ui.listTools(undefined, timeout);
    const selectedTool = advertised.tools.find(tool => tool.name === item.uiTool);
    if (!selectedTool || (selectedTool._meta?.ui as { resourceUri?: string } | undefined)?.resourceUri !== item.resourceUri)
      throw new DemoError(502, 'The registered component tool or resource does not match its manifest.');
    const [presentation, business] = await Promise.all([
      timed(async () => {
        const manifest = descriptor.parse(await call(ui, item.uiTool, {}));
        if (manifest.id !== item.id || manifest.version !== item.version || manifest.dataTool !== item.dataTool || manifest.resourceUri !== item.resourceUri || manifest.embedPath !== item.embedPath)
          throw new DemoError(502, 'The component changed during discovery. Please retry.');
        const resource = await ui.readResource({ uri: item.resourceUri }, timeout);
        const html = resource.contents.find(x => x.uri === item.resourceUri && x.mimeType === 'text/html;profile=mcp-app' && 'text' in x);
        if (!html || !('text' in html) || typeof html.text !== 'string' || html.text.length > 32_768)
          throw new DemoError(502, 'The component resource is missing or invalid.');
        return html.text;
      }),
      timed(() => withPeer(java, async data => {
        const parameters = orderToProduct?.success
          ? { productId: tools.get_order.output.parse(await call(data, 'get_order', { orderId: orderToProduct.data })).productId }
          : valid.data!;
        return spec.output.parse(await call(data, item.dataTool, parameters));
      }, requestId)),
    ]);
    return {
      component: item, props: business.value, displayUrl: new URL(item.embedPath, embed).toString(),
      resourceHtml: presentation.value,
      trace: { discoveryMs: discovery.ms, uiMs: presentation.ms, dataMs: business.ms, uiTool: item.uiTool, dataTool: orderToProduct?.success ? 'get_order → get_product' : item.dataTool, requestId },
    };
  }, requestId);
}
