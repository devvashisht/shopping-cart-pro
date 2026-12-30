// The login token travels in an httpOnly cookie, which page scripts can't
// read. API clients may still send it in the Authorization header.

const request = require("supertest");
const jwt = require("jsonwebtoken");

const app = require("../app");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, signToken, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// "access_token=abc; Path=/; HttpOnly" -> { value: "abc", attributes: [...] }
function accessCookie(res) {
    const header = (res.headers["set-cookie"] || []).find((c) => c.startsWith("access_token="));
    if (!header) return null;

    const [pair, ...attributes] = header.split("; ");
    return { value: pair.slice("access_token=".length), attributes };
}

const expiryOf = (cookie) =>
    Date.parse(cookie.attributes.find((a) => a.startsWith("Expires=")).slice("Expires=".length));

async function login() {
    const { user } = await createUser();
    const res = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: PASSWORD });

    return { user, res };
}

const profile = () => request(app).get("/api/users/profile");

describe("login", () => {
    test("puts the token in a cookie scripts can't read and other sites can't send", async () => {
        const { user, res } = await login();
        const cookie = accessCookie(res);

        expect(res.status).toBe(200);
        expect(jwt.verify(cookie.value, process.env.JWT_SECRET).sub).toBe(user._id.toString());
        expect(cookie.attributes).toEqual(
            expect.arrayContaining(["HttpOnly", "SameSite=Strict", "Path=/"])
        );
    });

    test("keeps the token out of the response body, where scripts could read it", async () => {
        const { res } = await login();

        expect(res.body.user).toBeDefined();
        expect(res.body.token).toBeUndefined();
        expect(res.text).not.toContain(accessCookie(res).value);
    });

    test("the cookie expires together with the token", async () => {
        const { res } = await login();
        const cookie = accessCookie(res);

        expect(expiryOf(cookie)).toBe(jwt.decode(cookie.value).exp * 1000);
    });

    test("a failed login sets no cookie", async () => {
        const { user } = await createUser();
        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: user.email, password: "wrong-password" });

        expect(res.status).toBe(401);
        expect(accessCookie(res)).toBeNull();
    });
});

describe("requests with the cookie", () => {
    test("are authenticated, among other cookies too", async () => {
        const { user, res } = await login();

        const me = await profile().set(
            "Cookie",
            `theme=dark; access_token=${accessCookie(res).value}; lang=en`
        );

        expect(me.status).toBe(200);
        expect(me.body.user._id).toBe(user._id.toString());
    });

    test.each([
        ["garbage", () => "not-a-token"],
        ["an expired token", (id) => signToken(id, { expiresIn: -10 })],
        ["a token signed with another secret", (id) => signToken(id, { secret: "wrong" })]
    ])("are refused for %s", async (_, makeToken) => {
        const { user } = await createUser();
        const res = await profile().set("Cookie", `access_token=${makeToken(user._id)}`);

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Invalid or expired token");
    });

    // An API client that names a user must get that user, or an error, never
    // whoever happens to be in the cookie
    test("the Authorization header wins over the cookie", async () => {
        const inCookie = await createUser();
        const inHeader = await createUser();
        const cookie = `access_token=${inCookie.token}`;

        const both = await profile()
            .set("Cookie", cookie)
            .set("Authorization", `Bearer ${inHeader.token}`);
        const badHeader = await profile().set("Cookie", cookie).set("Authorization", "Bearer nope");

        expect(both.body.user._id).toBe(inHeader.user._id.toString());
        expect(badHeader.status).toBe(401);
    });
});

describe("POST /api/auth/logout", () => {
    test("deletes the cookie, with the same attributes it was set with", async () => {
        const { res } = await login();
        const out = await request(app)
            .post("/api/auth/logout")
            .set("Cookie", `access_token=${accessCookie(res).value}`);
        const cookie = accessCookie(out);

        expect(out.status).toBe(200);
        expect(out.body).toEqual({ success: true, message: "Logged out" });
        expect(cookie.value).toBe("");
        expect(expiryOf(cookie)).toBeLessThan(Date.now());
        expect(cookie.attributes).toEqual(
            expect.arrayContaining(["HttpOnly", "SameSite=Strict", "Path=/"])
        );
    });

    test("works without a login, so an expired session can always be cleaned up", async () => {
        const res = await request(app).post("/api/auth/logout");

        expect(res.status).toBe(200);
    });
});

describe("Secure (sent over HTTPS only)", () => {
    const env = process.env;

    afterEach(() => {
        process.env = env;
    });

    test.each([
        ["production", true],
        ["development", false]
    ])("in %s: %p", (NODE_ENV, secure) => {
        const res = { cookie: jest.fn() };

        process.env = {
            ...env,
            NODE_ENV,
            // Production doesn't start without these
            APP_URL: "https://shop.example.com",
            SMTP_URL: "smtps://smtp.example.com",
            MAIL_FROM: "shop@example.com",
            TRUST_PROXY: "1"
        };
        jest.isolateModules(() => {
            require("../utils/authCookie").setAuthCookie(res, signToken("abc"));
        });

        expect(res.cookie).toHaveBeenCalledWith(
            "access_token",
            expect.any(String),
            expect.objectContaining({ secure, httpOnly: true })
        );
    });
});
