// Confirming that an email address belongs to the person who registered it.
// The emails are saved as files (tests/helpers/mail.js reads them).

const request = require("supertest");

const app = require("../app");
const AuditEvent = require("../models/AuditEvent");
const EmailToken = require("../models/EmailToken");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");
const { readMails, clearMails, breakMail } = require("./helpers/mail");

beforeAll(connectTestDB);
afterEach(async () => {
    await clearMails();
    await clearTestDB();
});
afterAll(disconnectTestDB);

const MINUTE = 60 * 1000;
const EMAIL = "asha@example.com";

const register = (body = {}) =>
    request(app)
        .post("/api/auth/register")
        .send({ name: "Asha", email: EMAIL, password: PASSWORD, ...body });

const login = () => request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });

const verify = (token) => request(app).post("/api/auth/verify-email").send({ token });

const resend = (token) =>
    request(app).post("/api/auth/verify-email/resend").set("Authorization", `Bearer ${token}`);

const tokenIn = (mail) => mail.match(/\/verify-email#token=([\w-]+)/)[1];

const verifiedAt = async () => (await User.findOne({ email: EMAIL })).emailVerifiedAt;

// Registers and returns the token from the email
async function registerAndGetToken() {
    expect((await register()).status).toBe(201);
    return tokenIn((await readMails())[0]);
}

describe("registering", () => {
    test("sends one email with a link to this shop", async () => {
        await register();

        const mails = await readMails();

        expect(mails).toHaveLength(1);
        expect(mails[0]).toContain(`To: ${EMAIL}\n`);
        expect(mails[0]).toMatch(/^http:\/\/localhost:3000\/verify-email#token=[\w-]{43}$/m);
    });

    // Otherwise an attacker registers a victim's address with their own Host
    // header, and our email leads the victim to the attacker's site
    test("the link doesn't come from the request's Host header", async () => {
        await register().set("Host", "evil.example");

        expect((await readMails())[0]).not.toContain("evil.example");
    });

    // Otherwise our shop would send strangers any text an attacker likes
    test("nothing the user typed is in the message", async () => {
        await register({ name: "You won! Visit evil.example" });

        expect((await readMails())[0]).not.toContain("evil.example");
    });

    test("still works when the email can't be sent, and it can be sent again at once", async () => {
        const repair = await breakMail();
        expect((await register()).status).toBe(201);
        await repair();

        const { user, token } = await loggedIn();
        expect(user.emailVerified).toBe(false);
        expect((await resend(token)).status).toBe(200);
        expect(await readMails()).toHaveLength(1);
    });

    test("an address that is already registered gets no email", async () => {
        await createUser({ email: EMAIL });

        expect((await register()).status).toBe(409);
        expect(await readMails()).toHaveLength(0);
    });
});

// Logs in for real, and returns the user and the access token
async function loggedIn() {
    const res = await login();
    const cookie = res.headers["set-cookie"].find((c) => c.startsWith("access_token="));

    return { user: res.body.user, token: cookie.split(";")[0].slice("access_token=".length) };
}

describe("POST /api/auth/verify-email", () => {
    test("confirms the address, without a login", async () => {
        const token = await registerAndGetToken();
        expect(await verifiedAt()).toBeUndefined();

        const res = await verify(token);

        expect(res.status).toBe(200);
        const user = await User.findOne({ email: EMAIL });
        expect(res.body.user).toEqual({ id: user._id.toString() });
        expect(Date.now() - user.emailVerifiedAt).toBeLessThan(MINUTE);
        expect((await loggedIn()).user.emailVerified).toBe(true);
    });

    test("works once, even for two requests at the same moment", async () => {
        const token = await registerAndGetToken();

        const results = await Promise.all([verify(token), verify(token)]);

        expect(results.map((res) => res.status).sort()).toEqual([200, 400]);
        expect((await verify(token)).status).toBe(400);
        expect(await AuditEvent.countDocuments({ action: "email_verified" })).toBe(1);
    });

    test("refuses a link older than 24 hours", async () => {
        const token = await registerAndGetToken();
        const { expiresAt } = await EmailToken.findOne();
        expect(Math.round((expiresAt - Date.now()) / MINUTE)).toBe(24 * 60);

        await EmailToken.updateMany({}, { expiresAt: new Date(Date.now() - 1) });

        expect((await verify(token)).status).toBe(400);
        expect(await verifiedAt()).toBeUndefined();
    });

    test("refuses a token that nobody was sent", async () => {
        await registerAndGetToken();

        const res = await verify("x".repeat(43));

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/invalid, expired or already used/);
        expect(await verifiedAt()).toBeUndefined();
    });

    test("refuses a request without a token", async () => {
        expect((await verify(undefined)).status).toBe(400);
    });

    // Some mail programs open every link in a message to check it
    test("opening the link confirms nothing", async () => {
        await registerAndGetToken();

        expect((await request(app).get("/verify-email")).status).toBe(200);

        expect(await verifiedAt()).toBeUndefined();
        expect(await EmailToken.countDocuments()).toBe(1);
    });

    test("the other links for this user stop working", async () => {
        const first = await registerAndGetToken();
        const { token } = await loggedIn();
        await User.updateOne({}, { verificationSentAt: new Date(Date.now() - 5 * MINUTE) });
        await resend(token);
        const second = tokenIn((await readMails())[1]);

        // The first still works: people often open the older email
        expect((await verify(first)).status).toBe(200);
        expect((await verify(second)).status).toBe(400);
    });

    test("the database holds only a hash of the token", async () => {
        const token = await registerAndGetToken();

        const saved = JSON.stringify(await EmailToken.find().lean());

        expect(saved).not.toContain(token);
    });

    test("old tokens are deleted by MongoDB", async () => {
        expect(await EmailToken.collection.indexes()).toContainEqual(
            expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 })
        );
    });
});

describe("a user who hasn't confirmed yet", () => {
    test("can log in, and the login says so", async () => {
        await register();

        const res = await login();

        expect(res.status).toBe(200);
        expect(res.body.user.emailVerified).toBe(false);
    });

    // Users from before this feature have no emailVerifiedAt either
    test("can use the cart", async () => {
        const { token } = await createUser();

        const res = await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
    });
});

describe("POST /api/auth/verify-email/resend", () => {
    test("sends a new link, at most every 5 minutes", async () => {
        const { user, token } = await createUser();

        expect((await resend(token)).status).toBe(200);
        const tooSoon = await resend(token);
        expect(tooSoon.status).toBe(429);
        expect(await readMails()).toHaveLength(1);

        await User.updateOne(
            { _id: user._id },
            { verificationSentAt: new Date(Date.now() - 5 * MINUTE) }
        );
        expect((await resend(token)).status).toBe(200);
        expect(await readMails()).toHaveLength(2);
    });

    // Or a script could flood someone else's inbox
    test("10 requests at the same moment send one email", async () => {
        const { token } = await createUser();

        const results = await Promise.all(Array.from({ length: 10 }, () => resend(token)));

        expect(results.filter((res) => res.status === 200)).toHaveLength(1);
        expect(await readMails()).toHaveLength(1);
    });

    test("right after registering is too soon as well", async () => {
        await register();

        expect((await resend((await loggedIn()).token)).status).toBe(429);
    });

    test("sends nothing when the address is confirmed already", async () => {
        const { token } = await createUser({ emailVerifiedAt: new Date() });

        const res = await resend(token);

        expect(res.status).toBe(200);
        expect(res.body.user.emailVerified).toBe(true);
        expect(await readMails()).toHaveLength(0);
    });

    test("says so when the email can't be sent, and allows another try", async () => {
        const { token } = await createUser();
        const repair = await breakMail();

        expect((await resend(token)).status).toBe(503);
        await repair();

        expect((await resend(token)).status).toBe(200);
    });

    test("needs a login", async () => {
        expect((await request(app).post("/api/auth/verify-email/resend")).status).toBe(401);
    });
});
