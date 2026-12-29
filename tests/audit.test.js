// The audit log: a record in the database of sensitive actions, who did them,
// when, and from where. It must never hold a password or a token, and a
// problem with it must never stop a user from logging in or out.

const request = require("supertest");

const app = require("../app");
const AuditEvent = require("../models/AuditEvent");
const Session = require("../models/Session");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(async () => {
    jest.restoreAllMocks();
    await clearTestDB();
});
afterAll(disconnectTestDB);

const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);

// What was recorded, oldest first, as [action, user ID]
async function recorded() {
    const events = await AuditEvent.find().sort({ _id: 1 }).lean();

    return events.map(({ action, user }) => [action, user?.toString()]);
}

const cookiesOf = (res) => res.headers["set-cookie"].map((c) => c.split(";")[0]);

// Logs in as a browser does, then forgets the login's own event
async function login(user) {
    const res = await post("login", { email: user.email, password: PASSWORD });
    await AuditEvent.deleteMany({});

    return cookiesOf(res);
}

describe("what is recorded", () => {
    test("a registration", async () => {
        await post("register", { name: "Asha", email: "asha@example.com", password: PASSWORD });

        const { id } = await User.findOne({ email: "asha@example.com" });
        expect(await recorded()).toEqual([["register", id]]);
    });

    test("a login, with the time, the address and the request's ID", async () => {
        const { user } = await createUser();
        const before = Date.now();

        const res = await post("login", { email: user.email, password: PASSWORD });

        const [event] = await AuditEvent.find().lean();
        expect(event).toMatchObject({
            action: "login",
            user: user._id,
            ip: expect.stringContaining("127.0.0.1"),
            requestId: res.headers["x-request-id"]
        });
        expect(event.createdAt.getTime()).toBeGreaterThanOrEqual(before);
    });

    test("a wrong password, with the account it was tried on", async () => {
        const { user } = await createUser();

        await post("login", { email: user.email, password: "wrong password" });

        expect(await recorded()).toEqual([["login_failed", user.id]]);
    });

    test("a login with an unknown email, without a user", async () => {
        await post("login", { email: "nobody@example.com", password: PASSWORD });

        expect(await recorded()).toEqual([["login_failed", undefined]]);
    });

    test("a logout, once, although the browser sends both tokens", async () => {
        const { user } = await createUser();
        const cookies = await login(user);

        await post("logout").set("Cookie", cookies.join("; "));

        expect(await recorded()).toEqual([["logout", user.id]]);
    });

    test("a logout with only an Authorization header", async () => {
        const { user, token } = await createUser();

        await post("logout").set("Authorization", `Bearer ${token}`);

        expect(await recorded()).toEqual([["logout", user.id]]);
    });

    test("a logout on all devices", async () => {
        const { user, token } = await createUser();

        await post("logout-all").set("Authorization", `Bearer ${token}`);

        expect(await recorded()).toEqual([["logout_all", user.id]]);
    });

    test("a used refresh token that comes back", async () => {
        const { user } = await createUser();
        const [, refreshCookie] = await login(user);
        await post("refresh").set("Cookie", refreshCookie);
        await Session.collection.updateMany({}, { $set: { rotatedAt: new Date(0) } });

        await post("refresh").set("Cookie", refreshCookie);

        expect(await recorded()).toEqual([["token_reuse", user.id]]);
    });
});

describe("what isn't recorded", () => {
    test("requests that did nothing", async () => {
        const { user } = await createUser();
        const existing = { name: "Copy", email: user.email, password: PASSWORD };

        expect((await post("register", existing)).status).toBe(409);
        expect((await post("login", {})).status).toBe(400);
        expect((await post("logout")).status).toBe(200);
        expect((await post("logout-all")).status).toBe(401);
        expect((await post("refresh")).status).toBe(401);

        expect(await recorded()).toEqual([]);
    });

    test("a normal renewal of the login", async () => {
        const { user } = await createUser();
        const [, refreshCookie] = await login(user);

        expect((await post("refresh").set("Cookie", refreshCookie)).status).toBe(200);

        expect(await recorded()).toEqual([]);
    });

    // People type their password into the email field by mistake
    test("passwords, tokens, or whatever was typed as the email", async () => {
        const { user } = await createUser();
        await post("login", { email: "my-secret-password", password: "another-secret" });
        const res = await post("login", { email: user.email, password: PASSWORD });
        const cookies = cookiesOf(res);
        await post("logout").set("Cookie", cookies.join("; "));

        const events = await AuditEvent.find().lean();

        expect(events).toHaveLength(3);
        const text = JSON.stringify(events);
        const tokens = cookies.map((c) => c.split("=")[1]);
        for (const secret of ["my-secret-password", "another-secret", PASSWORD, ...tokens]) {
            expect(text).not.toContain(secret);
        }
    });
});

test("a problem with the audit log doesn't stop a login", async () => {
    const { user } = await createUser();
    jest.spyOn(AuditEvent, "create").mockRejectedValueOnce(new Error("disk full"));

    const res = await post("login", { email: user.email, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(AuditEvent.create).toHaveBeenCalledTimes(1);
});

// IP addresses are personal data, so they aren't kept forever
test("events are deleted after 90 days", async () => {
    const indexes = await AuditEvent.collection.indexes();
    const ttl = indexes.find((index) => index.expireAfterSeconds !== undefined);

    expect(ttl).toMatchObject({ key: { createdAt: 1 }, expireAfterSeconds: 90 * 24 * 60 * 60 });
});
