
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../app");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createProduct } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

describe("GET /api/products", () => {

    test("returns an empty list when there are no products", async () => {
        const res = await request(app).get("/api/products");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            success: true,
            count: 0,
            data: []
        });
    });

    test("returns every product with name, image, price and stock, newest first", async () => {
        await createProduct({
            name: "Older",
            createdAt: new Date("2026-01-01")
        });
        await createProduct({
            name: "Newer",
            price: 2499,
            stock: 0,
            createdAt: new Date("2026-06-01")
        });

        const res = await request(app).get("/api/products");

        expect(res.status).toBe(200);
        expect(res.body.count).toBe(2);
        expect(res.body.data.map(p => p.name)).toEqual(["Newer", "Older"]);
        expect(res.body.data[0]).toMatchObject({
            name: "Newer",
            image: expect.any(String),
            price: 2499,
            stock: 0
        });
    });

    test("is public (no token needed)", async () => {
        const res = await request(app).get("/api/products");

        expect(res.status).toBe(200);
    });
});

describe("GET /api/products/:id", () => {

    test("returns one product", async () => {
        const product = await createProduct({ name: "Headphones", price: 1499 });

        const res = await request(app).get(`/api/products/${product._id}`);

        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({
            _id: product._id.toString(),
            name: "Headphones",
            price: 1499
        });
    });

    test("returns 404 for a valid ID that does not exist", async () => {
        const id = new mongoose.Types.ObjectId();

        const res = await request(app).get(`/api/products/${id}`);

        expect(res.status).toBe(404);
        expect(res.body).toEqual({
            success: false,
            message: "Product not found"
        });
    });

    test.each(["123", "not-an-id", "zzzzzzzzzzzzzzzzzzzzzzzz"])(
        "returns 400 for invalid ID %p",
        async (id) => {
            const res = await request(app).get(`/api/products/${id}`);

            expect(res.status).toBe(400);
            expect(res.body.message).toBe("Invalid product ID");
        }
    );
});
