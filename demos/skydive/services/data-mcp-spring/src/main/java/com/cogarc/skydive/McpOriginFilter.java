package com.cogarc.skydive;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.regex.Pattern;
import java.util.concurrent.TimeUnit;

/** MCP is called by the chat server, never by the browser. */
@Component
class McpOriginFilter extends OncePerRequestFilter {
    private static final Logger LOG = LoggerFactory.getLogger(McpOriginFilter.class);
    private static final Pattern W3C = Pattern.compile("00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]");
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if ("/mcp".equals(request.getServletPath()) && request.getHeader("Origin") != null) {
            response.sendError(HttpServletResponse.SC_FORBIDDEN);
            return;
        }
        var trace = request.getHeader("traceparent");
        if (!"/mcp".equals(request.getServletPath()) || trace == null || !W3C.matcher(trace).matches()) {
            chain.doFilter(request, response);
            return;
        }
        long start = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            LOG.info("skydive_data_mcp traceparent={} status={} dispatchMs={}", trace, response.getStatus(),
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
        }
    }
}
