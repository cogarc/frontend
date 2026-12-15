# Retail Data MCP

A loopback-only, read-only Spring Boot service for Skydive’s synthetic retail demo. Java 21, Maven 3.9+, Spring AI Streamable HTTP. No model key, real retail account, or database.

```sh
mvn verify
mvn spring-boot:run
curl -fsS http://127.0.0.1:8080/actuator/health
```

Connect an MCP client (or MCP Inspector using **Streamable HTTP**) to `http://127.0.0.1:8080/mcp`. Initialize a session, list tools, and call `get_shipment` with `{"orderId":"10002"}`. Expected: UPS, in transit, estimated December 17, 2026. The JUnit integration suite sends real HTTP MCP messages to a randomly assigned local port and checks discovery, every tool, health, input limits and the cross-customer boundary. The HTTP API also exposes Micrometer’s read-only local metrics endpoint at `/actuator/metrics`.

Fixtures cover five synthetic customers, 50 orders, 20 products, 40 shipments, and twelve months. The server pins the actor to `SKYDIVE_DEMO_CUSTOMER=C001` by default; callers cannot choose a customer in tool parameters. Order lookup and shipment lookup share the same ownership boundary; missing and other customers’ orders return the same error. Some orders are cancelled, delayed or still processing, and customer C005 has no purchases. Dates are deterministic: recent spending uses December 15, 2026 as the demo's effective current day, excludes cancelled orders, and fills zero months. No real data may be substituted without implementing genuine authentication and authorization. The service container binds to all internal interfaces; publish it to loopback only, if publishing a port at all.

Catalog IDs are P001–P020. A shipment's carrier/date can be null before dispatch or after cancellation. The default status filter is absent (all statuses). Explicit spending date ranges are inclusive, span maximum twelve calendar months, and cannot be combined with a relative month count.
