package risklab;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;

public final class ServerTest {
    private static void assertTrue(boolean condition, String message) {
        if (!condition) {
            throw new AssertionError(message);
        }
    }

    private static void assertEquals(int expected, int actual, String message) {
        if (expected != actual) {
            throw new AssertionError(message + " (expected " + expected + ", got " + actual + ")");
        }
    }

    private static HttpResponse<String> send(HttpClient client, String url, String method,
                                             String contentType, String body) throws Exception {
        var builder = HttpRequest.newBuilder()
                .uri(URI.create(url))
                .timeout(Duration.ofSeconds(5));
        if (contentType != null) {
            builder.header("Content-Type", contentType);
        }
        HttpRequest.BodyPublisher publisher = body == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body);
        builder.method(method, publisher);
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    public static void main(String[] args) throws Exception {
        var client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .build();

        int stoppedPort;
        try (var app = Server.start(new InetSocketAddress("127.0.0.1", 0))) {
            stoppedPort = app.port();
            String base = "http://127.0.0.1:" + stoppedPort;
            String validBody = "currency=USD&amount=1000&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1";

            // 1. GET /health, HEAD /health, POST /health, checkHealth
            var health = send(client, base + "/health", "GET", null, null);
            assertEquals(200, health.statusCode(), "GET /health status");
            assertEquals(1, health.headers().allValues("Content-Type").stream()
                    .filter(v -> v.contains("application/json")).toList().size(), "GET /health Content-Type");
            assertTrue(health.headers().firstValue("Cache-Control").orElse("").contains("no-store"),
                    "GET /health Cache-Control");
            assertTrue(health.body().contains("\"status\":\"ok\""), "GET /health status ok");
            assertTrue(health.body().contains("\"engine\":\"java-bigdecimal\""), "GET /health engine");
            assertTrue(Server.checkHealth(stoppedPort), "Server.checkHealth while running");

            var headHealth = send(client, base + "/health", "HEAD", null, null);
            assertEquals(200, headHealth.statusCode(), "HEAD /health status");
            assertTrue(headHealth.body().isEmpty(), "HEAD /health empty body");

            var postHealth = send(client, base + "/health", "POST", "application/x-www-form-urlencoded", validBody);
            assertEquals(405, postHealth.statusCode(), "POST /health status");
            assertTrue(postHealth.headers().firstValue("Allow").orElse("").contains("GET"),
                    "POST /health Allow header");

            // 2. Valid POST /api/price
            var ok = send(client, base + "/api/price", "POST", "application/x-www-form-urlencoded", validBody);
            assertEquals(200, ok.statusCode(), "Valid POST /api/price status");
            assertTrue(ok.headers().firstValue("Cache-Control").orElse("").contains("no-store"),
                    "POST /api/price Cache-Control");
            assertTrue(ok.body().contains("\"baseline\":5050.00"), "baseline mismatch: " + ok.body());
            assertTrue(ok.body().contains("\"stressed\":5425.00"), "stressed mismatch: " + ok.body());
            assertTrue(ok.body().contains("\"impact\":375.00"), "impact mismatch: " + ok.body());

            // 3. Mixed-case Content-Type with charset parameter
            var mixedCase = send(client, base + "/api/price", "POST",
                    "Application/X-WWW-Form-Urlencoded; charset=utf-8", validBody);
            assertEquals(200, mixedCase.statusCode(), "Mixed-case Content-Type status");

            // 4. Scientific notation payloads
            String sciBody = "currency=USD&amount=1.25E%2B3&referenceRate=5&fixedFraction=1e-7&fixedRate=4.8&localCost=100&shock=-2.5e-4";
            var sciResp = send(client, base + "/api/price", "POST", "application/x-www-form-urlencoded", sciBody);
            assertEquals(200, sciResp.statusCode(), "Scientific notation status: " + sciResp.body());
            assertTrue(sciResp.body().contains("\"engine\":\"java-bigdecimal\""), "Scientific notation engine");
            assertTrue(!sciResp.body().contains("E") && !sciResp.body().contains("e+"),
                    "Plain decimal formatting expected: " + sciResp.body());

            String sciCalc = Server.calculate(
                    "currency=USD&amount=1.25E+3&referenceRate=5&fixedFraction=1e-7&fixedRate=4.8&localCost=100&shock=-2.5e-4");
            assertTrue(sciCalc.contains("\"engine\":\"java-bigdecimal\""), "Direct calculate scientific notation");

            // 5. Missing Content-Type -> 415
            var missingCt = send(client, base + "/api/price", "POST", null, validBody);
            assertEquals(415, missingCt.statusCode(), "Missing Content-Type status");
            assertTrue(missingCt.body().contains("Form encoding required"), "Missing Content-Type message");

            // 6. Wrong Content-Type -> 415
            for (String badCt : List.of("application/json", "application/x-www-form-urlencoded-extra", "text/plain")) {
                var wrongCt = send(client, base + "/api/price", "POST", badCt, validBody);
                assertEquals(415, wrongCt.statusCode(), "Wrong Content-Type (" + badCt + ") status");
            }

            // 7. Invalid numeric/form inputs -> 400
            List<String> badBodies = List.of(
                    "currency=USD&amount=1000&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=NaN",
                    "currency=USD&amount=Infinity&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1",
                    "currency=USD&amount=12abc&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1",
                    "currency=USD&amount=1e10000&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1",
                    "currency=USD&amount=1&amount=2&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1",
                    "currency=JPY&amount=1000&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=0.1",
                    "currency=USD&amount=1000&referenceRate=5&fixedFraction=0.25&fixedRate=4.8&localCost=100&shock=-1",
                    "",
                    validBody + "&pad=" + "x".repeat(4100)
            );
            for (String badBody : badBodies) {
                var badResp = send(client, base + "/api/price", "POST", "application/x-www-form-urlencoded", badBody);
                assertEquals(400, badResp.statusCode(), "Invalid body should return 400: " + badBody.substring(0, Math.min(40, badBody.length())));
            }

            // 8. Wrong HTTP methods on /api/price -> 405
            for (String method : List.of("GET", "PUT")) {
                var wrongMethod = send(client, base + "/api/price", method, "application/x-www-form-urlencoded",
                        "PUT".equals(method) ? validBody : null);
                assertEquals(405, wrongMethod.statusCode(), method + " /api/price status");
                assertTrue("POST".equals(wrongMethod.headers().firstValue("Allow").orElse("")),
                        method + " /api/price Allow header");
            }

            // 9. Concurrent burst requests
            var futures = new CompletableFuture<?>[8];
            for (int i = 0; i < futures.length; i++) {
                var req = HttpRequest.newBuilder()
                        .uri(URI.create(base + "/api/price"))
                        .timeout(Duration.ofSeconds(5))
                        .header("Content-Type", "application/x-www-form-urlencoded")
                        .POST(HttpRequest.BodyPublishers.ofString(validBody))
                        .build();
                futures[i] = client.sendAsync(req, HttpResponse.BodyHandlers.ofString())
                        .thenAccept(res -> assertEquals(200, res.statusCode(), "Concurrent burst status"));
            }
            CompletableFuture.allOf(futures).join();
        }

        assertTrue(!Server.checkHealth(stoppedPort), "Server.checkHealth should be false after close");
        System.out.println("Server checks passed");
    }
}
