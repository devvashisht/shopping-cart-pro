// Security headers (helmet), CORS for the HTTP API, and the Origin check on
// Socket.IO connections. tests/setupEnv.js allows http://allowed.example.

const http = require("http");
const request = require("supertest");
const { io: connectClient } = require("socket.io-client");

const app = require("../app");
const initSocket = require("../socket");
const { isOriginAllowed } = require("../utils/origin");

const ALLOWED = "http://allowed.example";
const EVIL = "https://evil.example";

describe("security headers", () => {
    let res;

    beforeAll(async () => {
        res = await request(app).get("/api/health");
    });

    test("sends a strict Content-Security-Policy", () => {
        const csp = res.headers["content-security-policy"];

        expect(csp).toContain("default-src 'self'");
        expect(csp).toContain("script-src 'self'");
        expect(csp).toContain("style-src 'self'");
        expect(csp).toContain("img-src 'self' data: https:");
        expect(csp).toContain("frame-ancestors 'none'");
        expect(csp).toContain("object-src 'none'");
        expect(csp).not.toContain("unsafe-inline");
    });

    test("stops MIME sniffing and hides the framework", () => {
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.headers["x-powered-by"]).toBeUndefined();
    });

    test("leaves HSTS and https upgrades to production", () => {
        expect(res.headers["strict-transport-security"]).toBeUndefined();
        expect(res.headers["content-security-policy"]).not.toContain("upgrade-insecure-requests");
    });

    test("applies to pages as well as the API", async () => {
        const page = await request(app).get("/login");

        expect(page.headers["content-security-policy"]).toContain("default-src 'self'");
    });
});

// On a route that needs no database: this file doesn't connect to one, and a
// query would wait 10 seconds for it
describe("CORS on the HTTP API", () => {
    test("allows an origin listed in CORS_ORIGINS", async () => {
        const res = await request(app).get("/api/health").set("Origin", ALLOWED);

        expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED);
    });

    test("gives any other origin no CORS headers, so its browser blocks the response", async () => {
        const res = await request(app).get("/api/health").set("Origin", EVIL);

        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });

    test("answers a preflight from an allowed origin, including Authorization", async () => {
        const res = await request(app)
            .options("/api/cart/add")
            .set("Origin", ALLOWED)
            .set("Access-Control-Request-Method", "POST")
            .set("Access-Control-Request-Headers", "authorization,content-type");

        expect(res.status).toBe(204);
        expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED);
        expect(res.headers["access-control-allow-headers"]).toMatch(/authorization/i);
    });

    test("refuses a preflight from any other origin", async () => {
        const res = await request(app)
            .options("/api/cart/add")
            .set("Origin", EVIL)
            .set("Access-Control-Request-Method", "POST");

        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });
});

describe("isOriginAllowed", () => {
    const options = { host: "shop.local:3000", allowlist: [ALLOWED] };

    test.each([
        ["no Origin header (not a browser)", undefined, true],
        ["the page this server served", "http://shop.local:3000", true],
        ["an origin in the allowlist", ALLOWED, true],
        ["any other site", EVIL, false],
        ["same host name, different port", "http://shop.local:4000", false],
        ["the literal string null (sandboxed iframe, file://)", "null", false],
        ["garbage", "not a url", false]
    ])("%s", (_, origin, expected) => {
        expect(isOriginAllowed(origin, options)).toBe(expected);
    });
});

describe("Socket.IO origin check", () => {
    let server;
    let url;
    const clients = [];

    beforeAll(async () => {
        server = http.createServer();
        initSocket(server);
        await new Promise((resolve) => server.listen(0, resolve));
        url = `http://localhost:${server.address().port}`;
    });

    afterEach(() => {
        clients.splice(0).forEach((client) => client.close());
    });

    afterAll(async () => {
        await new Promise((resolve) => server.close(resolve));
    });

    // Resolves with the connect_error message; no token is sent, so a
    // connection that gets past the origin check fails at the JWT check
    function connectError(origin, transport) {
        const client = connectClient(url, {
            transports: [transport],
            extraHeaders: { Origin: origin },
            reconnection: false
        });
        clients.push(client);

        return new Promise((resolve) => client.on("connect_error", (err) => resolve(err.message)));
    }

    test.each(["websocket", "polling"])(
        "rejects another site's page over %s",
        async (transport) => {
            const message = await connectError(EVIL, transport);

            expect(message).not.toBe("Authentication token missing");
        }
    );

    test.each(["websocket", "polling"])(
        "lets an allowed origin through to the JWT check over %s",
        async (transport) => {
            expect(await connectError(ALLOWED, transport)).toBe("Authentication token missing");
        }
    );
});
