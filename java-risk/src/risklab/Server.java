package risklab;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/** Stateless API: does not store payments or execute trades. */
public final class Server {
    private static final Pattern NUMBER_PATTERN =
            Pattern.compile("[+-]?(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)(?:[eE][+-]?[0-9]{1,3})?");

    public record RunningServer(HttpServer httpServer, ExecutorService executor) implements AutoCloseable {
        public int port() {
            return httpServer.getAddress().getPort();
        }

        @Override
        public void close() {
            httpServer.stop(0);
            executor.shutdownNow();
        }
    }

    static BigDecimal number(Map<String, String> form, String key) {
        String value = form.get(key);
        if (value == null || value.length() > 32 || !NUMBER_PATTERN.matcher(value).matches()) {
            throw new IllegalArgumentException("Invalid field: " + key);
        }
        return new BigDecimal(value);
    }

    static Map<String, String> parse(String body) {
        Map<String, String> form = new HashMap<>();
        for (String entry : body.split("&")) {
            String[] pair = entry.split("=", 2);
            if (pair.length != 2) {
                throw new IllegalArgumentException("Invalid form");
            }
            String key = URLDecoder.decode(pair[0], StandardCharsets.UTF_8);
            if (form.putIfAbsent(key, URLDecoder.decode(pair[1], StandardCharsets.UTF_8)) != null) {
                throw new IllegalArgumentException("Duplicate field");
            }
        }
        return form;
    }

    public static String calculate(String body) {
        var f = parse(body);
        var p = new Exposure.Position("API", f.getOrDefault("currency", ""), number(f, "amount"),
                number(f, "referenceRate"), number(f, "fixedFraction"), number(f, "fixedRate"), number(f, "localCost"));
        var c = Exposure.price(p, number(f, "shock"));
        return "{\"engine\":\"java-bigdecimal\",\"baseline\":" + c.baseline().toPlainString()
                + ",\"stressed\":" + c.stressed().toPlainString()
                + ",\"impact\":" + c.impact().toPlainString() + "}";
    }

    private static boolean isFormUrlEncoded(String contentType) {
        if (contentType == null) {
            return false;
        }
        String mediaType = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return "application/x-www-form-urlencoded".equals(mediaType);
    }

    private static void sendJson(HttpExchange exchange, int status, String body, boolean headOnly) throws IOException {
        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        if (headOnly) {
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
            return;
        }
        exchange.sendResponseHeaders(status, payload.length);
        try (var out = exchange.getResponseBody()) {
            out.write(payload);
        }
    }

    public static RunningServer start(InetSocketAddress address) throws IOException {
        var server = HttpServer.create(address, 32);
        int maxThreads = Math.max(4, Math.min(16, Runtime.getRuntime().availableProcessors() * 2));
        ExecutorService executor = new ThreadPoolExecutor(
                4,
                maxThreads,
                60L,
                TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(128),
                new ThreadPoolExecutor.CallerRunsPolicy());
        server.setExecutor(executor);

        server.createContext("/health", exchange -> {
            String method = exchange.getRequestMethod();
            if ("GET".equals(method)) {
                sendJson(exchange, 200, "{\"status\":\"ok\",\"engine\":\"java-bigdecimal\"}", false);
            } else if ("HEAD".equals(method)) {
                sendJson(exchange, 200, "", true);
            } else {
                exchange.getResponseHeaders().set("Allow", "GET, HEAD");
                sendJson(exchange, 405, "{\"error\":\"GET or HEAD required\"}", false);
            }
        });

        server.createContext("/api/price", exchange -> {
            int status = 200;
            String response;
            try {
                if (!"POST".equals(exchange.getRequestMethod())) {
                    exchange.getResponseHeaders().set("Allow", "POST");
                    status = 405;
                    response = "{\"error\":\"POST required\"}";
                } else if (!isFormUrlEncoded(exchange.getRequestHeaders().getFirst("Content-Type"))) {
                    status = 415;
                    response = "{\"error\":\"Form encoding required\"}";
                } else {
                    byte[] bytes;
                    try (var in = exchange.getRequestBody()) {
                        bytes = in.readNBytes(4097);
                    }
                    if (bytes.length > 4096) {
                        throw new IllegalArgumentException("Body exceeds 4096 bytes");
                    }
                    response = calculate(new String(bytes, StandardCharsets.UTF_8));
                }
            } catch (IllegalArgumentException | NullPointerException ex) {
                status = 400;
                response = "{\"error\":\"Invalid costing input\"}";
            }
            sendJson(exchange, status, response, false);
        });

        server.start();
        return new RunningServer(server, executor);
    }

    static boolean checkHealth(int port) {
        try {
            var client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(3))
                    .build();
            var request = HttpRequest.newBuilder()
                    .uri(URI.create("http://127.0.0.1:" + port + "/health"))
                    .timeout(Duration.ofSeconds(3))
                    .GET()
                    .build();
            var response = client.send(request, HttpResponse.BodyHandlers.discarding());
            return response.statusCode() == 200;
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            return false;
        }
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "8080"));
        if (args.length > 0 && "--healthcheck".equals(args[0])) {
            System.exit(checkHealth(port) ? 0 : 1);
            return;
        }
        var running = start(new InetSocketAddress(port));
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            running.httpServer().stop(2);
            running.executor().shutdown();
        }, "risklab-shutdown"));
        System.out.println("RiskLab Java API listening on " + running.port());
    }
}
