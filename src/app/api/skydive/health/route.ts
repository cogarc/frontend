export function GET() {
  return Response.json({ service: 'cogarc-skydive-host', status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
}
