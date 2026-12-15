package com.cogarc.skydive;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestExecutionListeners;
import org.springframework.test.context.support.DependencyInjectionTestExecutionListener;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestExecutionListeners(DependencyInjectionTestExecutionListener.class)
class DataMcpHttpTest {
    @LocalServerPort int port;
    @Autowired ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();

    @Test
    void streamableProtocolListsAndRunsAllSevenTools() throws Exception {
        String session = initialize();
        HttpResponse<String> list = post(session, Map.of("jsonrpc", "2.0", "id", 2, "method", "tools/list"));
        var tools = json(list).path("result").path("tools");
        Set<String> names = StreamSupport.stream(tools.spliterator(), false)
                .map(t -> t.path("name").asText()).collect(Collectors.toSet());
        assertThat(names).containsExactlyInAnyOrder("get_orders","get_order","get_product","get_shipment",
                "get_spending_summary","get_customer_profile","search_products");

        var orders = result(session, "get_orders", Map.of()).path("orders");
        assertThat(orders.size()).isGreaterThanOrEqualTo(3);
        assertThat(orders.get(0).path("orderId").asText()).isEqualTo("10001");
        assertThat(orders.get(1).path("orderId").asText()).isEqualTo("10002");
        assertThat(orders.get(2).path("orderId").asText()).isEqualTo("10003");
        assertThat(result(session,"get_order",Map.of("orderId","10002")).path("productName").asText()).isEqualTo("AirPods Pro");
        var ship = result(session,"get_shipment",Map.of("orderId","10002"));
        assertThat(ship.path("status").asText()).isEqualTo("IN_TRANSIT");
        assertThat(ship.path("carrier").asText()).isEqualTo("UPS");
        assertThat(ship.path("estimatedDelivery").asText()).isEqualTo("2026-12-17");
        assertThat(result(session,"get_product",Map.of("productId","P002")).path("name").asText()).isEqualTo("AirPods Pro");
        assertThat(result(session,"search_products",Map.of("query","AirPods")).path("products").size()).isEqualTo(1);
        assertThat(result(session,"get_spending_summary",Map.of("months",6)).path("months").size()).isEqualTo(6);
        assertThat(result(session,"get_customer_profile",Map.of()).path("customerId").asText()).isEqualTo("C001");
        var health = http.send(HttpRequest.newBuilder(uri("/actuator/health")).GET().build(), HttpResponse.BodyHandlers.ofString());
        assertThat(health.statusCode()).isEqualTo(200);
        assertThat(mapper.readTree(health.body()).path("status").asText()).isEqualTo("UP");
    }

    @Test
    void foreignOrderAndUnknownOrderAreIndistinguishable() throws Exception {
        String session = initialize();
        JsonNode foreign = tool(session,"get_order",Map.of("orderId","10015"));
        JsonNode missing = tool(session,"get_order",Map.of("orderId","19999"));
        assertThat(foreign.path("isError").asBoolean()).isTrue();
        assertThat(foreign).isEqualTo(missing);
        assertThat(tool(session,"get_shipment",Map.of("orderId","10015")).path("isError").asBoolean()).isTrue();
        assertThat(tool(session,"get_spending_summary",Map.of("months",13)).path("isError").asBoolean()).isTrue();
        JsonNode override = tool(session,"get_customer_profile",Map.of("customerId","C002"));
        assertThat(override.toString()).doesNotContain("C002","customer-2@");
    }

    @Test
    void rejectsDirectBrowserOrigins() throws Exception {
        var request = HttpRequest.newBuilder(uri("/mcp")).header("Origin","http://untrusted.example")
                .POST(HttpRequest.BodyPublishers.ofString("{}")).build();
        assertThat(http.send(request,HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(403);
    }

    private String initialize() throws Exception {
        var init = post(null,Map.of("jsonrpc","2.0","id",1,"method","initialize","params",Map.of(
                "protocolVersion","2025-03-26","capabilities",Map.of(),"clientInfo",Map.of("name","wire-test","version","1"))));
        assertThat(json(init).path("result").path("serverInfo").path("name").asText()).isEqualTo("retail-data-server");
        String session = init.headers().firstValue("Mcp-Session-Id").orElseThrow();
        assertThat(post(session,Map.of("jsonrpc","2.0","method","notifications/initialized")).statusCode()).isEqualTo(202);
        return session;
    }

    private JsonNode result(String session, String name, Map<String,Object> args) throws Exception {
        var node = tool(session,name,args);
        assertThat(node.path("isError").asBoolean()).as(node.toString()).isFalse();
        if (node.hasNonNull("structuredContent")) return node.path("structuredContent");
        return mapper.readTree(node.path("content").get(0).path("text").asText());
    }

    private JsonNode tool(String session,String name,Map<String,Object> args) throws Exception {
        var envelope = json(post(session,Map.of("jsonrpc","2.0","id",3,"method","tools/call",
                "params",Map.of("name",name,"arguments",args))));
        assertThat(envelope.has("result")).as(envelope.toString()).isTrue();
        return envelope.path("result");
    }

    private URI uri(String path) { return URI.create("http://127.0.0.1:" + port + path); }

    private HttpResponse<String> post(String session, Map<String,Object> body) throws Exception {
        var builder = HttpRequest.newBuilder(uri("/mcp")).timeout(Duration.ofSeconds(8))
                .header("Accept","application/json, text/event-stream").header("Content-Type","application/json");
        if (session != null) builder.header("Mcp-Session-Id",session).header("MCP-Protocol-Version","2025-03-26");
        return http.send(builder.POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body))).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode json(HttpResponse<String> response) throws Exception {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        String payload = response.body();
        if (response.headers().firstValue("Content-Type").orElse("").startsWith("text/event-stream")) {
            payload = payload.lines().filter(line -> line.startsWith("data:")).map(line -> line.substring(5).strip())
                    .filter(line -> line.startsWith("{")).findFirst().orElseThrow();
        }
        return mapper.readTree(payload);
    }
}
