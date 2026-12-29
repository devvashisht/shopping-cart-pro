// Rate limits. The full suite runs with high limits (tests/setupEnv.js) so
// other tests aren't throttled; these tests build limiters with tiny limits
// around the real auth routes.

const express = require("express");
const request = require("supertest");

const app = require("../app");
const authRoutes = require("../routes/authRoutes");
const { createApiLimiter, createAuthLimiter } = require("../middleware/rateLimit");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

function authApp({ limit, trustProxy = 0 }) {
    const testApp = express();
    testApp.set("trust proxy", trustProxy);
    testApp.use(express.json());
    testApp.use("/api/auth", createAuthLimiter({ limit }), authRoutes);
    return testApp;
}

function login(testApp, email, password, forwardedFor) {
    const req = request(testApp).post("/api/auth/login").send({ email, password });
    return forwardedFor ? req.set("X-Forwarded-For", forwardedFor) : req;
}

describe("auth limiter", () => {
    let user;

    beforeEach(async () => {
        ({ user } = await createUser());
    });

    test("blocks with 429 after too many failed logins, even with the right password", async () => {
        const testApp = authApp({ limit: 3 });

        for (let i = 0; i < 3; i++) {
            expect((await login(testApp, user.email, "wrong-password")).status).toBe(401);
        }

        const res = await login(testApp, user.email, PASSWORD);

        expect(res.status).toBe(429);
        expect(res.body).toEqual({
            success: false,
            message: "Too many attempts. Please try again later."
        });
        // Tells the client how many seconds to wait
        expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    });

    test("doesn't count successful logins", async () => {
        const testApp = authApp({ limit: 3 });

        for (let i = 0; i < 6; i++) {
            expect((await login(testApp, user.email, PASSWORD)).status).toBe(200);
        }
    });

    test("counts failed registrations too", async () => {
        const testApp = authApp({ limit: 2 });
        const register = () => request(testApp).post("/api/auth/register").send({});

        expect((await register()).status).toBe(400);
        expect((await register()).status).toBe(400);
        expect((await register()).status).toBe(429);
    });

    // Everyone in an office shares one IP: a colleague's wrong passwords must
    // not log the others out when their access token needs renewing. Refresh
    // tokens are too long to guess, so they need no login limit.
    test("doesn't count or block refreshes", async () => {
        const testApp = authApp({ limit: 2 });
        const refresh = () => request(testApp).post("/api/auth/refresh");

        for (let i = 0; i < 3; i++) {
            expect((await refresh()).status).toBe(401);
        }

        expect((await login(testApp, user.email, "wrong")).status).toBe(401);
        expect((await login(testApp, user.email, "wrong")).status).toBe(401);
        expect((await login(testApp, user.email, "wrong")).status).toBe(429);
        expect((await refresh()).status).toBe(401);
    });

    // Their tokens can't be guessed either, and an old link isn't an attack.
    // Whoever typed too many wrong passwords needs /forgot-password the most.
    test.each(["/verify-email", "/verify-email/resend", "/forgot-password", "/reset-password"])(
        "doesn't count or block %s",
        async (path) => {
            const testApp = authApp({ limit: 1 });
            const send = () => request(testApp).post(`/api/auth${path}`).send({});

            const first = (await send()).status;
            expect([400, 401]).toContain(first);
            expect((await send()).status).toBe(first);
            expect((await login(testApp, user.email, "wrong")).status).toBe(401);
            expect((await login(testApp, user.email, "wrong")).status).toBe(429);
            expect((await send()).status).toBe(first);
        }
    );

    // The page sends it with an expired access token first, and gets a 401
    test("doesn't count or block logging out on all devices", async () => {
        const testApp = authApp({ limit: 1 });
        const logoutAll = () => request(testApp).post("/api/auth/logout-all");

        expect((await logoutAll()).status).toBe(401);
        expect((await logoutAll()).status).toBe(401);
        expect((await login(testApp, user.email, PASSWORD)).status).toBe(200);
    });

    test("without a trusted proxy, a fake X-Forwarded-For can't buy a fresh limit", async () => {
        const testApp = authApp({ limit: 2 });

        await login(testApp, user.email, "wrong", "1.1.1.1");
        await login(testApp, user.email, "wrong", "2.2.2.2");

        expect((await login(testApp, user.email, "wrong", "3.3.3.3")).status).toBe(429);
    });

    test("behind one trusted proxy, each client IP gets its own limit", async () => {
        const testApp = authApp({ limit: 2, trustProxy: 1 });

        await login(testApp, user.email, "wrong", "1.1.1.1");
        await login(testApp, user.email, "wrong", "1.1.1.1");
        expect((await login(testApp, user.email, "wrong", "1.1.1.1")).status).toBe(429);

        // Another user behind the same proxy isn't locked out
        expect((await login(testApp, user.email, "wrong", "2.2.2.2")).status).toBe(401);
    });
});

describe("API limiter", () => {
    test("counts every request, successful or not", async () => {
        const testApp = express();
        testApp.use("/api", createApiLimiter({ limit: 2 }));
        testApp.get("/api/ping", (req, res) => res.json({ success: true }));

        expect((await request(testApp).get("/api/ping")).status).toBe(200);
        expect((await request(testApp).get("/api/ping")).status).toBe(200);
        expect((await request(testApp).get("/api/ping")).status).toBe(429);
    });
});

describe("limits in the real app", () => {
    // RateLimit-Policy (IETF draft 8) lists each limit that applies:
    // "<name>"; q=<limit>; w=<window in seconds>
    test("auth routes count toward both the API and the auth limit", async () => {
        const res = await request(app).post("/api/auth/login").send({});

        expect(res.headers["ratelimit-policy"]).toMatch(/"api"; q=\d+; w=900/);
        expect(res.headers["ratelimit-policy"]).toMatch(/"auth"; q=\d+; w=900/);
    });

    test("other API routes have only the general limit", async () => {
        const res = await request(app).get("/api/products");

        expect(res.headers["ratelimit-policy"]).toMatch(/"api"; q=\d+; w=900/);
        expect(res.headers["ratelimit-policy"]).not.toContain("auth");
    });

    test("the health check isn't limited", async () => {
        const res = await request(app).get("/api/health");

        expect(res.headers["ratelimit-policy"]).toBeUndefined();
    });

    test("pages and static files aren't limited", async () => {
        const page = await request(app).get("/login");
        const script = await request(app).get("/js/session.js");

        expect(page.headers["ratelimit-policy"]).toBeUndefined();
        expect(script.headers["ratelimit-policy"]).toBeUndefined();
    });
});
