
// /health/live and /health/ready. The tests run in order: the first ones
// run before this file connects to the database, so readiness sees a real
// "disconnected" state rather than a mocked one.

const request = require("supertest");

const app = require("../app");
const { connectTestDB, disconnectTestDB } = require("./helpers/db");

afterEach(() => app.set("shuttingDown", false));
afterAll(disconnectTestDB);

describe("GET /health/live", () => {
    test("answers 200 whenever the process is up, even without a database", async () => {
        const res = await request(app).get("/health/live");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, message: "Alive" });
    });

    test("is never cached", async () => {
        const res = await request(app).get("/health/live");

        expect(res.headers["cache-control"]).toBe("no-store");
    });
});

describe("GET /health/ready", () => {
    test("answers 503 before the database is connected", async () => {
        const res = await request(app).get("/health/ready");

        expect(res.status).toBe(503);
        expect(res.body).toEqual({
            success: false,
            message: "Database not connected",
            data: { database: "disconnected" }
        });
        expect(res.headers["cache-control"]).toBe("no-store");
    });

    test("answers 200 once the database is connected", async () => {
        await connectTestDB();

        const res = await request(app).get("/health/ready");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            success: true,
            message: "Ready",
            data: { database: "connected" }
        });
    });

    test("answers 503 while shutting down, even with the database up", async () => {
        app.set("shuttingDown", true);

        const res = await request(app).get("/health/ready");

        expect(res.status).toBe(503);
        expect(res.body.message).toBe("Shutting down");
        expect(res.body.data).toEqual({ database: "connected" });
    });
});

describe("while shutting down", () => {
    // Supertest asks for Connection: close by default, so ask for keep-alive
    // as a browser does, and check the normal case first
    test("responses ask the client to close the connection", async () => {
        const normal = await request(app).get("/health/live").set("Connection", "keep-alive");
        expect(normal.headers.connection).toBe("keep-alive");

        app.set("shuttingDown", true);
        const res = await request(app).get("/health/live").set("Connection", "keep-alive");

        expect(res.headers.connection).toBe("close");
    });

    test("liveness still answers 200: the process is fine, just leaving", async () => {
        app.set("shuttingDown", true);

        expect((await request(app).get("/health/live")).status).toBe(200);
    });
});

test("health checks aren't rate limited", async () => {
    const live = await request(app).get("/health/live");
    const ready = await request(app).get("/health/ready");

    expect(live.headers["ratelimit-policy"]).toBeUndefined();
    expect(ready.headers["ratelimit-policy"]).toBeUndefined();
});
