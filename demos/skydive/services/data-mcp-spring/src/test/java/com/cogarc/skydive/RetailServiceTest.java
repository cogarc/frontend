package com.cogarc.skydive;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class RetailServiceTest {
    private final RetailFixtures fixtures = new RetailFixtures(new ObjectMapper().findAndRegisterModules());
    RetailServiceTest() throws Exception {}

    @Test
    void demonstratesDeterministicFixtureCoverageAndAnEmptyCustomer() {
        assertThat(fixtures.customers).hasSize(5);
        assertThat(fixtures.purchases).hasSize(50);
        assertThat(fixtures.products).hasSize(20);
        assertThat(fixtures.shipments).hasSize(40);
        var empty = new RetailService(fixtures,"C005");
        assertThat(empty.orders(null).orders()).isEmpty();
        var spending = empty.spending(6,null,null);
        assertThat(spending.months()).hasSize(6);
        assertThat(spending.total()).isEqualByComparingTo("0");
    }

    @Test
    void validatesSpendingBoundsAndOrderStatus() {
        var service = new RetailService(fixtures,"C001");
        assertThat(service.spending(null,"2026-12-13","2026-12-15").total()).isEqualByComparingTo("2148");
        assertThatThrownBy(() -> service.spending(6,"2026-12-13","2026-12-15")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.spending(null,"2026-12-13","2026-12-01")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.orders("invalid")).isInstanceOf(IllegalArgumentException.class);
        assertThat(service.orders("IN_TRANSIT").orders()).extracting(RetailService.Order::orderId).containsExactly("10002");
    }
}
