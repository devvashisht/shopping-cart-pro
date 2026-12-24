// A login is a session in the database plus two cookies: a short-lived
// access token for every request, and a refresh token that gets a new pair.
// Each refresh token works once. If an old one comes back, someone has a
// copy, and the whole session ends.

const request = require("supertest");
const jwt = require("jsonwebtoken");

const app = require("../app");
const User = require("../models/User");
const Session = require("../models/Session");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// { access_token: { value, attributes, expires }, refresh_token: ... }
function cookiesOf(res) {
    return Object.fromEntries(
        (res.headers["set-cookie"] || []).map((header) => {
            const [pair, ...attributes] = header.split("; ");
            const [name, value] = pair.split("=");
            const expires = attributes.find((a) => a.startsWith("Expires="));

            return [name, { value, attributes, expires: Date.parse(expires?.slice(8)) }];
        })
    );
}

async function login() {
    const { user } = await createUser();
    // createUser's own session would be in the way when counting them
    await Session.deleteMany({ user: user._id });
    const res = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: PASSWORD });

    return { user, res, refreshToken: cookiesOf(res).refresh_token?.value };
}

function refresh(token) {
    const req = request(app).post("/api/auth/refresh");
    return token === undefined ? req : req.set("Cookie", `refresh_token=${token}`);
}

const profile = (accessToken) =>
    request(app).get("/api/users/profile").set("Cookie", `access_token=${accessToken}`);

// Tests can't wait for the clock, so they move the last refresh into the past
const lastRefreshWas = (ms) =>
    Session.collection.updateMany({}, { $set: { rotatedAt: new Date(Date.now() - ms) } });

function expectLoggedOut(res) {
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
        success: false,
        message: "Your session has ended. Please log in again."
    });
    // The browser is told to drop both cookies
    expect(cookiesOf(res).access_token.value).toBe("");
    expect(cookiesOf(res).refresh_token.value).toBe("");
}

describe("login", () => {
    test("sets a refresh cookie that is sent only to /api/auth", async () => {
        const { res } = await login();
        const cookie = cookiesOf(res).refresh_token;

        expect(cookie.attributes).toEqual(
            expect.arrayContaining(["HttpOnly", "SameSite=Strict", "Path=/api/auth"])
        );
        // 7 days, give or take the time this test takes
        expect(Math.abs(cookie.expires - Date.now() - 7 * DAY)).toBeLessThan(MINUTE);
        expect(res.text).not.toContain(cookie.value);
    });

    // Someone who reads the database must not be able to log in with it
    test("stores the session without the token itself", async () => {
        const { user, refreshToken } = await login();
        const [session, ...others] = await Session.find().lean();
        const secret = refreshToken.split(".")[1];

        expect(others).toEqual([]);
        expect(session.user).toEqual(user._id);
        // 32 random bytes: too long to guess
        expect(Buffer.from(secret, "base64url")).toHaveLength(32);
        expect(JSON.stringify(session)).not.toContain(secret);
    });
});

describe("POST /api/auth/refresh", () => {
    test("gives a new access token and a new refresh token", async () => {
        const { user, refreshToken } = await login();

        const res = await refresh(refreshToken);
        const cookies = cookiesOf(res);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, message: "Login renewed" });
        expect(cookies.refresh_token.value).not.toBe(refreshToken);
        expect(jwt.decode(cookies.access_token.value).sub).toBe(user._id.toString());
        expect((await profile(cookies.access_token.value)).status).toBe(200);
    });

    test("works again and again, each time with the newest token", async () => {
        let { refreshToken } = await login();

        for (let i = 0; i < 3; i++) {
            const res = await refresh(refreshToken);
            expect(res.status).toBe(200);
            refreshToken = cookiesOf(res).refresh_token.value;
        }

        expect(await Session.countDocuments()).toBe(1);
    });

    // Otherwise a stolen token could be renewed for ever
    test("doesn't extend the login: it ends 7 days after the password was typed", async () => {
        const { res, refreshToken } = await login();

        const renewed = await refresh(refreshToken);

        expect(cookiesOf(renewed).refresh_token.expires).toBe(cookiesOf(res).refresh_token.expires);
    });

    test("an old refresh token ends the session, for the thief and the user", async () => {
        const { refreshToken: stolen } = await login();
        const current = cookiesOf(await refresh(stolen)).refresh_token.value;
        await lastRefreshWas(11 * 1000);

        expectLoggedOut(await refresh(stolen));
        expectLoggedOut(await refresh(current));
        expect(await Session.countDocuments()).toBe(0);
    });

    test("a token older than the previous one ends the session at once", async () => {
        const { refreshToken: first } = await login();
        const second = cookiesOf(await refresh(first)).refresh_token.value;
        await refresh(second);

        expectLoggedOut(await refresh(first));
        expect(await Session.countDocuments()).toBe(0);
    });

    // Tabs share their cookies, so they send the same token when both notice
    // at the same moment that the access token has expired
    test("tabs refreshing at the same moment all stay logged in", async () => {
        const { refreshToken } = await login();

        const answers = await Promise.all(Array.from({ length: 5 }, () => refresh(refreshToken)));

        for (const res of answers) {
            expect(res.status).toBe(200);
            expect((await profile(cookiesOf(res).access_token.value)).status).toBe(200);
        }

        // Only one tab gets the next refresh token, so they can't overwrite
        // each other's, and that one works
        const next = answers.map((res) => cookiesOf(res).refresh_token).filter(Boolean);
        expect(next).toHaveLength(1);
        expect((await refresh(next[0].value)).status).toBe(200);
    });

    test("one user's stolen token doesn't end anyone else's session", async () => {
        const victim = await login();
        const other = await login();
        await refresh(victim.refreshToken);
        await lastRefreshWas(11 * 1000);

        expectLoggedOut(await refresh(victim.refreshToken));

        expect((await refresh(other.refreshToken)).status).toBe(200);
    });

    test.each([
        ["no token", () => undefined],
        ["an empty token", () => ""],
        ["garbage", () => "garbage"],
        ["a made-up token", () => `${"a".repeat(36)}.${"b".repeat(43)}`],
        ["an access token", (res) => cookiesOf(res).access_token.value]
    ])("refuses %s and leaves real sessions alone", async (_, makeToken) => {
        const { res } = await login();

        expectLoggedOut(await refresh(makeToken(res)));
        expect(await Session.countDocuments()).toBe(1);
    });

    // MongoDB deletes expired documents about once a minute, not on the dot
    test("refuses an expired session that is still in the database", async () => {
        const { refreshToken } = await login();
        await Session.collection.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });

        expectLoggedOut(await refresh(refreshToken));
    });

    test("refuses a deleted user and removes the session", async () => {
        const { user, refreshToken } = await login();
        await User.deleteOne({ _id: user._id });

        expectLoggedOut(await refresh(refreshToken));
        expect(await Session.countDocuments()).toBe(0);
    });
});

describe("sessions in the database", () => {
    test("are deleted by MongoDB when they expire", async () => {
        const indexes = await Session.collection.indexes();

        expect(indexes).toContainEqual(
            expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 })
        );
    });
});

describe("POST /api/auth/logout", () => {
    // Without this, a copied refresh token would work for up to 7 more days
    test("ends the session, so its refresh token stops working", async () => {
        const { refreshToken } = await login();

        const out = await request(app)
            .post("/api/auth/logout")
            .set("Cookie", `refresh_token=${refreshToken}`);

        expect(out.status).toBe(200);
        expect(cookiesOf(out).refresh_token.value).toBe("");
        expect(cookiesOf(out).refresh_token.attributes).toContain("Path=/api/auth");
        expectLoggedOut(await refresh(refreshToken));
    });

    test("ends only this session, not the user's other devices", async () => {
        const { user, refreshToken: phone } = await login();
        const laptop = cookiesOf(
            await request(app)
                .post("/api/auth/login")
                .send({ email: user.email, password: PASSWORD })
        ).refresh_token.value;

        await request(app).post("/api/auth/logout").set("Cookie", `refresh_token=${phone}`);

        expect((await refresh(laptop)).status).toBe(200);
    });
});
