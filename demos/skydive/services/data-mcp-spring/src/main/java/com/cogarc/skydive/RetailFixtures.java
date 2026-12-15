package com.cogarc.skydive;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Repository;

import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Repository
class RetailFixtures {
    public record Product(String productId, String name, BigDecimal price, String description) {}
    public record Customer(String customerId, String name, String email) {}
    public record Purchase(String customerId, String orderId, String productId, BigDecimal amount,
                           String status, LocalDate orderedOn) {}
    public record Shipment(String orderId, String status, String carrier, LocalDate estimatedDelivery) {}

    final List<Product> products;
    final List<Customer> customers;
    final List<Purchase> purchases;
    final List<Shipment> shipments;

    RetailFixtures(ObjectMapper mapper) throws IOException {
        products = load(mapper, "products", new TypeReference<>() {});
        customers = load(mapper, "customers", new TypeReference<>() {});
        purchases = load(mapper, "orders", new TypeReference<>() {});
        shipments = load(mapper, "shipments", new TypeReference<>() {});
    }

    private <T> List<T> load(ObjectMapper mapper, String name, TypeReference<List<T>> type) throws IOException {
        try (var input = RetailFixtures.class.getResourceAsStream("/mock-data/" + name + ".json")) {
            if (input == null) throw new IOException("Missing fixture: " + name);
            return List.copyOf(mapper.readValue(input, type));
        }
    }
}
