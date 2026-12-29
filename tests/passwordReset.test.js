// Getting back in after forgetting the password: asking for a link, and
// choosing a new password with it. The emails are saved as files
// (tests/helpers/mail.js reads them).

const http = require("node:http");
const bcrypt = require("bcrypt");
const request = require("supertest");
const { io: connectClient } = require("socket.io-client");

const app = require("../app");
const initSocket = require("../socket");
const AuditEvent = require("../models/AuditEvent");
const EmailToken = require("../models/EmailToken");
const Session = require("../models/Session");
const User = require("../models/User");
const { backgroundWorkDone } = require("../utils/background");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");
const { readMails, clearMails, breakMail } = require("./helpers/mail");

// Set by the test that needs a real server; closed even if that test fails
let closeServer;

beforeAll(connectTestDB);
afterEach(async () => {
    await closeServer?.();
    closeServer = undefined;
    jest.restoreAllMocks();
    await backgroundWorkDone();
    await clearMails();
    await clearTestDB();
});
afterAll(disconnectTestDB);

const MINUTE = 60 * 1000;
const NEW_PASSWORD = "a new password";

const post = (path, body) => request(app).post(`/api/auth${path}`).send(body);
const login = (email, password) => post("/login", { email, password });
const reset = (token, password = NEW_PASSWORD) => post("/reset-password", { token, password });
const profile = (token) =>
    request(app).get("/api/users/profile").set("Authorization", `Bearer ${token}`);

// The email is sent after the answer, so wait for that too
async function forgot(email) {
    const res = await post("/forgot-password", { email });
    await backgroundWorkDone();
    return res;
}

const tokenIn = (mail) => mail.match(/\/reset-password#token=([\w-]+)/)[1];

// Asks for a link and returns the token from the newest email
async function getToken(email) {
    expect((await forgot(email)).status).toBe(200);
    return tokenIn((await readMails()).at(-1));
}

const allowAnotherEmail = () =>
    User.updateMany({}, { resetSentAt: new Date(Date.now() - 5 * MINUTE) });

describe("POST /api/auth/forgot-password", () => {
    test("sends one email with a link to this shop", async () => {
        const { user } = await createUser();

        expect((await forgot(user.email)).status).toBe(200);

        const mails = await readMails();
        expect(mails).toHaveLength(1);
        expect(mails[0]).toContain(`To: ${user.email}\n`);
        expect(mails[0]).toMatch(/^http:\/\/localhost:3000\/reset-password#token=[\w-]{43}$/m);
    });

    // Otherwise our email leads the victim to the attacker's site, which
    // gets the token
    test("nothing in the email comes from the Host header or the user's name", async () => {
        const { user } = await createUser({ name: "You won! Visit evil.example" });

        await post("/forgot-password", { email: user.email }).set("Host", "evil.example");
        await backgroundWorkDone();

        const mails = await readMails();
        expect(mails).toHaveLength(1);
        expect(mails[0]).not.toContain("evil.example");
    });

    test("an email nobody has gets the same answer, and no email is sent", async () => {
        const { user } = await createUser();

        const known = await forgot(user.email);
        await clearMails();
        const unknown = await forgot("nobody@example.com");

        expect(known.status).toBe(200);
        expect([unknown.status, unknown.body]).toEqual([known.status, known.body]);
        expect(await readMails()).toHaveLength(0);
    });

    // Otherwise the time until the answer tells who has an account
    test("answers without waiting for the search for the user", async () => {
        const { user } = await createUser();
        const events = [];
        let markAnswered;
        const answered = new Promise((resolve) => (markAnswered = resolve));
        // A search that ends once the answer is there, or after a second
        jest.spyOn(User, "findOneAndUpdate").mockImplementation(async () => {
            await Promise.race([answered, new Promise((resolve) => setTimeout(resolve, 1000))]);
            events.push("search ended");
            return null;
        });

        expect((await post("/forgot-password", { email: user.email })).status).toBe(200);
        events.push("answered");
        markAnswered();
        await backgroundWorkDone();

        expect(events).toEqual(["answered", "search ended"]);
    });

    test("sends at most one email every 5 minutes, without saying so", async () => {
        const { user } = await createUser();

        const first = await forgot(user.email);
        const second = await forgot(user.email);

        expect(first.status).toBe(200);
        expect(second.body).toEqual(first.body);
        expect(await readMails()).toHaveLength(1);

        await allowAnotherEmail();
        await forgot(user.email);
        expect(await readMails()).toHaveLength(2);
    });

    // Or a script could flood someone else's inbox
    test("10 requests at the same moment send one email", async () => {
        const { user } = await createUser();

        await Promise.all(Array.from({ length: 10 }, () => forgot(user.email)));

        expect(await readMails()).toHaveLength(1);
    });

    test("the same answer when the email can't be sent, and it can be asked for again", async () => {
        const { user } = await createUser();
        const repair = await breakMail();
        const failed = await forgot(user.email);
        await repair();

        const sent = await forgot(user.email);

        expect(failed.status).toBe(200);
        expect(failed.body).toEqual(sent.body);
        expect(await readMails()).toHaveLength(1);
    });

    // Anyone can ask for a link for anyone
    test("changes nothing for the user yet", async () => {
        const { user, token } = await createUser();

        await getToken(user.email);

        expect((await login(user.email, PASSWORD)).status).toBe(200);
        expect((await profile(token)).status).toBe(200);
    });

    test("the database holds only a hash of the token, for 30 minutes", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);

        const saved = await EmailToken.find().lean();

        expect(saved).toHaveLength(1);
        expect(JSON.stringify(saved)).not.toContain(token);
        expect(Math.round((saved[0].expiresAt - Date.now()) / MINUTE)).toBe(30);
    });

    test("needs an email", async () => {
        expect((await post("/forgot-password", {})).status).toBe(400);
    });
});

describe("POST /api/auth/reset-password", () => {
    test("sets the new password; the old one stops working", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);

        const res = await reset(token);

        expect(res.status).toBe(200);
        expect(res.body.user).toEqual({ id: user._id.toString() });
        // The user logs in with the new password; the link itself is no login
        expect(res.headers["set-cookie"]).toBeUndefined();
        expect((await login(user.email, PASSWORD)).status).toBe(401);
        expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    });

    test("other users aren't affected", async () => {
        const { user } = await createUser();
        const other = await createUser();

        expect((await reset(await getToken(user.email))).status).toBe(200);

        expect((await login(other.user.email, PASSWORD)).status).toBe(200);
        expect((await profile(other.token)).status).toBe(200);
    });

    test("works once, even for two requests at the same moment", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);
        const passwords = ["password one", "password two"];

        const results = await Promise.all(passwords.map((password) => reset(token, password)));

        expect(results.map((res) => res.status).sort()).toEqual([200, 400]);
        const winner = passwords[results.findIndex((res) => res.status === 200)];
        expect((await login(user.email, winner)).status).toBe(200);
        expect((await reset(token)).status).toBe(400);
        expect(await AuditEvent.countDocuments({ action: "password_reset" })).toBe(1);
    });

    test("refuses a link older than 30 minutes", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);
        await EmailToken.updateMany({}, { expiresAt: new Date(Date.now() - 1) });

        const res = await reset(token);

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/invalid, expired or already used/);
        expect((await login(user.email, PASSWORD)).status).toBe(200);
    });

    // Both kinds of token are in the same collection. The one that confirms an
    // address lasts 24 hours, and must not be able to change a password.
    test("refuses the token from the email that confirms an address", async () => {
        const email = "asha@example.com";
        await post("/register", { name: "Asha", email, password: PASSWORD });
        const verifyToken = (await readMails())[0].match(/#token=([\w-]+)/)[1];

        expect((await reset(verifyToken)).status).toBe(400);

        expect((await login(email, PASSWORD)).status).toBe(200);
        // And it still does what it is for
        expect((await post("/verify-email", { token: verifyToken })).status).toBe(200);
    });

    test("a password that breaks the rules is refused and doesn't use up the link", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);

        for (const password of ["short", "x".repeat(73), undefined]) {
            // Not with reset(): undefined would become the default password
            const res = await post("/reset-password", { token, password });
            expect(res.status).toBe(400);
        }

        expect((await reset(token)).status).toBe(200);
    });

    test("the user's other links stop working", async () => {
        const { user } = await createUser();
        const first = await getToken(user.email);
        await allowAnotherEmail();
        const second = await getToken(user.email);
        expect(second).not.toBe(first);

        // The first still works: people often open the older email
        expect((await reset(first)).status).toBe(200);
        expect((await reset(second)).status).toBe(400);
    });

    test("another link can be asked for right after", async () => {
        const { user } = await createUser();
        await reset(await getToken(user.email));

        await forgot(user.email);

        expect(await readMails()).toHaveLength(2);
    });

    // Whoever knew the old password may be logged in
    test("ends all of the user's logins", async () => {
        const { user, token } = await createUser();
        expect((await login(user.email, PASSWORD)).status).toBe(200);
        expect(await Session.countDocuments({ user: user._id })).toBe(2);

        await reset(await getToken(user.email));

        expect(await Session.countDocuments({ user: user._id })).toBe(0);
        expect((await profile(token)).status).toBe(401);
    });

    test("closes the user's live connections", async () => {
        const server = http.createServer(app);
        const io = initSocket(server);
        app.set("io", io);
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
        const { user, token } = await createUser();
        const client = connectClient(`http://127.0.0.1:${server.address().port}`, {
            auth: { token },
            transports: ["websocket"],
            reconnection: false
        });
        closeServer = async () => {
            client.close();
            app.set("io", undefined);
            await io.close();
        };

        // Sent once the socket has joined its rooms
        await new Promise((resolve, reject) => {
            client.on("cart:updated", resolve);
            client.on("connect_error", reject);
        });
        const closed = new Promise((resolve) => client.on("disconnect", resolve));

        expect((await reset(await getToken(user.email))).status).toBe(200);

        expect(await closed).toBe("io server disconnect");
    });

    // The password check takes half a second. A login that passed it just
    // before the reset could start its session just after all sessions were
    // ended, and stay.
    test("a login with the old password that is under way gets no session", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);
        const realCompare = bcrypt.compare;
        jest.spyOn(bcrypt, "compare").mockImplementationOnce(async (...args) => {
            const matches = await realCompare(...args);
            expect((await reset(token)).status).toBe(200);
            return matches;
        });

        const res = await login(user.email, PASSWORD);

        expect(res.status).toBe(401);
        expect(res.headers["set-cookie"]).toBeUndefined();
        expect(await Session.countDocuments({ user: user._id })).toBe(0);
    });

    test("lifts a lockout", async () => {
        const { user } = await createUser();
        for (let i = 0; i < 10; i++) {
            await login(user.email, "wrong password");
        }
        expect((await login(user.email, PASSWORD)).status).toBe(429);

        await reset(await getToken(user.email));

        expect((await login(user.email, NEW_PASSWORD)).status).toBe(200);
    });

    // The link was in the user's inbox, which is all that confirming proves
    test("also confirms the address, and keeps the date if it was confirmed", async () => {
        const { user } = await createUser();
        const date = new Date("2026-01-01");
        const confirmed = await createUser({ emailVerifiedAt: date });

        await reset(await getToken(user.email));
        await reset(await getToken(confirmed.user.email));

        expect((await User.findById(user._id)).emailVerifiedAt).toBeInstanceOf(Date);
        expect((await User.findById(confirmed.user._id)).emailVerifiedAt).toEqual(date);
        expect(await AuditEvent.countDocuments({ action: "email_verified" })).toBe(1);
    });

    test("refuses the link of a user who was deleted since", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);
        await User.deleteOne({ _id: user._id });

        expect((await reset(token)).status).toBe(400);
    });

    // Some mail programs open every link in a message to check it
    test("opening the link changes nothing", async () => {
        const { user } = await createUser();
        const token = await getToken(user.email);

        expect((await request(app).get("/reset-password")).status).toBe(200);

        expect((await login(user.email, PASSWORD)).status).toBe(200);
        expect((await reset(token)).status).toBe(200);
    });
});

test("the audit log shows the request and the reset, without the token", async () => {
    const { user } = await createUser();
    await forgot("nobody@example.com");
    const token = await getToken(user.email);
    await reset(token);

    const events = await AuditEvent.find({ action: /^password_reset/ })
        .sort("createdAt")
        .lean();

    expect(events.map((event) => event.action)).toEqual([
        "password_reset_requested",
        "password_reset"
    ]);
    for (const event of events) {
        expect(event.user).toEqual(user._id);
        // Also for the first one, which is written after the answer
        expect(event.ip).toBeTruthy();
        expect(event.requestId).toBeTruthy();
    }
    expect(JSON.stringify(events)).not.toContain(token);
});
