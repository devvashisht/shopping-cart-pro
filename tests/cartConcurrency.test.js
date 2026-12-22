// Many cart requests at the same time, as double-clicks or several open
// tabs would send them. Every request must either apply fully or be refused
// with a 4xx; none may be lost, and none may fail with a 500.

const request = require("supertest");

const app = require("../app");
const Cart = require("../models/Cart");
const Product = require("../models/Product");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, createProduct } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

let token;
let user;

beforeEach(async () => {
    ({ user, token } = await createUser());
});

const auth = () => ({ Authorization: `Bearer ${token}` });

function addToCart(productId, quantity = 1) {
    return request(app)
        .post("/api/cart/add")
        .set(auth())
        .send({ productId: productId.toString(), quantity });
}

function changeQuantity(productId, action) {
    return request(app).patch(`/api/cart/items/${productId}`).set(auth()).send({ action });
}

function removeItem(productId) {
    return request(app).delete(`/api/cart/items/${productId}`).set(auth());
}

// Fire n requests at once and wait for all of them
function parallel(n, send) {
    return Promise.all(Array.from({ length: n }, () => send()));
}

function statuses(responses) {
    return responses.map((res) => res.status).sort();
}

async function savedItems() {
    const cart = await Cart.findOne({ user: user._id }).lean();
    return cart ? cart.items : [];
}

async function savedQuantity(productId) {
    const item = (await savedItems()).find((i) => i.product.equals(productId));
    return item ? item.quantity : 0;
}

describe("first add (#3)", () => {
    test("a double-click on an empty cart creates one cart with both adds", async () => {
        const product = await createProduct();

        const responses = await parallel(2, () => addToCart(product._id));

        expect(statuses(responses)).toEqual([200, 200]);
        expect(await Cart.countDocuments({ user: user._id })).toBe(1);
        expect(await savedQuantity(product._id)).toBe(2);
    });

    test("10 different products added at once to an empty cart all land", async () => {
        const products = await Promise.all(Array.from({ length: 10 }, () => createProduct()));

        const responses = await Promise.all(products.map((p) => addToCart(p._id)));

        expect(statuses(responses).every((s) => s === 200)).toBe(true);
        expect(await savedItems()).toHaveLength(10);
    });
});

describe("lost updates (#2)", () => {
    test("50 parallel adds of the same product all count", async () => {
        const product = await createProduct({ stock: 100 });
        await addToCart(product._id);

        const responses = await parallel(50, () => addToCart(product._id));

        expect(statuses(responses).every((s) => s === 200)).toBe(true);
        expect(await savedQuantity(product._id)).toBe(51);
    });

    test("50 parallel increases all count", async () => {
        const product = await createProduct({ stock: 100 });
        await addToCart(product._id);

        const responses = await parallel(50, () => changeQuantity(product._id, "increase"));

        expect(statuses(responses).every((s) => s === 200)).toBe(true);
        expect(await savedQuantity(product._id)).toBe(51);
    });

    test("removing one item doesn't wipe another added at the same time", async () => {
        const [kept, added, removed] = await Promise.all([
            createProduct(),
            createProduct(),
            createProduct()
        ]);
        await addToCart(kept._id);
        await addToCart(removed._id);

        await Promise.all([addToCart(added._id), removeItem(removed._id)]);

        const ids = (await savedItems()).map((i) => i.product.toString()).sort();
        expect(ids).toEqual([kept._id.toString(), added._id.toString()].sort());
    });

    test("reading a cart that drops a deleted product doesn't wipe a concurrent add", async () => {
        const [deleted, added] = await Promise.all([createProduct(), createProduct()]);
        await addToCart(deleted._id);
        await Product.deleteOne({ _id: deleted._id });

        await Promise.all([request(app).get("/api/cart").set(auth()), addToCart(added._id)]);

        const ids = (await savedItems()).map((i) => i.product.toString());
        expect(ids).toEqual([added._id.toString()]);
    });
});

describe("stock limit under concurrency", () => {
    test("20 parallel adds against stock 5: exactly 5 succeed", async () => {
        const product = await createProduct({ stock: 5 });

        const responses = await parallel(20, () => addToCart(product._id));

        expect(statuses(responses)).toEqual([...Array(5).fill(200), ...Array(15).fill(400)]);
        expect(await savedQuantity(product._id)).toBe(5);
    });

    test("20 parallel increases against stock 5: the quantity stops at 5", async () => {
        const product = await createProduct({ stock: 5 });
        await addToCart(product._id);

        const responses = await parallel(20, () => changeQuantity(product._id, "increase"));

        expect(statuses(responses)).toEqual([...Array(4).fill(200), ...Array(16).fill(400)]);
        expect(await savedQuantity(product._id)).toBe(5);
    });
});

describe("decrease and remove under concurrency", () => {
    test("10 parallel decreases of quantity 3: three apply, the item goes, nothing below zero", async () => {
        const product = await createProduct();
        await addToCart(product._id, 3);

        const responses = await parallel(10, () => changeQuantity(product._id, "decrease"));

        expect(statuses(responses)).toEqual([...Array(3).fill(200), ...Array(7).fill(404)]);
        expect(await savedItems()).toEqual([]);
    });

    test("a double-clicked remove: one 200, one 404", async () => {
        const product = await createProduct();
        await addToCart(product._id);

        const responses = await parallel(2, () => removeItem(product._id));

        expect(statuses(responses)).toEqual([200, 404]);
        expect(await savedItems()).toEqual([]);
    });
});
