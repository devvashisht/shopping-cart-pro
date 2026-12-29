// Admins add, edit and delete products. The server checks the role on every
// request; hiding a link or a page protects nothing.

const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../app");
const AuditEvent = require("../models/AuditEvent");
const Product = require("../models/Product");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, createProduct } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

const VALID = {
    name: "Desk Lamp",
    image: "https://images.example.com/lamp.jpg",
    price: 1299.5,
    stock: 12,
    description: "A warm light."
};

let admin;

beforeEach(async () => {
    admin = await createUser({ role: "admin" });
});

const send = (method, path, body, token = admin.token) =>
    request(app)[method](`/api/products${path}`).set("Authorization", `Bearer ${token}`).send(body);
const add = (body) => send("post", "", body);
const edit = (product, body) => send("patch", `/${product._id}`, body);
const remove = (product) => send("delete", `/${product._id}`);

const cartOf = async (token) =>
    (await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`)).body.data;
const addToCart = (token, product, quantity) =>
    request(app)
        .post("/api/cart/add")
        .set("Authorization", `Bearer ${token}`)
        .send({ productId: product._id.toString(), quantity });

describe("adding a product", () => {
    test("saves it and shows it in the shop", async () => {
        const res = await add(VALID);

        expect(res.status).toBe(201);
        expect(res.body.data).toMatchObject(VALID);
        const list = await request(app).get("/api/products");
        expect(list.body.data).toEqual([res.body.data]);
    });

    test("trims the text; the description may be missing, and stock may be 0", async () => {
        const res = await add({
            ...VALID,
            name: "  Desk Lamp  ",
            stock: 0,
            description: undefined
        });

        expect(res.status).toBe(201);
        expect(res.body.data).toMatchObject({ name: "Desk Lamp", description: "", stock: 0 });
    });

    // Fields the form doesn't have must not reach the database
    test("ignores other fields", async () => {
        const id = new mongoose.Types.ObjectId().toString();

        const res = await add({ ...VALID, _id: id, createdAt: "2001-01-01", featured: true });

        expect(res.status).toBe(201);
        expect(res.body.data._id).not.toBe(id);
        expect(res.body.data.createdAt).not.toMatch(/^2001/);
        expect(res.body.data.featured).toBeUndefined();
    });
});

// The same rules for adding and for editing
describe("input that is refused", () => {
    const STOCK = "Stock must be a whole number, 0 or more";
    const BAD = [
        ["name", undefined, "Name is required"],
        ["name", "   ", "Name is required"],
        ["name", "x".repeat(201), /too long/],
        ["name", { $ne: null }, "Name must be a string"],
        ["image", undefined, "Image is required"],
        ["image", "http://images.example.com/lamp.jpg", /https:\/\//],
        ["image", "javascript:alert(1)", /https:\/\//],
        ["image", "data:image/svg+xml,<svg/>", /https:\/\//],
        ["image", "/lamp.jpg", /https:\/\//],
        ["image", "https://", /https:\/\//],
        ["image", `https://example.com/${"x".repeat(2000)}`, /too long/],
        ["price", undefined, "Price must be a number"],
        // What an empty number field becomes in JSON
        ["price", null, "Price must be a number"],
        ["price", "100", "Price must be a number"],
        ["price", 0, "Price must be more than 0"],
        ["price", -1, "Price must be more than 0"],
        ["price", 9.999, "Price can have at most 2 decimals"],
        ["price", 1e9, /too high/],
        ["price", { $gt: 0 }, "Price must be a number"],
        ["stock", undefined, STOCK],
        ["stock", -1, STOCK],
        ["stock", 1.5, STOCK],
        ["stock", 1e9, /too high/],
        ["description", "x".repeat(2001), /too long/],
        ["description", ["a"], "Description must be a string"]
    ];

    test.each(BAD)("adding with %s = %p", async (field, value, message) => {
        const res = await add({ ...VALID, [field]: value });

        expect(res.status).toBe(400);
        expect(res.body.errors.map((error) => error.field)).toEqual([field]);
        expect(res.body.message).toMatch(message);
        expect(await Product.countDocuments()).toBe(0);
    });

    test.each(BAD.filter(([, value]) => value !== undefined))(
        "editing with %s = %p",
        async (field, value, message) => {
            const product = await createProduct();

            const res = await edit(product, { [field]: value });

            expect(res.status).toBe(400);
            expect(res.body.message).toMatch(message);
            expect((await Product.findById(product._id)).toObject()).toEqual(product.toObject());
        }
    );
});

describe("editing a product", () => {
    // Otherwise saving a form that was opened earlier undoes what another
    // admin changed since
    test("changes only the fields that were sent", async () => {
        const product = await createProduct({ description: "Keep me", price: 100, stock: 10 });

        const results = await Promise.all([
            edit(product, { price: 250 }),
            edit(product, { stock: 3 })
        ]);

        expect(results.map((res) => res.status)).toEqual([200, 200]);
        expect(await Product.findById(product._id).lean()).toMatchObject({
            name: product.name,
            image: product.image,
            description: "Keep me",
            price: 250,
            stock: 3
        });
    });

    test("answers with the product as it is now", async () => {
        const product = await createProduct();

        const res = await edit(product, { name: "New name", description: "" });

        expect(res.body.data).toMatchObject({
            _id: product._id.toString(),
            name: "New name",
            description: "",
            price: product.price
        });
    });

    test.each([[{}], [{ featured: true }]])("refuses %p: nothing to change", async (body) => {
        const res = await edit(await createProduct(), body);

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Nothing to change");
    });
});

test.each(["patch", "delete"])("%s: 404 for an unknown product, 400 for a bad ID", async (m) => {
    const unknown = new mongoose.Types.ObjectId();

    const res = await send(m, `/${unknown}`, { price: 5 });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Product not found");
    expect((await send(m, "/$ne", { price: 5 })).status).toBe(400);
    expect(await AuditEvent.countDocuments()).toBe(0);
});

describe("carts that hold the product", () => {
    test("a new price counts at once", async () => {
        const { token } = await createUser();
        const product = await createProduct({ price: 100 });
        await addToCart(token, product, 2);

        await edit(product, { price: 150 });

        expect((await cartOf(token)).totalPrice).toBe(300);
    });

    test("a deleted product leaves the cart, the others stay", async () => {
        const { token } = await createUser();
        const gone = await createProduct();
        const kept = await createProduct({ price: 70 });
        await addToCart(token, gone, 1);
        await addToCart(token, kept, 1);

        expect((await remove(gone)).status).toBe(200);

        const cart = await cartOf(token);
        expect(cart.items.map((item) => item.product.name)).toEqual([kept.name]);
        expect(cart.totalPrice).toBe(70);
        expect((await request(app).get(`/api/products/${gone._id}`)).status).toBe(404);
    });

    // The shop never takes something out of a cart by itself. Placing an
    // order (week 5) has to check the stock again.
    test("less stock than in the cart: it can go down, not up", async () => {
        const { token } = await createUser();
        const product = await createProduct({ stock: 5 });
        await addToCart(token, product, 5);
        const change = (action) =>
            request(app)
                .patch(`/api/cart/items/${product._id}`)
                .set("Authorization", `Bearer ${token}`)
                .send({ action });

        expect((await edit(product, { stock: 2 })).status).toBe(200);

        expect((await cartOf(token)).totalItems).toBe(5);
        expect((await change("increase")).status).toBe(400);
        expect((await addToCart(token, product, 1)).status).toBe(400);
        expect((await change("decrease")).status).toBe(200);
    });
});

describe("who may do this", () => {
    test("a customer gets 403 and changes nothing", async () => {
        const { token } = await createUser();
        const product = await createProduct();

        const results = [
            await send("post", "", VALID, token),
            await send("patch", `/${product._id}`, { price: 1 }, token),
            await send("delete", `/${product._id}`, undefined, token)
        ];

        expect(results.map((res) => res.status)).toEqual([403, 403, 403]);
        expect((await Product.find()).map((p) => p.toObject())).toEqual([product.toObject()]);
    });

    // The role is read from the database, not from the token
    test("an admin who is made a customer again loses access at once", async () => {
        const product = await createProduct();
        expect((await edit(product, { price: 5 })).status).toBe(200);

        await User.updateOne({ _id: admin.user._id }, { role: "customer" });

        expect((await edit(product, { price: 6 })).status).toBe(403);
    });
});

test("the audit log shows who changed which product", async () => {
    const product = (await add(VALID)).body.data;
    await edit(product, { price: 5 });
    await remove(product);

    const events = await AuditEvent.find().sort({ _id: 1 }).lean();

    expect(events.map((event) => event.action)).toEqual([
        "product_created",
        "product_updated",
        "product_deleted"
    ]);
    for (const event of events) {
        expect(event.user).toEqual(admin.user._id);
        expect(event.product.toString()).toBe(product._id);
        expect(event.requestId).toBeTruthy();
    }
});

// Two clicks, or two admins
test("deleting twice at the same moment: one 200, one 404, one event", async () => {
    const product = await createProduct();

    const results = await Promise.all([remove(product), remove(product)]);

    expect(results.map((res) => res.status).sort()).toEqual([200, 404]);
    expect(await AuditEvent.countDocuments()).toBe(1);
});
