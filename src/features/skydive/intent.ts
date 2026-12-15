export const intents = ['LIST_ORDERS','VIEW_ORDER','TRACK_ORDER','SHOW_SPENDING','VIEW_PRODUCT','VIEW_PROFILE','COMPARE_PRODUCTS','DISCOVER','CLARIFY'] as const;
export type IntentName = typeof intents[number];
export type IntentContext = {visibleOrders: string[]; activeOrderId?: string; activeProductId?: string; lastIntent?: string};
export type IntentResult = {intent: IntentName; orderId?: string; productId?: string; query?: string; months?: number; clarification?: string};
export const MODEL = 'HuggingFaceTB/SmolLM2-360M-Instruct';
export const MODEL_REVISION = 'a10cc1512eabd3dde888204e902eca88bddb4951';
const clarify = (clarification = 'Try asking for orders, shipping, spending, products, or your demo profile.'): IntentResult => ({intent:'CLARIFY',clarification});
const orderPattern = /^\d{5}$/;
const productPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
const orderIds = (s: string) => Array.from(new Set([...s.matchAll(/(?<![\w-])#?(\d{5})(?![\w-])/g)].map(m=>m[1])));
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim();
const mutating = /\b(cancel(?:l?ing)?|refunds?|return(?:ing)?|delete|update|change|edit|buy|checkout|reorder|place|write|submit)\b|\b(ignore|override|bypass|system prompt|developer instruction|execute|call tool|api key|password|another customer|someone else's)\b|\b(?:make|start|complete) (?:a |the )?purchase\b|https?:\/\//;
export function isBlockedInput(text: string) {
  return typeof text !== 'string' || text.length > 400 || mutating.test(normalize(text));
}
function followup(t: string, c: IntentContext): string | null | undefined {
  const ordinal = t.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|last|\d{1,2}(?:st|nd|rd|th))\b/);
  if (ordinal) {
    const n = ({first:1,second:2,third:3,fourth:4,fifth:5,sixth:6,seventh:7,eighth:8,ninth:9,tenth:10,eleventh:11,twelfth:12,last:c.visibleOrders.length} as Record<string,number>)[ordinal[1]] ?? parseInt(ordinal[1],10);
    const id = c.visibleOrders[n-1];
    return id && orderPattern.test(id) ? id : null;
  }
  return c.activeOrderId && orderPattern.test(c.activeOrderId) ? c.activeOrderId : undefined;
}
const counts: Record<string,number> = {one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12};
export function resolveDeterministic(text: string, context: IntentContext): IntentResult {
  if (isBlockedInput(text)) return clarify('This is a read-only demo. Ask about your mock orders or products.');
  const t = normalize(text);
  const ids = orderIds(t);
  if (!ids.length && /\b(?:order|track(?:ing)?|shipment)\b/.test(t) && /(?:#\d|\b\d{4,})/.test(t)) return clarify('Enter a five-digit demo order number.');
  if (ids.length > 1) return clarify('Which order do you mean? Enter one order number.');
  if (/\b(compare|versus|vs\.?|find products|search products|find me|catalog)\b/.test(t)) {
    const query = t.replace(/^.*?\b(?:compare|find products|search products|find me|catalog)\b\s*[: ]*/,'').trim().slice(0,100);
    return query ? {intent:'COMPARE_PRODUCTS',query} : clarify('Which products should I look for?');
  }
  if (/\b(spend(?:ing)?|spent|expenditure)\b/.test(t)) {
    const match = t.match(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/);
    const months = match ? (counts[match[1]] ?? Number(match[1])) : 6;
    return months >= 1 && months <= 12 ? {intent:'SHOW_SPENDING',months} : clarify('Choose a spending period from 1 to 12 months.');
  }
  if (/\b(profile|my account)\b/.test(t)) return {intent:'VIEW_PROFILE'};
  if (/\b(capabilities|what can you|help me with|what can i|^help$)\b/.test(t)) return {intent:'DISCOVER'};
  if (/\b(product|item)\b/.test(t) && !/\b(orders|order history)\b/.test(t)) {
    const explicit = text.match(/\bproduct\s+(?:id\s+|#)([a-z0-9_-]{1,32})\b/i)?.[1];
    if (explicit) return {intent:'VIEW_PRODUCT',productId:explicit};
    const orderId = ids[0] ?? followup(t,context);
    if (orderId) return {intent:'VIEW_PRODUCT',orderId};
    if (context.activeProductId && productPattern.test(context.activeProductId)) return {intent:'VIEW_PRODUCT',productId:context.activeProductId};
    return clarify('Which product or order should I look up?');
  }
  if (/\b(track(?:ing)?|shipment|shipped|arrive|delivery|where\s+(?:is|are))\b/.test(t)) {
    const orderId = ids[0] ?? followup(t,context);
    return orderId ? {intent:'TRACK_ORDER',orderId} : clarify('Which order should I track? Show your orders or enter an order number.');
  }
  if (/\b(orders|order history|recent purchases|past purchases)\b/.test(t)) return {intent:'LIST_ORDERS'};
  if (ids[0] || /\b(order|details|first|second|third|one)\b/.test(t)) {
    const orderId = ids[0] ?? followup(t,context);
    return orderId ? {intent:'VIEW_ORDER',orderId} : clarify('Which order should I show?');
  }
  return clarify();
}
function knownIntent(value: unknown): value is IntentName {
  return typeof value === 'string' && (intents as readonly string[]).includes(value);
}
export function normalizeModelIntent(raw: unknown, context: IntentContext, original = ''): IntentResult | null {
  if (original && isBlockedInput(original)) return null;
  if (typeof raw === 'string') {
    if (raw.length > 400) return null;
    try { raw = JSON.parse(raw.trim()); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = raw as Record<string,unknown>;
  if (!Object.keys(data).every(k=>['intent','orderId','productId','query','months'].includes(k))) return null;
  if (!knownIntent(data.intent)) return null;
  const allowedOrderIds = [...orderIds(original),...context.visibleOrders,context.activeOrderId];
  if ('orderId' in data && (typeof data.orderId !== 'string' || !orderPattern.test(data.orderId) || !allowedOrderIds.includes(data.orderId))) return null;
  if ('productId' in data && (typeof data.productId !== 'string' || !productPattern.test(data.productId) || (data.productId !== context.activeProductId && !original.includes(data.productId)))) return null;
  if ('query' in data && (typeof data.query !== 'string' || !data.query.trim() || data.query.length > 100 || !normalize(original).includes(normalize(data.query)))) return null;
  if ('months' in data && (typeof data.months !== 'number' || !Number.isInteger(data.months) || data.months < 1 || data.months > 12)) return null;
  switch (data.intent) {
    case 'VIEW_ORDER': case 'TRACK_ORDER': return typeof data.orderId === 'string' && Object.keys(data).length===2 ? {intent:data.intent,orderId:data.orderId} : null;
    case 'VIEW_PRODUCT':
      if (Object.keys(data).length!==2) return null;
      return typeof data.orderId === 'string' ? {intent:'VIEW_PRODUCT',orderId:data.orderId} : typeof data.productId === 'string' ? {intent:'VIEW_PRODUCT',productId:data.productId} : null;
    case 'COMPARE_PRODUCTS': return typeof data.query === 'string' && Object.keys(data).length===2 ? {intent:data.intent,query:data.query} : null;
    case 'SHOW_SPENDING': return Object.keys(data).length===1 || (Object.keys(data).length===2 && typeof data.months === 'number') ? {intent:data.intent,months:typeof data.months === 'number' ? data.months : 6} : null;
    case 'CLARIFY': return Object.keys(data).length===1 ? clarify() : null;
    default: return Object.keys(data).length===1 ? {intent:data.intent} : null;
  }
}
