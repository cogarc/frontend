package com.cogarc.skydive;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

@Component
public class RetailTools {
    private final RetailService service;

    RetailTools(RetailService service) { this.service = service; }

    @Tool(name = "get_orders", description = "List recent orders for the configured demo customer, optionally by status")
    public RetailService.Orders getOrders(
            @ToolParam(required = false, description = "PROCESSING, IN_TRANSIT, DELAYED, DELIVERED or CANCELLED") String status) {
        return service.orders(status);
    }

    @Tool(name = "get_order", description = "Get a specific order owned by the demo customer")
    public RetailService.Order getOrder(@ToolParam(description = "Five-digit order ID") String orderId) {
        return service.order(orderId);
    }

    @Tool(name = "get_shipment", description = "Get shipment status for an order owned by the demo customer")
    public RetailService.Tracking getShipment(@ToolParam(description = "Five-digit order ID") String orderId) {
        return service.shipment(orderId);
    }

    @Tool(name = "get_product", description = "Get a mock retail product by catalog identifier")
    public RetailFixtures.Product getProduct(@ToolParam(description = "Product ID, e.g. P002") String productId) {
        return service.product(productId);
    }

    @Tool(name = "get_spending_summary", description = "Summarize USD spending for the demo customer; cancelled orders are excluded")
    public RetailService.Spending getSpendingSummary(
            @ToolParam(required = false, description = "Number of recent months (1–12); defaults to 6") Integer months,
            @ToolParam(required = false, description = "Optional start date (YYYY-MM-DD), paired with to") String from,
            @ToolParam(required = false, description = "Optional end date (YYYY-MM-DD), paired with from") String to) {
        return service.spending(months, from, to);
    }

    @Tool(name = "get_customer_profile", description = "Fetch the server-configured synthetic demo profile")
    public RetailFixtures.Customer getCustomerProfile() { return service.profile(); }

    @Tool(name = "search_products", description = "Search mock product names and exact catalog IDs")
    public RetailService.Products searchProducts(@ToolParam(description = "One to eighty characters") String query) {
        return service.search(query);
    }
}
