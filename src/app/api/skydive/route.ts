import { NextResponse } from 'next/server';
import { requestSchema } from '@/features/skydive/contracts';
import { DemoError, discover, renderIntent } from '@/features/skydive/mcp-host';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

function problem(error: unknown, requestId: string) {
  if (error instanceof DemoError) return reply({ error: error.message, requestId }, error.status);
  // Never return upstream addresses, exceptions, arguments, or personal data.
  console.warn('skydive_mcp_failure', { requestId, type: error instanceof Error ? error.name : 'Unknown' });
  return reply({ error: 'A demo service is unavailable or returned unexpected data. Check the local services and retry.', requestId }, 502);
}

export async function GET() {
  const requestId = crypto.randomUUID();
  try { return reply(await discover(requestId)); }
  catch (error) { return problem(error, requestId); }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const origin = request.headers.get('origin');
  const allowedOrigin = process.env.SKYDIVE_HOST_ORIGIN || 'http://localhost:3000';
  if ((origin && origin !== allowedOrigin) || request.headers.get('sec-fetch-site') === 'cross-site')
    return reply({ error: 'This request must come from the demo page.', requestId }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || ''))
    return reply({ error: 'Expected JSON.', requestId }, 415);
  try {
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: 'Expected a request body.', requestId }, 400);
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 4096) {
        await reader.cancel();
        return reply({ error: 'The request is too large.', requestId }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    let raw: unknown;
    try { raw = JSON.parse(body); } catch { return reply({ error: 'Invalid JSON.', requestId }, 400); }
    const parsed = requestSchema.safeParse(raw);
    if (!parsed.success) return reply({ error: 'Invalid request.', requestId }, 400);
    const run = async () => {
      const result = await renderIntent(parsed.data.intent, parsed.data.args, requestId);
      console.info('skydive_mcp_complete', result.trace);
      return result;
    };
    if (!request.headers.get('accept')?.includes('text/event-stream')) return reply(await run());
    const encoder = new TextEncoder();
    let cancelled = false;
    return new Response(new ReadableStream({
      async start(controller) {
        const send = (event: string, data: unknown) => {
          if (!cancelled) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        send('progress', { requestId, stage:'Resolving the component and its data…' });
        try { send('result', await run()); }
        catch (error) { send('failure', await problem(error, requestId).json()); }
        finally { if (!cancelled) controller.close(); }
      },
      cancel() { cancelled = true; },
    }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' } });
  } catch (error) { return problem(error, requestId); }
}
