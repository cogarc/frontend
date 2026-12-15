import { expect, test, type Page } from '@playwright/test';
async function open(page:Page) {
  await page.goto('/skydive',{waitUntil:'domcontentloaded'});
  const decline = page.getByRole('button',{name:'Decline'});
  if (await decline.isVisible()) await decline.click();
  await expect(page.getByRole('heading',{name:'Skydive MCP'})).toBeVisible();
}
async function say(page:Page,line:string) {
  await page.getByRole('textbox',{name:'Ask about demo orders'}).fill(line);
  await page.getByRole('button',{name:'Send',exact:true}).click();
}
test('real MCP servers, sortable real components, context, selection, charts and app resource', async ({page}) => {
  await open(page);
  await expect(page.getByRole('navigation').getByText('Skydive MCP',{exact:true}).filter({visible:true})).toBeVisible();
  await say(page,'Show me my recent orders');
  const orders = page.frameLocator('iframe[title="Order List"]');
  await expect(orders.getByText('AirPods Pro',{exact:true})).toBeVisible();
  await say(page,'Where is my second order?');
  const tracker = page.frameLocator('iframe[title="Shipment Tracker"]');
  await expect(tracker.getByText(/10002/).first()).toBeVisible();
  await expect(tracker.getByText(/UPS/)).toBeVisible();
  await page.getByRole('button',{name:'Inspect MCP Apps resource'}).last().click();
  await expect(page.getByText('MCP Apps handshake completed.',{exact:false})).toBeVisible();
  await expect(page.frameLocator('iframe[title="MCP Apps resource"]').getByText(/10002/)).toBeVisible();
  await orders.getByLabel('Sort orders').selectOption('cheapest');
  const actualSecond = (await orders.getByRole('row').nth(2).getByRole('cell').first().innerText()).match(/\d{5}/)?.[0];
  expect(actualSecond).toBeTruthy();
  await say(page,'Show me the second order');
  await expect(page.frameLocator('iframe[title="Order Details"]').last().getByText(actualSecond!, {exact:false}).first()).toBeVisible();
  await say(page,'How much did I spend in the last six months?');
  const spending = page.frameLocator('iframe[title="Spending Chart"]');
  await expect(spending.getByText(/total/i).first()).toBeVisible();
  await page.getByRole('button',{name:'Open its actions'}).click();
  await page.getByRole('region',{name:'Order actions'}).getByRole('button',{name:'View product'}).click();
  await expect(page.frameLocator('iframe[title="Product Card"]').getByText('AirPods Pro',{exact:true})).toBeVisible();
  await orders.getByRole('cell',{name:'#10002',exact:true}).evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  });
  await page.getByRole('region',{name:'Order actions',exact:true}).getByRole('button',{name:'View order',exact:true}).click();
  await expect(page.frameLocator('iframe[title="Order Details"]').last().getByText(/Order #10002/)).toBeVisible();
  await say(page,'What can you help me with?');
  await expect(page.getByRole('log').getByText('Compact Orders',{exact:true})).toBeVisible();
  await say(page,'Show compact orders');
  await expect(page.frameLocator('iframe[title="Compact Orders"]').getByText('AirPods Pro',{exact:true})).toBeVisible();
});
test('unknown capability and customer override are rejected without tool execution', async ({request}) => {
  const missing = await request.post('/api/skydive',{data:{intent:'CANCEL_ORDER',args:{orderId:'10002'}}});
  expect(missing.status()).toBe(400);
  const bad = await request.post('/api/skydive',{data:{intent:'LIST_ORDERS',args:{customerId:'C002'}}});
  expect(bad.status()).toBe(400);
  const foreign = await request.post('/api/skydive',{headers:{Origin:'https://unrelated.invalid'},data:{intent:'LIST_ORDERS',args:{}}});
  expect(foreign.status()).toBe(403);
});
