"""Local, read-only component registry. Manifest metadata never invokes data tools."""

import html
import json
import logging
import time
import os
import re
from pathlib import Path
from typing import Annotated, Any

from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, model_validator
from starlette.requests import Request
from starlette.responses import JSONResponse

NAME = Annotated[str, Field(pattern=r"^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$", max_length=64)]
TOOL = Annotated[str, Field(pattern=r"^[a-z][a-z_]{2,63}$")]
INTENT = Annotated[str, Field(pattern=r"^[A-Z][A-Z_]{2,63}$")]
DATA_TOOLS = frozenset({"get_orders", "get_order", "get_shipment", "get_spending_summary", "get_product", "get_customer_profile", "search_products"})
ACTIONS = frozenset({"VIEW_ORDER", "TRACK_ORDER", "VIEW_PRODUCT", "ASK_AI", "REFRESH_TRACKING"})
PATH = Path(__file__).resolve().parent


class InputSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    type: Annotated[str, Field(pattern=r"^object$")]
    properties: dict[str, dict[str, Any]]
    required: list[str]
    additionalProperties: bool

    @model_validator(mode="after")
    def closed_schema(self):
        if self.additionalProperties or not set(self.required) <= self.properties.keys() or len(set(self.required)) != len(self.required):
            raise ValueError("input schema must be closed and required keys must be declared once")
        allowed = {"type", "pattern", "enum", "minimum", "maximum", "minLength", "maxLength", "format"}
        for key, value in self.properties.items():
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9]{0,30}", key):
                raise ValueError("invalid property name")
            if value.get("type") not in ("string", "integer") or not value.keys() <= allowed:
                raise ValueError("invalid property schema")
        return self


class Descriptor(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    id: NAME
    name: Annotated[str, Field(min_length=1, max_length=80)]
    description: Annotated[str, Field(min_length=1, max_length=240)]
    version: Annotated[str, Field(pattern=r"^1\.\d+\.\d+$", max_length=16)]
    resourceUri: Annotated[str, Field(pattern=r"^ui://[a-z][a-z0-9-]*/[a-z][a-z0-9-]*$")]
    embedPath: str
    intents: Annotated[list[INTENT], Field(min_length=1, max_length=8)]
    dataTool: TOOL
    inputSchema: InputSchema
    actions: Annotated[list[INTENT], Field(max_length=10)]
    uiTool: TOOL

    @model_validator(mode="after")
    def trusted_manifest(self):
        if self.embedPath != f"/embed/{self.id}":
            raise ValueError("embedPath must be the registered component route")
        if self.dataTool not in DATA_TOOLS or not self.uiTool.startswith("show_"):
            raise ValueError("tool is outside the read-only registry")
        if not set(self.actions) <= ACTIONS or len(set(self.actions)) != len(self.actions):
            raise ValueError("unknown or duplicated actions")
        if len(set(self.intents)) != len(self.intents):
            raise ValueError("duplicate intent")
        return self


def load_registry(path: Path) -> dict[str, Descriptor]:
    def unique_object(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError(f"duplicate manifest key: {key}")
            result[key] = value
        return result

    registry = TypeAdapter(list[Descriptor]).validate_python(json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_object))
    if not registry or len(registry) > 64:
        raise ValueError("registry must contain 1 to 64 manifests")
    for field in ("id", "resourceUri", "uiTool"):
        if len({getattr(item, field) for item in registry}) != len(registry):
            raise ValueError(f"duplicate manifest {field}")
    intents = [intent for item in registry for intent in item.intents]
    if len(set(intents)) != len(intents):
        raise ValueError("an intent must resolve to one component")
    return {item.id: item for item in registry}


REGISTRY = load_registry(PATH / "registry.json")
HOST = os.getenv("UI_MCP_BIND", "127.0.0.1")
PORT = int(os.getenv("UI_MCP_PORT", "8000"))
MCP = FastMCP(
    "retail-ui-registry", host=HOST, port=PORT,
    streamable_http_path="/mcp", stateless_http=True, json_response=True,
    max_request_body_size=32768,
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=["localhost:*", "127.0.0.1:*", f"ui-mcp-python:{PORT}", f"ui-mcp:{PORT}"],
        allowed_origins=["http://localhost:*", "http://127.0.0.1:*"],
    ),
)
READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)
APP_HTML = (PATH / "app.html").read_text(encoding="utf-8")


def get(component_id: str) -> Descriptor:
    if component_id not in REGISTRY:
        raise ValueError("Unknown component")
    return REGISTRY[component_id]


@MCP.tool(annotations=READ_ONLY, structured_output=True)
def list_components() -> dict[str, list[Descriptor]]:
    """List the read-only components registered with this MCP server."""
    return {"components": [item for item in REGISTRY.values()]}


@MCP.tool(annotations=READ_ONLY, structured_output=True)
def get_component(componentId: NAME) -> Descriptor:
    """Retrieve metadata for a single component by ID."""
    return get(componentId)


@MCP.tool(annotations=READ_ONLY, structured_output=True)
def search_components(query: Annotated[str, Field(min_length=1, max_length=120)]) -> dict[str, list[Descriptor]]:
    """Search public registry metadata by a short plain-text query."""
    terms = query.casefold().split()
    return {"components": [item for item in REGISTRY.values() if terms and all(
        term in " ".join((item.id, item.name, item.description, *item.intents)).casefold()
        for term in terms
    )]}


@MCP.tool(annotations=READ_ONLY, structured_output=True)
def get_component_actions(componentId: NAME) -> dict[str, list[str]]:
    """List supported read-only actions for a registered component."""
    return {"actions": get(componentId).actions}


def register(descriptor: Descriptor) -> None:
    def publish() -> Descriptor:
        return descriptor

    def resource() -> str:
        return APP_HTML.replace("__TITLE__", html.escape(descriptor.name)).replace(
            "__DESCRIPTION__", html.escape(descriptor.description)
        )

    MCP.tool(
        name=descriptor.uiTool, description=descriptor.description, annotations=READ_ONLY, structured_output=True,
        meta={"ui": {"resourceUri": descriptor.resourceUri}},
    )(publish)
    MCP.resource(
        descriptor.resourceUri, name=descriptor.name, description=descriptor.description,
        mime_type="text/html;profile=mcp-app",
    )(resource)


for component in REGISTRY.values():
    register(component)


@MCP.custom_route("/health", methods=["GET"])
async def health(_: Request) -> JSONResponse:
    return JSONResponse({"status": "ok"})


def traced(app):
    async def handle(scope, receive, send):
        trace = dict(scope.get("headers", ())).get(b"traceparent", b"").decode("ascii", "ignore")
        if scope["type"] != "http" or scope["path"] != "/mcp" or not re.fullmatch(r"00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]", trace):
            await app(scope, receive, send)
            return
        start = time.monotonic()
        async def emit(message):
            if message["type"] == "http.response.start":
                logging.getLogger("uvicorn.error").info("skydive_ui_mcp traceparent=%s status=%s ms=%d", trace, message["status"], (time.monotonic() - start)*1000)
            await send(message)
        await app(scope, receive, emit)
    return handle


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(traced(MCP.streamable_http_app()), host=MCP.settings.host, port=MCP.settings.port)
