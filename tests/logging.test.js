// Request IDs and log redaction. The app's logger is silent under test, so
// redaction is checked on a logger that writes into an array instead.

const express = require("express");
const request = require("supertest");

const app = require("../app");
const { createLogger } = require("../utils/logger");
const { resolveRequestId, createRequestLogger } = require("../middleware/requestLogger");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("X-Request-Id", () => {
    test("every response carries a new UUID", async () => {
        const first = await request(app).get("/api/health");
        const second = await request(app).get("/api/health");

        expect(first.headers["x-request-id"]).toMatch(UUID);
        expect(second.headers["x-request-id"]).toMatch(UUID);
        expect(first.headers["x-request-id"]).not.toBe(second.headers["x-request-id"]);
    });

    test("is set on 404s too", async () => {
        const res = await request(app).get("/no-such-route");

        expect(res.status).toBe(404);
        expect(res.headers["x-request-id"]).toMatch(UUID);
    });

    test("reuses a well-formed ID sent by a proxy or another service", async () => {
        const res = await request(app).get("/api/health").set("X-Request-Id", "lb-abc_123");

        expect(res.headers["x-request-id"]).toBe("lb-abc_123");
    });
});

describe("resolveRequestId", () => {
    test.each([
        ["too long", "a".repeat(65)],
        ["spaces", "hello world"],
        ["log injection", 'abc\n{"level":60}'],
        ["empty", ""]
    ])("replaces an incoming ID with %s", (_, incoming) => {
        expect(resolveRequestId(incoming)).toMatch(UUID);
    });

    test("generates one when none is sent", () => {
        expect(resolveRequestId(undefined)).toMatch(UUID);
    });
});

function captureLogger() {
    const lines = [];
    const logger = createLogger(
        { level: "info" },
        { write: (line) => lines.push(JSON.parse(line)) }
    );
    return { logger, lines };
}

describe("request log line", () => {
    // A small app with a mounted router, like /api/cart in app.js
    function appWithRouter() {
        const { logger, lines } = captureLogger();
        const router = express.Router();
        router.get("/", (req, res) => res.status(401).json({}));
        router.get("/boom", () => {
            throw new Error("kaboom");
        });

        const testApp = express();
        testApp.use(createRequestLogger(logger));
        testApp.use("/api/cart", router);
        // eslint-disable-next-line no-unused-vars
        testApp.use((err, req, res, next) => res.status(500).json({}));

        return { testApp, lines };
    }

    test("keeps the router's mount path in the URL", async () => {
        const { testApp, lines } = appWithRouter();

        const res = await request(testApp).get("/api/cart");

        const line = lines.find((l) => l.req);
        expect(line.msg).toBe("GET /api/cart 401");
        expect(line.req.url).toBe("/api/cart");
        expect(line.req.id).toBe(res.headers["x-request-id"]);
    });

    test("logs 4xx as warn and 5xx as error", async () => {
        const { testApp, lines } = appWithRouter();

        await request(testApp).get("/api/cart");
        await request(testApp).get("/api/cart/boom");

        expect(lines.filter((l) => l.req).map((l) => l.level)).toEqual([40, 50]);
    });

    // A load balancer polls these every few seconds; logging each success
    // would bury the real requests
    test("logs health checks only when they fail, as warn", async () => {
        const { logger, lines } = captureLogger();
        const testApp = express();
        testApp.use(createRequestLogger(logger));
        testApp.get("/health/live", (req, res) => res.json({}));
        testApp.get("/health/ready", (req, res) => res.status(503).json({}));
        testApp.get("/api/health", (req, res) => res.json({}));

        await request(testApp).get("/health/live");
        await request(testApp).get("/api/health");
        await request(testApp).get("/health/ready");

        const logged = lines.filter((l) => l.req);
        expect(logged.map((l) => [l.msg, l.level])).toEqual([["GET /health/ready 503", 40]]);
    });

    test("doesn't log request headers", async () => {
        const { testApp, lines } = appWithRouter();

        await request(testApp).get("/api/cart").set("Authorization", "Bearer secret-token");

        expect(JSON.stringify(lines)).not.toContain("secret-token");
    });
});

describe("createLogger", () => {
    test("writes one JSON object per line", () => {
        const { logger, lines } = captureLogger();

        logger.info({ userId: "u1" }, "cart updated");

        expect(lines[0]).toMatchObject({ level: 30, msg: "cart updated", userId: "u1" });
        expect(lines[0].time).toEqual(expect.any(Number));
    });

    test("redacts tokens, cookies and passwords", () => {
        const { logger, lines } = captureLogger();

        logger.info({
            req: { headers: { authorization: "Bearer secret-token", cookie: "sid=secret" } },
            body: { email: "a@example.com", password: "hunter2" }
        });

        const output = JSON.stringify(lines[0]);
        expect(output).not.toMatch(/secret-token|sid=secret|hunter2/);
        expect(lines[0].req.headers.authorization).toBe("[Redacted]");
        expect(lines[0].body.email).toBe("a@example.com");
    });
});
