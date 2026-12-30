// HTTPS in production. A proxy in front of the app ends the encryption and
// tells us in X-Forwarded-Proto how the visitor connected. The real app is
// loaded here with production settings; nothing queries a database.

const http = require("node:http");
const request = require("supertest");

const SHOP = "https://shop.example.com";

function loadApp(settings) {
    const env = process.env;
    let app;

    process.env = { ...env, ...settings };
    jest.isolateModules(() => {
        app = require("../app");
    });
    process.env = env;

    return app;
}

describe("in production", () => {
    let app;

    beforeAll(() => {
        app = loadApp({
            NODE_ENV: "production",
            LOG_LEVEL: "silent",
            APP_URL: SHOP,
            SMTP_URL: "smtps://smtp.example.com",
            MAIL_FROM: "shop@example.com",
            TRUST_PROXY: "1"
        });
    });

    const over = (proto, method, path) =>
        request(app)[method](path).set("X-Forwarded-Proto", proto);

    test.each(["get", "head"])("sends a page opened with http to https (%s)", async (method) => {
        const res = await over("http", method, "/login?expired=1");

        expect(res.status).toBe(301);
        expect(res.headers.location).toBe(`${SHOP}/login?expired=1`);
    });

    test("serves the page over https, and tells the browser to stay there", async () => {
        const res = await over("https", "get", "/login");

        expect(res.status).toBe(200);
        expect(res.headers["strict-transport-security"]).toMatch(/max-age=31536000/);
    });

    // The Host header is the visitor's; an attacker may have chosen it
    test("the address comes from APP_URL, not from the request", async () => {
        const res = await over("http", "get", "/login")
            .set("Host", "evil.example")
            .set("X-Forwarded-Host", "evil.example");

        expect(res.headers.location).toBe(`${SHOP}/login`);
    });

    test("a path that looks like another site's address stays on ours", async () => {
        const res = await over("http", "get", "//evil.example/x");

        expect(new URL(res.headers.location).origin).toBe(SHOP);
    });

    // "GET http://evil.example/ HTTP/1.1", as programs write to a proxy
    test("a full address instead of a path leads to the start page", async () => {
        const server = app.listen(0, "127.0.0.1");
        await new Promise((resolve) => server.once("listening", resolve));

        const res = await new Promise((resolve, reject) => {
            const { port } = server.address();

            http.get({ host: "127.0.0.1", port, path: "http://evil.example/" }, resolve).on(
                "error",
                reject
            );
        });
        res.resume();
        await new Promise((resolve) => server.close(resolve));

        expect(res.headers.location).toBe(`${SHOP}/`);
    });

    // It has already travelled unencrypted. A redirect would hide the mistake.
    test.each(["post", "patch", "delete"])("refuses %s over http", async (method) => {
        const res = await over("http", method, "/api/auth/login");

        expect(res.status).toBe(403);
        expect(res.headers.location).toBeUndefined();
        expect(res.body).toEqual({ success: false, message: "Please use https" });
    });

    // What the login form does if its script doesn't load
    test("refuses a form sent to a page over http", async () => {
        const res = await over("http", "post", "/login").type("form").send({ password: "x" });

        expect(res.status).toBe(403);
    });

    // The API answers other programs, which send a token with a GET too
    test("refuses a GET to the API over http", async () => {
        const res = await over("http", "get", "/api/cart");

        expect(res.status).toBe(403);
    });

    // Load balancers ask the app directly, without encryption
    test.each(["/health/live", "/api/health"])("%s works over http", async (path) => {
        expect((await request(app).get(path)).status).toBe(200);
    });
});

test("in development, http works", async () => {
    const app = loadApp({ NODE_ENV: "development", LOG_LEVEL: "silent" });

    expect((await request(app).get("/login")).status).toBe(200);
});
