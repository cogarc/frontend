package com.cogarc.skydive;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.IntStream;

@Service
class RetailService {
    private static final Set<String> STATUSES = Set.of("PROCESSING","IN_TRANSIT","DELAYED","DELIVERED","CANCELLED");
    private static final List<String> SHIPPING_STEPS = List.of("Order confirmed", "Shipped", "In transit",
            "Out for delivery", "Delivered");
    private static final LocalDate DEMO_DATE = LocalDate.of(2026, 12, 15);
    private final RetailFixtures fixtures;
    private final RetailFixtures.Customer customer;

    public record Order(String orderId, String productId, String productName, BigDecimal amount,
                        String status, String orderedOn) {}
    public record Orders(List<Order> orders) {}
    public record Products(List<RetailFixtures.Product> products) {}
    public record Step(String label, boolean complete) {}
    public record Tracking(String orderId, String status, String carrier, String estimatedDelivery, List<Step> steps) {}
    public record Month(String month, BigDecimal total) {}
    public record Spending(List<Month> months, BigDecimal total, String currency) {}

    RetailService(RetailFixtures fixtures, @Value("${skydive.demo-customer}") String customerId) {
        this.fixtures = fixtures;
        this.customer = fixtures.customers.stream().filter(c -> c.customerId().equals(customerId)).findFirst()
                .orElseThrow(() -> new IllegalStateException("Unknown server-configured demo customer"));
    }

    private List<RetailFixtures.Purchase> customerOrders() {
        return fixtures.purchases.stream().filter(o -> o.customerId().equals(customer.customerId())).toList();
    }

    Orders orders(String status) {
        if (status != null && !STATUSES.contains(status)) throw invalid("Unknown order status");
        return new Orders(customerOrders().stream().filter(o -> status == null || status.equals(o.status()))
                .sorted(Comparator.comparing(RetailFixtures.Purchase::orderedOn).reversed()
                        .thenComparing(RetailFixtures.Purchase::orderId))
                .map(this::view).toList());
    }

    Order order(String id) {
        if (id == null || !id.matches("[0-9]{5}")) throw invalid("Expected a five-digit order ID");
        return customerOrders().stream().filter(o -> o.orderId().equals(id)).findFirst().map(this::view)
                .orElseThrow(() -> invalid("Order not found"));
    }

    private Order view(RetailFixtures.Purchase o) {
        return new Order(o.orderId(), o.productId(), product(o.productId()).name(), o.amount(),
                o.status(), o.orderedOn().toString());
    }

    Tracking shipment(String id) {
        Order order = order(id);
        var shipment = fixtures.shipments.stream().filter(s -> s.orderId().equals(id)).findFirst();
        if (shipment.isEmpty()) {
            if ("CANCELLED".equals(order.status())) return new Tracking(id, "CANCELLED", null, null, List.of());
            return new Tracking(id, "PROCESSING", null, null, progress("PROCESSING"));
        }
        var s = shipment.orElseThrow();
        return new Tracking(id, s.status(), s.carrier(), s.estimatedDelivery().toString(), progress(s.status()));
    }

    private List<Step> progress(String status) {
        int completed = switch (status) {
            case "PROCESSING" -> 1;
            case "IN_TRANSIT", "DELAYED" -> 2;
            case "DELIVERED" -> 5;
            default -> 0;
        };
        return IntStream.range(0, SHIPPING_STEPS.size())
                .mapToObj(i -> new Step(SHIPPING_STEPS.get(i), i < completed)).toList();
    }

    RetailFixtures.Product product(String id) {
        if (id == null || !id.matches("[A-Za-z0-9-]{1,24}")) throw invalid("Invalid product ID");
        return fixtures.products.stream().filter(p -> p.productId().equalsIgnoreCase(id)).findFirst()
                .orElseThrow(() -> invalid("Product not found"));
    }

    Products search(String query) {
        if (query == null || query.isBlank() || query.length() > 80) throw invalid("Search needs 1–80 characters");
        String term = query.strip().toLowerCase(Locale.ROOT);
        return new Products(fixtures.products.stream().filter(p -> p.name().toLowerCase(Locale.ROOT).contains(term)
                || p.productId().toLowerCase(Locale.ROOT).equals(term)).toList());
    }

    RetailFixtures.Customer profile() { return customer; }

    Spending spending(Integer months, String from, String to) {
        if ((from == null) != (to == null) || (months != null && from != null))
            throw invalid("Use months or both from and to");
        int count = months == null ? 6 : months;
        if (count < 1 || count > 12) throw invalid("Months must be between 1 and 12");
        LocalDate end = to == null ? DEMO_DATE : date(to);
        LocalDate start = from == null ? YearMonth.from(end).minusMonths(count - 1L).atDay(1) : date(from);
        long periods = java.time.temporal.ChronoUnit.MONTHS.between(YearMonth.from(start), YearMonth.from(end)) + 1;
        if (end.isBefore(start) || periods > 12) throw invalid("Date range must span up to 12 calendar months");
        var matching = customerOrders().stream().filter(o -> !o.orderedOn().isBefore(start)
                && !o.orderedOn().isAfter(end) && !"CANCELLED".equals(o.status())).toList();
        var rows = IntStream.range(0, (int) periods).mapToObj(i -> {
            var month = YearMonth.from(start).plusMonths(i);
            var sum = matching.stream().filter(o -> YearMonth.from(o.orderedOn()).equals(month))
                    .map(RetailFixtures.Purchase::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
            return new Month(month.toString(), sum);
        }).toList();
        return new Spending(rows, rows.stream().map(Month::total).reduce(BigDecimal.ZERO, BigDecimal::add), "USD");
    }

    private static LocalDate date(String input) {
        try {
            if (!input.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) throw invalid("Expected YYYY-MM-DD");
            return LocalDate.parse(input);
        } catch (java.time.DateTimeException e) { throw invalid("Expected a valid YYYY-MM-DD date"); }
    }

    private static IllegalArgumentException invalid(String safeMessage) {
        return new IllegalArgumentException(safeMessage);
    }
}
