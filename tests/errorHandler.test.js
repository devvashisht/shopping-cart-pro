// Requests that fail before any route runs (unreadable body, bad URL) are the
// client's mistake: 4xx, not 500. And their body must never reach the logs.

const express = require("express");
const request = require("supertest");

const app = require("../app");
const errorHandler = require("../middleware/errorHandler");
const { createLogger } = require("../utils/logger");
const { createRequestLogger } = require("../middleware/requestLogger");

const postJson = (target, text) =>
    request(target).post("/api/auth/login").set("Content-Type", "application/json").send(text);

describe("client mistakes", () => {
    test("malformed JSON is a 400", async () => {
        const res = await postJson(app, '{"email": oops}');

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ success: false, message: "Request body is not valid JSON" });
    });

    test("a body over 100 KB is a 413", async () => {
        const res = await postJson(app, JSON.stringify({ email: "a".repeat(200 * 1024) }));

        expect(res.status).toBe(413);
        expect(res.body).toEqual({ success: false, message: "Request body is too large" });
    });

    test("a badly encoded URL is a 400", async () => {
        const res = await request(app).get("/api/products/%zz");

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ success: false, message: "Bad Request" });
    });

    test("an unsupported charset is a 415", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .set("Content-Type", "application/json; charset=latin1")
            .send("{}");

        expect(res.status).toBe(415);
    });
});

describe("logging", () => {
    function appWithLog() {
        const lines = [];
        const logger = createLogger({ level: "info" }, { write: (line) => lines.push(line) });
        const testApp = express();
        testApp.use(createRequestLogger(logger));
        testApp.use(express.json());
        testApp.get("/bug", () => {
            throw new Error("database exploded");
        });
        // A status copied from a failed upstream call is not the client's fault
        testApp.get("/upstream", () => {
            throw Object.assign(new Error("payment API said 404"), { status: 404 });
        });
        testApp.use(errorHandler);
        return { testApp, log: () => lines.join("") };
    }

    test("the body of a malformed request is not logged", async () => {
        const { testApp, log } = appWithLog();

        await postJson(testApp, '{"password":"hunter2-secret",}');

        expect(log()).toContain("entity.parse.failed");
        expect(log()).not.toContain("hunter2-secret");
    });

    test.each(["/bug", "/upstream"])("%s is still a 500, logged in full", async (url) => {
        const { testApp, log } = appWithLog();

        const res = await request(testApp).get(url);

        expect(res.status).toBe(500);
        expect(res.body).toEqual({ success: false, message: "Internal server error" });
        expect(log()).toContain("Unhandled error");
        expect(log()).toContain('"stack"');
    });
});
