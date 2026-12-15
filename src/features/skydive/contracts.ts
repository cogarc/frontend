import { z } from 'zod';

export const entityId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/);
export const orderId = z.string().regex(/^[0-9]{5,10}$/);
export const actions = z.enum(['VIEW_ORDER', 'TRACK_ORDER', 'VIEW_PRODUCT', 'ASK_AI', 'REFRESH_TRACKING']);
const name = z.string().min(1).max(100);
const money = z.number().finite().nonnegative().max(10000000);
const bare = z.object({}).strict();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const order = z.object({ orderId, productId: entityId, productName: name, amount: money, status: name, orderedOn: date });
const product = z.object({ productId: entityId, name, price: money, description: z.string().max(1500) });

export const tools = {
  get_orders: { args: z.object({ status: name.optional() }).strict(), output: z.object({ orders: z.array(order).max(50) }) },
  get_order: { args: z.object({ orderId }).strict(), output: order },
  get_shipment: { args: z.object({ orderId }).strict(), output: z.object({
    orderId, status: name, carrier: name.nullish(), estimatedDelivery: date.nullish(),
    steps: z.array(z.object({ label: name, complete: z.boolean() })).max(12).optional(),
  }) },
  get_product: { args: z.object({ productId: entityId }).strict(), output: product },
  get_spending_summary: { args: z.object({ months: z.number().int().min(1).max(12).optional() }).strict(), output: z.object({
    months: z.array(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), total: money })).max(12), total: money, currency: z.literal('USD'),
  }) },
  get_customer_profile: { args: bare, output: z.object({ customerId: entityId, name, email: z.string().max(100).email() }) },
  search_products: { args: z.object({ query: z.string().trim().min(1).max(120) }).strict(), output: z.object({ products: z.array(product).max(20) }) },
};
const dataTool = z.enum(['get_orders','get_order','get_shipment','get_product','get_spending_summary','get_customer_profile','search_products']);
const componentId = z.string().regex(/^[a-z][a-z0-9-]{1,63}$/);
const intent = z.string().regex(/^[A-Z][A-Z0-9_]{1,51}$/);
export const descriptor = z.object({
  id: componentId, name, description: z.string().max(500), version: z.string().regex(/^1\.\d+\.\d+$/),
  resourceUri: z.string().regex(/^ui:\/\/[a-z0-9-]+\/[a-z0-9-]+$/), embedPath: z.string().max(80),
  intents: z.array(intent).min(1).max(6), dataTool, uiTool: z.string().regex(/^show_[a-z0-9_]{1,60}$/),
  actions: z.array(actions).max(10), inputSchema: z.record(z.string(), z.unknown()),
}).refine(item => item.embedPath === '/embed/' + item.id);
export type Descriptor = z.infer<typeof descriptor>;
export const catalog = z.object({ components: z.array(descriptor).max(24) }).superRefine(({components}, ctx) => {
  const unique = new Set<string>();
  for (const item of components) for (const id of [item.id, ...item.intents]) {
    if (unique.has(id)) ctx.addIssue({ code: 'custom', message: 'Duplicate UI registration' });
    unique.add(id);
  }
});
export const requestSchema = z.object({ intent, args: z.record(z.string(), z.unknown()).default({}) }).strict();
export const selectionId = (s: string) => /^#(\d{5,10})$/.exec(s.trim())?.[1];

export const componentEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('READY') }),
  z.object({ type: z.literal('RENDERED') }),
  z.object({ type: z.literal('ACTION'), action: actions, orderId: orderId.optional(), productId: entityId.optional() }),
  z.object({ type: z.literal('VISIBLE_ORDERS'), orderIds: z.array(orderId).max(50) }),
  z.object({ type: z.literal('SELECT_ORDER'), orderId }),
]);
export type ComponentEvent = z.infer<typeof componentEvent>;
export type ComponentResult = { component: Descriptor; props: Record<string, unknown>; displayUrl: string;
  resourceHtml?: string; trace: { discoveryMs: number; uiMs: number; dataMs: number; uiTool: string; dataTool: string; requestId: string }; };
