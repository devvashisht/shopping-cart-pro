// 401 and 403 responses from authenticateUser and authorizeRoles

const request = require("supertest");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const app = require("../app");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, signToken } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

describe("authenticateUser (GET /api/users/profile)", () => {
    test("returns the logged-in user for a valid token", async () => {
        const { user, token } = await createUser();

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.user).toMatchObject({
            _id: user._id.toString(),
            email: user.email,
            role: "customer"
        });
        expect(res.body.user.password).toBeUndefined();
    });

    test("says when the email address was confirmed", async () => {
        const emailVerifiedAt = new Date("2026-12-25T10:00:00Z");
        const { token } = await createUser({ emailVerifiedAt });

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.body.user.emailVerifiedAt).toBe(emailVerifiedAt.toISOString());
    });

    test("returns 401 without an Authorization header", async () => {
        const res = await request(app).get("/api/users/profile");

        expect(res.status).toBe(401);
        expect(res.body).toEqual({
            success: false,
            message: "Authentication token required"
        });
    });

    test("returns 401 for a non-Bearer scheme", async () => {
        const { token } = await createUser();

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Basic ${token}`);

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Authentication token required");
    });

    test.each([
        ["a malformed token", () => "not.a.jwt"],
        ["an empty token", () => ""],
        ["a token signed with another secret", (id) => signToken(id, { secret: "wrong-secret" })],
        ["an expired token", (id) => signToken(id, { expiresIn: -10 })],
        [
            "an unsigned (alg: none) token",
            (id) => jwt.sign({}, null, { subject: id.toString(), algorithm: "none" })
        ],
        [
            "a token signed with HS512 instead of HS256",
            (id) =>
                jwt.sign({}, process.env.JWT_SECRET, { subject: id.toString(), algorithm: "HS512" })
        ]
    ])("returns 401 for %s", async (_, makeToken) => {
        const { user } = await createUser();

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${makeToken(user._id)}`);

        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
    });

    test("returns 401 when the user no longer exists", async () => {
        const { user, token } = await createUser();
        await User.deleteOne({ _id: user._id });

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("User no longer exists");
    });

    test("returns 401 for a valid signature over a user ID that never existed", async () => {
        const token = signToken(new mongoose.Types.ObjectId());

        const res = await request(app)
            .get("/api/users/profile")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(401);
    });
});

describe("authorizeRoles (GET /api/users/admin)", () => {
    test("returns 401 without a token", async () => {
        const res = await request(app).get("/api/users/admin");

        expect(res.status).toBe(401);
    });

    test("returns 403 for a customer", async () => {
        const { token } = await createUser();

        const res = await request(app)
            .get("/api/users/admin")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            success: false,
            message: "You are not authorized to access this resource"
        });
    });

    test("allows an admin", async () => {
        const { token } = await createUser({ role: "admin" });

        const res = await request(app)
            .get("/api/users/admin")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Welcome Admin");
    });
});

describe("cart routes require authentication", () => {
    const productId = new mongoose.Types.ObjectId().toString();

    test.each([
        ["GET", "/api/cart"],
        ["POST", "/api/cart/add"],
        ["PATCH", `/api/cart/items/${productId}`],
        ["DELETE", `/api/cart/items/${productId}`]
    ])("%s %s returns 401 without a token", async (method, url) => {
        const res = await request(app)
            [method.toLowerCase()](url)
            .send({ productId, action: "increase" });

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Authentication token required");
    });
});
