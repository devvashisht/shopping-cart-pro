const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const app = require("../app");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

const validUser = {
    name: "Asha Rao",
    email: "asha@example.com",
    password: "password123"
};

describe("POST /api/auth/register", () => {
    test("creates a customer and returns it without the password", async () => {
        const res = await request(app).post("/api/auth/register").send(validUser);

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.user).toMatchObject({
            name: "Asha Rao",
            email: "asha@example.com",
            role: "customer"
        });
        expect(res.body.user.id).toBeDefined();
        expect(res.body.user.password).toBeUndefined();
        expect(res.body.token).toBeUndefined();
    });

    test("stores a bcrypt hash, never the plain password", async () => {
        await request(app).post("/api/auth/register").send(validUser);

        const user = await User.findOne({ email: validUser.email }).select("+password");

        expect(user.password).not.toBe(validUser.password);
        await expect(bcrypt.compare(validUser.password, user.password)).resolves.toBe(true);
    });

    test("trims the name and normalises the email", async () => {
        const res = await request(app).post("/api/auth/register").send({
            name: "  Asha Rao  ",
            email: "  ASHA@Example.COM ",
            password: "password123"
        });

        expect(res.status).toBe(201);
        expect(res.body.user.name).toBe("Asha Rao");
        expect(res.body.user.email).toBe("asha@example.com");
    });

    test.each([
        ["Name is required", { email: "a@example.com", password: "password123" }],
        ["Email is required", { name: "A", password: "password123" }],
        ["Password is required", { name: "A", email: "a@example.com" }],
        ["Name is required", { name: "   ", email: "a@example.com", password: "password123" }],
        ["Email must be a string", { name: "A", email: 123, password: "password123" }],
        ["Password must be a string", { name: "A", email: "a@example.com", password: 12345678 }]
    ])("returns 400 %p", async (message, body) => {
        const res = await request(app).post("/api/auth/register").send(body);

        expect(res.status).toBe(400);
        expect(res.body).toMatchObject({ success: false, message });
        expect(res.body.errors).toHaveLength(1);
    });

    test("returns 400 when the request has no body", async () => {
        const res = await request(app).post("/api/auth/register");

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    test.each(["not-an-email", "a@b", "a b@example.com", "@example.com"])(
        "returns 400 for invalid email %p",
        async (email) => {
            const res = await request(app)
                .post("/api/auth/register")
                .send({ ...validUser, email });

            expect(res.status).toBe(400);
            expect(res.body.message).toBe("Please enter a valid email");
        }
    );

    test("returns 400 when the password is shorter than 8 characters", async () => {
        const res = await request(app)
            .post("/api/auth/register")
            .send({ ...validUser, password: "1234567" });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Password must contain at least 8 characters");
    });

    test("returns 409 when the email is already registered (any case)", async () => {
        await request(app).post("/api/auth/register").send(validUser);

        const res = await request(app)
            .post("/api/auth/register")
            .send({ ...validUser, email: "ASHA@example.com" });

        expect(res.status).toBe(409);
        expect(res.body.message).toBe("Email already registered");
        expect(await User.countDocuments()).toBe(1);
    });
});

describe("POST /api/auth/login", () => {
    // The cookie's own attributes are tested in authCookie.test.js
    test("sets an HS256 token whose subject is the user ID", async () => {
        const { user } = await createUser({ email: "login@example.com" });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "login@example.com", password: PASSWORD });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.user).toMatchObject({
            id: user._id.toString(),
            email: "login@example.com",
            role: "customer"
        });
        expect(res.body.user.password).toBeUndefined();

        const [, token] = res.headers["set-cookie"][0].match(/^access_token=([^;]+)/);
        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ["HS256"],
            complete: true
        });

        expect(decoded.header.alg).toBe("HS256");
        expect(decoded.payload.sub).toBe(user._id.toString());
        expect(decoded.payload.exp - decoded.payload.iat).toBe(3600);
    });

    test("accepts the email in any case and with spaces", async () => {
        await createUser({ email: "login@example.com" });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "  LOGIN@example.com ", password: PASSWORD });

        expect(res.status).toBe(200);
        expect(res.body.user.email).toBe("login@example.com");
    });

    test.each([
        ["Email is required", { password: PASSWORD }],
        ["Password is required", { email: "login@example.com" }],
        ["Password is required", { email: "login@example.com", password: "" }],
        ["Email is required", { email: "   ", password: PASSWORD }],
        ["Email must be a string", { email: ["login@example.com"], password: PASSWORD }]
    ])("returns 400 %p", async (message, body) => {
        const res = await request(app).post("/api/auth/login").send(body);

        expect(res.status).toBe(400);
        expect(res.body.message).toBe(message);
    });

    test("returns 400 when the request has no body", async () => {
        const res = await request(app).post("/api/auth/login");

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    test("returns 401 for a wrong password", async () => {
        await createUser({ email: "login@example.com" });

        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "login@example.com", password: "wrong-password" });

        expect(res.status).toBe(401);
        expect(res.body).toEqual({
            success: false,
            message: "Invalid email or password"
        });
    });

    test("returns the same 401 for an unknown email", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ email: "nobody@example.com", password: PASSWORD });

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Invalid email or password");
    });
});
