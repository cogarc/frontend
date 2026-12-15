# CogArc UI MCP registry

This read-only FastMCP server describes which UI components the host may offer. It does not fetch customer data, serve the rich Next.js components, or let a component execute business tools directly.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m unittest -v
python server.py
```

Streamable HTTP: `http://127.0.0.1:8000/mcp`; health: `GET /health`. Keep it loopback-only outside the local Compose network. There is no production authentication and no CORS policy for a remote browser. Use a same-origin chat host API rather than calling MCP directly from the UI. For Compose, bind with `UI_MCP_BIND=0.0.0.0` and use internal hostname `ui-mcp-python` or `ui-mcp`; publish only a loopback host port if necessary. `UI_MCP_PORT` sets the listener port.

The registry validates unique IDs, resource URIs, tools and intents at startup. Each manifest identifies the trusted embed route, input fields, and permitted actions. `show_*` takes no arguments and returns a descriptor; business arguments go to the separate data server. Tool metadata links each descriptor to a read-only MCP Apps HTML resource. That minimal HTML companion can display a tool result from a compatible host without remote dependencies; the interactive UI is on the separate Next.js service at the verified embed path.

To add a component with an existing data contract, register its embed route in the component service, add a manifest with unique identifiers, and restart the registry. `order-list-compact` demonstrates adding a capability that reuses the order-data contract. Registering a manifest alone does not grant a new tool permission or create a new React component.
