# CogArc UI component service

Run `npm ci && npm run dev` from this directory. The standalone production build uses `npm run build && npm start`. Visit `http://127.0.0.1:3001/health` for readiness. No model, customer database, or cloud account is required here. Component data are supplied by the trusted chat host, not read from URL parameters.

Set `SKYDIVE_HOST_ORIGIN` to the chat application's origin exactly, with no trailing slash (default `http://localhost:3000`). The embed endpoint is `/embed/<component-id>?instanceId=<random-token>`. It is intended for a script-enabled sandboxed iframe without same-origin privileges. The child verifies the configured parent origin, source window, bridge channel and instance ID before accepting data. The host must check source window, instance ID, action schema and policy before handling an event. A valid iframe message does not authorize a data call by itself.

This service offers recent orders (normal and compact), order details, shipment tracking, monthly spending, a product card, product comparisons and a customer profile. The recent-orders component sends the visible ID order when it sorts rows. Selecting a visible order number inside an embed sends only the matched public mock order ID to the host. All actions are read-only. `npm test` checks origin and token validation.
