import asyncio
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import tempfile
import unittest
from contextlib import contextmanager
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from pydantic import ValidationError

from server import PATH, REGISTRY, load_registry


def manifest(tmp_path, records):
    path = tmp_path / "registry.json"
    path.write_text(json.dumps(records))
    return path


@contextmanager
def endpoint():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    endpoint = f"http://127.0.0.1:{port}"
    process = subprocess.Popen(
        [sys.executable, str(PATH / "server.py")],
        env={**os.environ, "UI_MCP_PORT": str(port), "UI_MCP_BIND": "127.0.0.1"},
    )
    try:
        with httpx.Client(trust_env=False) as client:
            for _ in range(60):
                try:
                    response = client.get(endpoint + "/health", timeout=0.25)
                    if response.status_code == 200:
                        break
                except httpx.TransportError:
                    pass
                time.sleep(.1)
            else:
                raise AssertionError("registry did not start")
        yield endpoint + "/mcp"
    finally:
        process.terminate()
        process.wait(timeout=10)


def check_protocol(endpoint):
    async def run():
        async with httpx.AsyncClient(trust_env=False) as http:
            async with streamable_http_client(endpoint, http_client=http) as (read, write, _):
                async with ClientSession(read, write) as session:
                    await session.initialize()
                    tools = {tool.name: tool for tool in (await session.list_tools()).tools}
                    resources = (await session.list_resources()).resources
                    assert len(resources) == len(REGISTRY)
                    assert all(item.mimeType == "text/html;profile=mcp-app" for item in resources)
                    catalog = (await session.call_tool("list_components")).structuredContent["components"]
                    assert {item["id"] for item in catalog} == set(REGISTRY)
                    for desc in catalog:
                        tool = tools[desc["uiTool"]]
                        assert tool.annotations.readOnlyHint
                        assert tool.meta["ui"]["resourceUri"] == desc["resourceUri"]
                        assert (await session.call_tool(tool.name)).structuredContent == desc
                        result = await session.read_resource(desc["resourceUri"])
                        html = result.contents[0].text
                        assert "ui/initialize" in html and "ui/notifications/tool-result" in html
                    actions = await session.call_tool("get_component_actions", {"componentId": "shipment-tracker"})
                    assert "REFRESH_TRACKING" in actions.structuredContent["actions"]
                    missing = await session.call_tool("get_component", {"componentId": "missing-id"})
                    assert missing.isError
                    search = await session.call_tool("search_components", {"query": "compact orders"})
                    assert [d["id"] for d in search.structuredContent["components"]] == ["order-list-compact"]
    asyncio.run(run())


def check_untrusted_origin_is_rejected(endpoint):
    with httpx.Client(trust_env=False) as client:
        response = client.post(endpoint, headers={"origin": "https://unknown.invalid"}, json={})
    assert response.status_code == 403

class RegistryTests(unittest.TestCase):
    def test_invalid_manifests(self):
        with tempfile.TemporaryDirectory() as temp:
            records = [row.model_dump() for row in REGISTRY.values()]
            records[0]["embedPath"] = "/embed/../../evil"
            with self.assertRaises(ValidationError):
                load_registry(manifest(Path(temp), records))
            records = [row.model_dump() for row in REGISTRY.values()]
            records[1]["intents"] = records[0]["intents"]
            with self.assertRaisesRegex(ValueError, "one component"):
                load_registry(manifest(Path(temp), records))

    def test_real_mcp_transport(self):
        with endpoint() as url:
            check_protocol(url)
            check_untrusted_origin_is_rejected(url)
