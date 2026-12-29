// Guessing one account's password. The rate limit counts per IP address, so an
// attacker with many addresses gets past it (#13). These tests all come from
// one address, but with the limit set very high (tests/setupEnv.js), so only
// the count per email can stop them.

const bcrypt = require("bcrypt");
const request = require("supertest");

const app = require("../app");
const AuditEvent = require("../models/AuditEvent");
const LoginAttempts = require("../models/LoginAttempts");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(async () => {
    jest.restoreAllMocks();
    await clearTestDB();
});
afterAll(disconnectTestDB);

const MINUTE = 60 * 1000;

const login = (email, password) => request(app).post("/api/auth/login").send({ email, password });

async function failTimes(count, email) {
    for (let i = 0; i < count; i++) {
        expect((await login(email, `wrong ${i}`)).status).toBe(401);
    }
}

// Tests can't wait 15 minutes, so they bring the end of the lock closer
const minutesPass = (minutes) =>
    LoginAttempts.collection.updateMany({}, [
        { $set: { expiresAt: { $subtract: ["$expiresAt", minutes * MINUTE] } } }
    ]);

function expectLocked(res) {
    expect(res.status).toBe(429);
    expect(res.body).toEqual({
        success: false,
        message: "Too many failed logins for this email. Please try again in 15 minutes."
    });
}

describe("after 10 wrong passwords in a row", () => {
    test("even the right password is refused", async () => {
        const { user } = await createUser();
        await failTimes(10, user.email);

        const res = await login(user.email, PASSWORD);

        expectLocked(res);
        expect(res.headers["set-cookie"]).toBeUndefined();
        expect(Number(res.headers["retry-after"])).toBeGreaterThan(14 * 60);
        expect(Number(res.headers["retry-after"])).toBeLessThanOrEqual(15 * 60);
    });

    test("the lock ends by itself, and trying during it doesn't extend it", async () => {
        const { user } = await createUser();
        await failTimes(10, user.email);
        await minutesPass(14);

        const res = await login(user.email, PASSWORD);
        expect(res.status).toBe(429);
        expect(res.body.message).toMatch(/try again in 1 minute\.$/);

        await minutesPass(1);
        expect((await login(user.email, PASSWORD)).status).toBe(200);
    });

    test("other accounts aren't affected", async () => {
        const { user } = await createUser();
        const other = await createUser();
        await failTimes(10, user.email);

        expect((await login(other.user.email, PASSWORD)).status).toBe(200);
    });

    // Otherwise anyone who knows an email could log its owner out
    test("a login that is already open keeps working", async () => {
        const { user, token } = await createUser();
        await failTimes(10, user.email);

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
    });

    test("writing the email differently doesn't help", async () => {
        const { user } = await createUser();
        await failTimes(10, user.email);

        expectLocked(await login(` ${user.email.toUpperCase()} `, PASSWORD));
    });

    test("the audit log says so, once", async () => {
        const { user } = await createUser();
        await failTimes(10, user.email);
        await login(user.email, PASSWORD);

        const locked = await AuditEvent.find({ action: "account_locked" }).lean();

        expect(locked).toHaveLength(1);
        expect(locked[0].user).toEqual(user._id);
        expect(await AuditEvent.countDocuments({ action: "login_failed" })).toBe(10);
    });
});

describe("counting", () => {
    test("9 wrong passwords don't lock, and a login starts the count again", async () => {
        const { user } = await createUser();

        await failTimes(9, user.email);
        expect((await login(user.email, PASSWORD)).status).toBe(200);
        await failTimes(9, user.email);

        expect((await login(user.email, PASSWORD)).status).toBe(200);
    });

    test("a typo is forgotten after 15 minutes", async () => {
        const { user } = await createUser();
        await failTimes(9, user.email);
        await minutesPass(15);

        await failTimes(9, user.email);

        expect((await login(user.email, PASSWORD)).status).toBe(200);
    });

    // Counting only after the slow password check would let all 50 through
    test("50 guesses at the same moment: only 10 passwords are checked", async () => {
        const { user } = await createUser();
        const compare = jest.spyOn(bcrypt, "compare");

        const results = await Promise.all(
            Array.from({ length: 50 }, (_, i) => login(user.email, `guess ${i}`))
        );

        const count = (status) => results.filter((res) => res.status === status).length;
        expect([count(401), count(429)]).toEqual([10, 40]);
        expect(compare).toHaveBeenCalledTimes(10);
    });
});

describe("an email nobody has gets the same answers", () => {
    test("while guessing and once locked", async () => {
        const { user } = await createUser();
        const answers = async (email) => {
            const all = [];
            for (let i = 0; i < 11; i++) {
                const { status, body } = await login(email, "wrong password");
                all.push({ status, body });
            }
            return all;
        };

        expect(await answers("nobody@example.com")).toEqual(await answers(user.email));
    });

    // The slow check used to be skipped, and the faster answer gave it away.
    // Comparing the work done is reliable; comparing times in a test isn't.
    test("after the same slow password check", async () => {
        await request(app)
            .post("/api/auth/register")
            .send({ name: "Asha", email: "asha@example.com", password: PASSWORD });
        const { password: realHash } = await User.findOne().select("+password");
        const compare = jest.spyOn(bcrypt, "compare");

        await login("nobody@example.com", PASSWORD);

        expect(compare).toHaveBeenCalledTimes(1);
        expect(bcrypt.getRounds(compare.mock.calls[0][1])).toBe(bcrypt.getRounds(realHash));
    });
});

// People type their password into the email field by mistake
test("the typed email isn't stored in readable form", async () => {
    await login("my-secret-password", "x");

    const saved = await LoginAttempts.find().lean();

    expect(saved).toHaveLength(1);
    expect(JSON.stringify(saved)).not.toContain("my-secret-password");
});

test("counts are deleted once they no longer matter", async () => {
    const indexes = await LoginAttempts.collection.indexes();

    expect(indexes).toContainEqual(
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 })
    );
});
