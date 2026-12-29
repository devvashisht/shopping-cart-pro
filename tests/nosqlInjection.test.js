// NoSQL operator injection: a JSON body can carry objects, not just strings.
// If { "email": { "$regex": "." } } reaches User.findOne({ email }), MongoDB
// reads $regex as an operator and matches any user. Every route must refuse
// such values before they reach a query.

const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../app");
const Product = require("../models/Product");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, createProduct, PASSWORD } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

describe("the attack, on a query that trusts its input", () => {
    test("an operator object instead of an email matches some user", async () => {
        await createUser({ email: "alice@example.com" });

        // What a controller doing User.findOne({ email: req.body.email }) runs
        const found = await User.findOne({ email: { $regex: "." } });

        expect(found.email).toBe("alice@example.com");
    });

    // sanitizeFilter wraps it as { $eq: { $regex: "." } }: a value, not an
    // operator. Mongoose can't cast an object to the String path, so the query
    // fails instead of matching. Safe, but in a controller that's a 500, not
    // a 400: checking types at the edge is still needed.
    test("sanitizeFilter turns the operator into a plain value, which fails to cast", async () => {
        await createUser({ email: "alice@example.com" });

        const filter = mongoose.sanitizeFilter({ email: { $regex: "." } });

        expect(filter).toEqual({ email: { $eq: { $regex: "." } } });
        await expect(User.findOne(filter)).rejects.toThrow("Cast to string failed");
    });
});

describe("login refuses operator objects", () => {
    beforeEach(() => createUser({ email: "alice@example.com" }));

    test.each([
        ["any email, any password", { email: { $ne: null }, password: { $ne: null } }],
        ["any email, a common password", { email: { $regex: "." }, password: PASSWORD }],
        ["any email after an empty string", { email: { $gt: "" }, password: PASSWORD }],
        ["a real email, any password", { email: "alice@example.com", password: { $ne: null } }]
    ])("%s: 400, no token", async (_name, body) => {
        const res = await request(app).post("/api/auth/login").send(body);

        expect(res.status).toBe(400);
        expect(res.body.token).toBeUndefined();
    });

    test("form bodies can't nest objects: email[$regex]=. is not an operator", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .type("form")
            .send(`email[$regex]=.&password=${PASSWORD}`);

        expect(res.status).toBe(400);
        expect(res.body.token).toBeUndefined();
    });
});

describe("register refuses operator objects", () => {
    test.each([
        ["email", { name: "Eve", email: { $ne: null }, password: PASSWORD }],
        ["name", { name: { $gt: "" }, email: "eve@example.com", password: PASSWORD }],
        ["password", { name: "Eve", email: "eve@example.com", password: { $ne: null } }]
    ])("an operator as the %s: 400, nothing created", async (_field, body) => {
        const res = await request(app).post("/api/auth/register").send(body);

        expect(res.status).toBe(400);
        expect(await User.countDocuments()).toBe(0);
    });
});

test("confirming an email refuses an operator as the token", async () => {
    const res = await request(app)
        .post("/api/auth/verify-email")
        .send({ token: { $ne: null } });

    expect(res.status).toBe(400);
});

test.each([
    ["/forgot-password", "email", { email: { $ne: null } }],
    ["/reset-password", "token", { token: { $ne: null }, password: PASSWORD }],
    ["/reset-password", "password", { token: "x".repeat(43), password: { $ne: null } }]
])("%s refuses an operator as the %s", async (path, _field, body) => {
    const res = await request(app).post(`/api/auth${path}`).send(body);

    expect(res.status).toBe(400);
});

describe("cart and product routes refuse operator objects", () => {
    let token;
    let product;

    beforeEach(async () => {
        ({ token } = await createUser());
        product = await createProduct();
    });

    const auth = () => ({ Authorization: `Bearer ${token}` });

    test.each([
        ["productId", () => ({ productId: { $ne: null } })],
        ["quantity", () => ({ productId: product._id.toString(), quantity: { $gt: 0 } })]
    ])("add to cart with an operator as %s: 400", async (_field, body) => {
        const res = await request(app).post("/api/cart/add").set(auth()).send(body());

        expect(res.status).toBe(400);
    });

    test("update with an operator as action: 400", async () => {
        const res = await request(app)
            .patch(`/api/cart/items/${product._id}`)
            .set(auth())
            .send({ action: { $ne: null } });

        expect(res.status).toBe(400);
    });

    // Next to a field that is right, so the request itself is accepted
    test("editing a product with an update operator changes only the real field", async () => {
        const admin = await createUser({ role: "admin" });

        const res = await request(app)
            .patch(`/api/products/${product._id}`)
            .set("Authorization", `Bearer ${admin.token}`)
            .send({ name: "New name", $inc: { stock: 100 }, $unset: { image: 1 } });

        expect(res.status).toBe(200);
        expect(await Product.findById(product._id).lean()).toMatchObject({
            name: "New name",
            stock: product.stock,
            image: product.image
        });
    });

    // Route params are always strings, but "$ne" must still be refused as an ID
    test.each([
        ["PATCH", "/api/cart/items/$ne"],
        ["DELETE", "/api/cart/items/$ne"],
        ["GET", "/api/products/$ne"]
    ])("%s %s: 400 invalid ID", async (method, url) => {
        const res = await request(app)
            [method.toLowerCase()](url)
            .set(auth())
            .send({ action: "increase" });

        expect(res.status).toBe(400);
    });
});
