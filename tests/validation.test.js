// Schema validation: every route that takes input answers bad input with one
// 400 shape, { success, message, errors: [{ field, message }] }, and passes
// only known, typed fields on to its controller.

const express = require("express");
const request = require("supertest");
const { z } = require("zod");

const app = require("../app");
const User = require("../models/User");
const { validate } = require("../middleware/validate");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, createProduct, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

const validUser = { name: "Asha Rao", email: "asha@example.com", password: PASSWORD };

const register = (body) => request(app).post("/api/auth/register").send(body);

describe("the 400 shape", () => {
    test("lists every invalid field; message is the first one", async () => {
        const res = await register({ email: "nope", password: "short" });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
            success: false,
            message: "Name is required",
            errors: [
                { field: "name", message: "Name is required" },
                { field: "email", message: "Please enter a valid email" },
                { field: "password", message: "Password must contain at least 8 characters" }
            ]
        });
    });

    test("a field that breaks several rules is listed once", async () => {
        const res = await register({ ...validUser, email: "" });

        expect(res.body.errors).toEqual([{ field: "email", message: "Email is required" }]);
    });

    test("a request with no body lists the required fields", async () => {
        const res = await request(app).post("/api/auth/login");

        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual([
            { field: "email", message: "Email is required" },
            { field: "password", message: "Password is required" }
        ]);
    });

    test("a body that is an array is refused", async () => {
        const res = await register([validUser]);

        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual([{ field: "body", message: "body must be an object" }]);
    });

    test("never repeats the submitted value", async () => {
        const res = await register({ ...validUser, password: "s3cret!" });

        expect(res.status).toBe(400);
        expect(res.text).not.toContain("s3cret!");
    });

    test("URL and body errors arrive together", async () => {
        const { token } = await createUser();

        const res = await request(app)
            .patch("/api/cart/items/123")
            .set("Authorization", `Bearer ${token}`)
            .send({ action: "double" });

        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual([
            { field: "productId", message: "Invalid product ID" },
            { field: "action", message: "Action must be increase or decrease" }
        ]);
    });

    test("authentication comes first: a bad body without a token is a 401", async () => {
        const res = await request(app).post("/api/cart/add").send({ quantity: -1 });

        expect(res.status).toBe(401);
    });

    test("the product ID in a URL uses the same shape", async () => {
        const res = await request(app).get("/api/products/123");

        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual([{ field: "id", message: "Invalid product ID" }]);
    });
});

describe("only known fields get through", () => {
    test("registering with role: admin still creates a customer", async () => {
        const res = await register({ ...validUser, role: "admin" });

        expect(res.status).toBe(201);
        expect((await User.findOne({ email: validUser.email })).role).toBe("customer");
    });
});

describe("validate middleware", () => {
    function appWith(schemas) {
        const testApp = express();
        testApp.use(express.json());
        testApp.post("/:id", validate(schemas), (req, res) => res.json(req.valid));
        return testApp;
    }

    test("puts parsed values in req.valid and drops unknown fields", async () => {
        const testApp = appWith({
            params: z.object({ id: z.coerce.number() }),
            query: z.object({ page: z.coerce.number().default(1) }),
            body: z.object({ name: z.string().trim() })
        });

        const res = await request(testApp).post("/7?page=2&x=1").send({ name: " A ", extra: true });

        expect(res.body).toEqual({ params: { id: 7 }, query: { page: 2 }, body: { name: "A" } });
    });

    test("a misspelt part name fails at startup, not silently", () => {
        expect(() => validate({ boddy: z.object({}) })).toThrow("boddy");
    });
});

describe("password length", () => {
    // bcrypt ignores everything after byte 72, so two long passwords that
    // share their first 72 bytes would both log in
    test("72 bytes is allowed, 73 is refused", async () => {
        expect((await register({ ...validUser, password: "a".repeat(72) })).status).toBe(201);

        const res = await register({
            ...validUser,
            email: "b@example.com",
            password: "a".repeat(73)
        });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Password is too long (72 bytes at most)");
    });

    test("bytes are counted, not characters", async () => {
        // 25 characters of 3 bytes each: 75 bytes
        const res = await register({ ...validUser, password: "\u0905".repeat(25) });

        expect(res.status).toBe(400);
    });

    test("login has no length rule: a short or long password is just wrong (401)", async () => {
        await createUser({ email: "old@example.com" });

        for (const password of ["short", "a".repeat(100)]) {
            const res = await request(app)
                .post("/api/auth/login")
                .send({ email: "old@example.com", password });

            expect(res.status).toBe(401);
        }
    });
});

describe("length of the name and email", () => {
    test("a name of 100 characters is allowed, 101 is refused", async () => {
        expect((await register({ ...validUser, name: "a".repeat(100) })).status).toBe(201);

        const res = await register({
            ...validUser,
            email: "b@example.com",
            name: "a".repeat(101)
        });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Name is too long (100 characters at most)");
    });

    test("an email of 254 characters is allowed, 255 is refused", async () => {
        const emailOf = (length) => "a".repeat(length - "@example.com".length) + "@example.com";

        expect((await register({ ...validUser, email: emailOf(254) })).status).toBe(201);

        const res = await register({ ...validUser, email: emailOf(255) });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Email is too long (254 characters at most)");
    });

    // The email pattern tries every dot as the last one. For 90,000 dots that
    // takes seconds, in which the server answers nobody (ReDoS).
    test("a huge email is refused without checking its pattern", async () => {
        const start = Date.now();
        const res = await register({ ...validUser, email: `a@${".".repeat(90_000)}@` });

        expect(res.status).toBe(400);
        expect(Date.now() - start).toBeLessThan(1000);
    });
});

test("a valid add to cart still works with the default quantity", async () => {
    const { token } = await createUser();
    const product = await createProduct();

    const res = await request(app)
        .post("/api/cart/add")
        .set("Authorization", `Bearer ${token}`)
        .send({ productId: product._id.toString() });

    expect(res.status).toBe(200);
    expect(res.body.data.totalItems).toBe(1);
});
