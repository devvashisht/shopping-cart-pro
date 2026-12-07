
const request = require("supertest");
const mongoose = require("mongoose");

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

function addToCart(body) {
    return request(app).post("/api/cart/add").set(auth()).send(body);
}

function changeQuantity(productId, action) {
    return request(app)
        .patch(`/api/cart/items/${productId}`)
        .set(auth())
        .send({ action });
}

function removeItem(productId) {
    return request(app)
        .delete(`/api/cart/items/${productId}`)
        .set(auth());
}

async function savedQuantity(productId) {
    const cart = await Cart.findOne({ user: user._id });
    const item = cart && cart.items.find(i => i.product.toString() === productId.toString());
    return item ? item.quantity : 0;
}

// Same shape every cart endpoint returns in `data`
function expectSummary(data, expected) {
    expect(data).toEqual({
        items: expected.items.map(([product, quantity]) => ({
            product: expect.objectContaining({
                _id: product._id.toString(),
                name: product.name,
                price: product.price
            }),
            quantity,
            subtotal: product.price * quantity
        })),
        totalItems: expected.items.reduce((sum, [, q]) => sum + q, 0),
        totalPrice: expected.items.reduce((sum, [p, q]) => sum + p.price * q, 0)
    });
}

const INVALID_IDS = ["123", "not-an-id", "zzzzzzzzzzzzzzzzzzzzzzzz"];

describe("GET /api/cart", () => {

    test("returns an empty summary when the user has no cart", async () => {
        const res = await request(app).get("/api/cart").set(auth());

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            success: true,
            data: { items: [], totalItems: 0, totalPrice: 0 }
        });
    });

    test("returns items with subtotals and the totals", async () => {
        const mouse = await createProduct({ name: "Mouse", price: 799 });
        const keyboard = await createProduct({ name: "Keyboard", price: 2499 });

        await addToCart({ productId: mouse._id.toString() });
        await addToCart({ productId: keyboard._id.toString(), quantity: 2 });

        const res = await request(app).get("/api/cart").set(auth());

        expect(res.status).toBe(200);
        expectSummary(res.body.data, { items: [[mouse, 1], [keyboard, 2]] });
        expect(res.body.data.totalPrice).toBe(799 + 2 * 2499);
    });

    test("drops items whose product was deleted, and saves that", async () => {
        const kept = await createProduct();
        const deleted = await createProduct();

        await addToCart({ productId: kept._id.toString() });
        await addToCart({ productId: deleted._id.toString() });
        await Product.deleteOne({ _id: deleted._id });

        const res = await request(app).get("/api/cart").set(auth());

        expectSummary(res.body.data, { items: [[kept, 1]] });

        const cart = await Cart.findOne({ user: user._id });
        expect(cart.items).toHaveLength(1);
    });

    test("only shows the logged-in user's cart", async () => {
        const product = await createProduct();
        await addToCart({ productId: product._id.toString(), quantity: 3 });

        const other = await createUser();

        const res = await request(app)
            .get("/api/cart")
            .set("Authorization", `Bearer ${other.token}`);

        expect(res.body.data.items).toEqual([]);
    });
});

describe("POST /api/cart/add", () => {

    test("adds one item by default and persists it", async () => {
        const product = await createProduct({ price: 500 });

        const res = await addToCart({ productId: product._id.toString() });

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Product added to cart");
        expectSummary(res.body.data, { items: [[product, 1]] });
        expect(await savedQuantity(product._id)).toBe(1);
    });

    test("adds the requested quantity", async () => {
        const product = await createProduct();

        const res = await addToCart({ productId: product._id.toString(), quantity: 3 });

        expect(res.status).toBe(200);
        expectSummary(res.body.data, { items: [[product, 3]] });
    });

    test("merges with an existing line instead of duplicating it", async () => {
        const product = await createProduct();

        await addToCart({ productId: product._id.toString(), quantity: 2 });
        const res = await addToCart({ productId: product._id.toString(), quantity: 3 });

        expectSummary(res.body.data, { items: [[product, 5]] });
        expect((await Cart.findOne({ user: user._id })).items).toHaveLength(1);
    });

    test("allows adding exactly the available stock", async () => {
        const product = await createProduct({ stock: 4 });

        const res = await addToCart({ productId: product._id.toString(), quantity: 4 });

        expect(res.status).toBe(200);
        expect(await savedQuantity(product._id)).toBe(4);
    });

    test("returns 400 when the quantity exceeds stock", async () => {
        const product = await createProduct({ stock: 4 });

        const res = await addToCart({ productId: product._id.toString(), quantity: 5 });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Insufficient product stock");
        expect(await Cart.findOne({ user: user._id })).toBeNull();
    });

    test("returns 400 when cart quantity plus the new quantity exceeds stock", async () => {
        const product = await createProduct({ stock: 4 });
        await addToCart({ productId: product._id.toString(), quantity: 3 });

        const res = await addToCart({ productId: product._id.toString(), quantity: 2 });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Requested quantity exceeds available stock");
        expect(await savedQuantity(product._id)).toBe(3);
    });

    test("returns 400 for an out-of-stock product", async () => {
        const product = await createProduct({ stock: 0 });

        const res = await addToCart({ productId: product._id.toString() });

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Insufficient product stock");
    });

    test.each([0, -1, 1.5, "2", null, true])(
        "returns 400 for quantity %p",
        async (quantity) => {
            const product = await createProduct();

            const res = await addToCart({ productId: product._id.toString(), quantity });

            expect(res.status).toBe(400);
            expect(res.body.message).toBe("Quantity must be a positive whole number");
        }
    );

    test.each([...INVALID_IDS, 12345, undefined])(
        "returns 400 for product ID %p",
        async (productId) => {
            const res = await addToCart({ productId });

            expect(res.status).toBe(400);
            expect(res.body.message).toBe("Invalid product ID");
        }
    );

    test("returns 400 when the request has no body", async () => {
        const res = await request(app).post("/api/cart/add").set(auth());

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    test("returns 404 for a product that does not exist", async () => {
        const res = await addToCart({
            productId: new mongoose.Types.ObjectId().toString()
        });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Product not found");
    });
});

describe("PATCH /api/cart/items/:productId", () => {

    let product;

    beforeEach(async () => {
        product = await createProduct({ price: 250, stock: 3 });
        await addToCart({ productId: product._id.toString(), quantity: 2 });
    });

    test("increase adds one", async () => {
        const res = await changeQuantity(product._id, "increase");

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Cart quantity updated");
        expectSummary(res.body.data, { items: [[product, 3]] });
        expect(await savedQuantity(product._id)).toBe(3);
    });

    test("decrease removes one", async () => {
        const res = await changeQuantity(product._id, "decrease");

        expect(res.status).toBe(200);
        expectSummary(res.body.data, { items: [[product, 1]] });
    });

    test("decreasing to zero removes the item", async () => {
        await changeQuantity(product._id, "decrease");
        const res = await changeQuantity(product._id, "decrease");

        expect(res.status).toBe(200);
        expectSummary(res.body.data, { items: [] });
        expect((await Cart.findOne({ user: user._id })).items).toHaveLength(0);
    });

    test("returns 400 when increasing past the available stock", async () => {
        await changeQuantity(product._id, "increase");

        const res = await changeQuantity(product._id, "increase");

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Maximum available stock reached");
        expect(await savedQuantity(product._id)).toBe(3);
    });

    test("returns 404 when increasing a product that was deleted", async () => {
        await Product.deleteOne({ _id: product._id });

        const res = await changeQuantity(product._id, "increase");

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Product no longer exists");
    });

    test.each([undefined, "", "double", "INCREASE"])(
        "returns 400 for action %p",
        async (action) => {
            const res = await changeQuantity(product._id, action);

            expect(res.status).toBe(400);
            expect(res.body.message).toBe("Action must be increase or decrease");
        }
    );

    test("returns 400 when the request has no body", async () => {
        const res = await request(app)
            .patch(`/api/cart/items/${product._id}`)
            .set(auth());

        expect(res.status).toBe(400);
        expect(res.body.success).toBe(false);
    });

    test.each(INVALID_IDS)("returns 400 for product ID %p", async (id) => {
        const res = await changeQuantity(id, "increase");

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Invalid product ID");
    });

    test("returns 404 for a product that is not in the cart", async () => {
        const other = await createProduct();

        const res = await changeQuantity(other._id, "increase");

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Product not found in cart");
    });

    test("returns 404 when the user has no cart", async () => {
        const stranger = await createUser();

        const res = await request(app)
            .patch(`/api/cart/items/${product._id}`)
            .set("Authorization", `Bearer ${stranger.token}`)
            .send({ action: "increase" });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Cart not found");
    });
});

describe("DELETE /api/cart/items/:productId", () => {

    let first;
    let second;

    beforeEach(async () => {
        first = await createProduct({ name: "First" });
        second = await createProduct({ name: "Second" });
        await addToCart({ productId: first._id.toString(), quantity: 2 });
        await addToCart({ productId: second._id.toString() });
    });

    test("removes the item whatever its quantity and keeps the others", async () => {
        const res = await removeItem(first._id);

        expect(res.status).toBe(200);
        expect(res.body.message).toBe("Product removed from cart");
        expectSummary(res.body.data, { items: [[second, 1]] });
        expect(await savedQuantity(first._id)).toBe(0);
    });

    test.each(INVALID_IDS)("returns 400 for product ID %p", async (id) => {
        const res = await removeItem(id);

        expect(res.status).toBe(400);
        expect(res.body.message).toBe("Invalid product ID");
    });

    test("returns 404 for a product that is not in the cart", async () => {
        const res = await removeItem(new mongoose.Types.ObjectId());

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Product not found in cart");
    });

    test("returns 404 when removing the same item twice", async () => {
        await removeItem(first._id);

        const res = await removeItem(first._id);

        expect(res.status).toBe(404);
    });

    test("returns 404 when the user has no cart", async () => {
        const stranger = await createUser();

        const res = await request(app)
            .delete(`/api/cart/items/${first._id}`)
            .set("Authorization", `Bearer ${stranger.token}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Cart not found");
    });
});

describe("real-time cart:updated events", () => {

    let emit;
    let to;

    beforeEach(() => {
        emit = jest.fn();
        to = jest.fn(() => ({ emit }));
        app.set("io", { to });
    });

    afterEach(() => {
        app.set("io", undefined);
    });

    test("add, increase, decrease and remove each emit the new summary to the user's room", async () => {
        const product = await createProduct({ stock: 5 });
        const id = product._id.toString();

        const responses = [
            await addToCart({ productId: id }),
            await changeQuantity(id, "increase"),
            await changeQuantity(id, "decrease"),
            await removeItem(id)
        ];

        expect(to).toHaveBeenCalledTimes(4);
        expect(to.mock.calls.every(([room]) => room === `user:${user._id}`)).toBe(true);

        // Each event carries exactly what that request returned
        responses.forEach((res, index) => {
            expect(emit).toHaveBeenNthCalledWith(
                index + 1,
                "cart:updated",
                expect.anything()
            );
            expect(JSON.parse(JSON.stringify(emit.mock.calls[index][1])))
                .toEqual(res.body.data);
        });
    });

    test("reading the cart or a failed change emits nothing", async () => {
        const product = await createProduct({ stock: 1 });

        await request(app).get("/api/cart").set(auth());
        await addToCart({ productId: product._id.toString(), quantity: 5 });
        await changeQuantity(product._id, "increase");

        expect(emit).not.toHaveBeenCalled();
    });
});
