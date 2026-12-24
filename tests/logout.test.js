// Logging out ends the login on the server. Every access token names its
// session, so a copy that someone made earlier stops working at once, not
// when it expires. (Refresh tokens are in refreshToken.test.js.)

const request = require("supertest");

const app = require("../app");
const Session = require("../models/Session");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, signToken, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// Logs in as a browser does; returns the values of its two cookies
async function login(user) {
    const res = await request(app)
        .post("/api/auth/login")
        .send({ email: user.email, password: PASSWORD });
    const [access, refresh] = res.headers["set-cookie"].map((c) => c.split(/[=;]/)[1]);

    return { access, refresh };
}

const cookieHeader = ({ access, refresh }) => `access_token=${access}; refresh_token=${refresh}`;

const post = (path, device) =>
    request(app).post(`/api/auth/${path}`).set("Cookie", cookieHeader(device));

const profile = (token) =>
    request(app).get("/api/users/profile").set("Authorization", `Bearer ${token}`);

function expectEnded(res) {
    expect(res.status).toBe(401);
    expect(res.body).toEqual({
        success: false,
        message: "Your session has ended. Please log in again."
    });
}

describe("POST /api/auth/logout", () => {
    test("a copied access token stops working at once", async () => {
        const { user } = await createUser();
        const device = await login(user);
        expect((await profile(device.access)).status).toBe(200);

        await post("logout", device);

        expectEnded(await profile(device.access));
    });

    test("also cancels access tokens from before a refresh", async () => {
        const { user } = await createUser();
        const device = await login(user);
        const renewed = await post("refresh", device);
        const [access, refresh] = renewed.headers["set-cookie"].map((c) => c.split(/[=;]/)[1]);
        expect((await profile(device.access)).status).toBe(200);

        await post("logout", { access, refresh });

        expectEnded(await profile(device.access));
        expectEnded(await profile(access));
    });

    test("leaves the user's other devices logged in", async () => {
        const { user } = await createUser();
        const phone = await login(user);
        const laptop = await login(user);

        await post("logout", phone);

        expect((await profile(laptop.access)).status).toBe(200);
    });

    // API clients have no refresh cookie
    test("works with only an Authorization header", async () => {
        const { token } = await createUser();

        const res = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expectEnded(await profile(token));
    });

    test("a forged access token can't end someone's session", async () => {
        const { user } = await createUser();
        const device = await login(user);
        const { _id } = await Session.findOne({ user: user._id }).sort({ createdAt: -1 });
        const forged = signToken(user._id, { sessionId: _id, secret: "wrong" });

        const res = await request(app)
            .post("/api/auth/logout")
            .set("Authorization", `Bearer ${forged}`);

        expect(res.status).toBe(200);
        expect((await profile(device.access)).status).toBe(200);
    });
});

describe("POST /api/auth/logout-all", () => {
    test("ends every session of the user, on every device", async () => {
        const { user } = await createUser();
        const phone = await login(user);
        const laptop = await login(user);

        const res = await post("logout-all", phone);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true, message: "Logged out on all devices" });
        for (const device of [phone, laptop]) {
            expectEnded(await profile(device.access));
            expectEnded(await post("refresh", device));
        }
    });

    test("deletes this browser's cookies", async () => {
        const { user } = await createUser();

        const res = await post("logout-all", await login(user));

        expect(res.headers["set-cookie"].map((c) => c.split(";")[0])).toEqual([
            "access_token=",
            "refresh_token="
        ]);
    });

    test("doesn't touch other users", async () => {
        const { user } = await createUser();
        const other = await createUser();

        await post("logout-all", await login(user));

        expect((await profile(other.token)).status).toBe(200);
    });

    test("needs a login", async () => {
        const { token } = await createUser();

        const res = await request(app).post("/api/auth/logout-all");

        expect(res.status).toBe(401);
        expect((await profile(token)).status).toBe(200);
    });
});

describe("access tokens are refused", () => {
    test("without a session, like those from before this change", async () => {
        const { user } = await createUser();

        expectEnded(await profile(signToken(user._id)));
    });

    test("when the session has expired but is still in the database", async () => {
        const { token } = await createUser();
        await Session.collection.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });

        expectEnded(await profile(token));
    });

    test("when the session belongs to another user", async () => {
        const { user } = await createUser();
        await createUser();
        const { _id } = await Session.findOne({ user: { $ne: user._id } });

        expectEnded(await profile(signToken(user._id, { sessionId: _id })));
    });
});
