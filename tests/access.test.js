// Who may call which API route, and that no user reaches another user's data.

const fs = require("node:fs");
const path = require("node:path");
const request = require("supertest");
const mongoose = require("mongoose");

const app = require("../app");
const Cart = require("../models/Cart");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser, createProduct } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// A new route has to be added here, so someone decides who may call it
const ACCESS = {
    "POST /api/auth/register": "anyone",
    "POST /api/auth/login": "anyone",
    "POST /api/auth/refresh": "anyone",
    "POST /api/auth/logout": "anyone",
    "POST /api/auth/logout-all": "user",
    "POST /api/auth/verify-email": "anyone",
    "POST /api/auth/verify-email/resend": "user",
    "POST /api/auth/forgot-password": "anyone",
    "POST /api/auth/reset-password": "anyone",
    "GET /api/users/profile": "user",
    "GET /api/users/admin": "admin",
    "GET /api/products/": "anyone",
    "GET /api/products/:id": "anyone",
    "POST /api/products/": "admin",
    "PATCH /api/products/:id": "admin",
    "DELETE /api/products/:id": "admin",
    "GET /api/cart/": "user",
    "POST /api/cart/add": "user",
    "PATCH /api/cart/items/:productId": "user",
    "DELETE /api/cart/items/:productId": "user"
};

const MOUNTED_AT = {
    "authRoutes.js": "/api/auth",
    "userRoutes.js": "/api/users",
    "productRoutes.js": "/api/products",
    "cartRoutes.js": "/api/cart"
};

const routesIn = (file) =>
    require(`../routes/${file}`)
        .stack.filter((layer) => layer.route)
        .flatMap(({ route }) =>
            Object.keys(route.methods).map((method) => [method.toUpperCase(), route.path])
        );

test("every API route is in the list above", () => {
    const files = fs.readdirSync(path.join(__dirname, "../routes"));
    expect(files.sort()).toEqual(
        [...Object.keys(MOUNTED_AT), "healthRoutes.js", "pageRoutes.js"].sort()
    );

    const found = Object.entries(MOUNTED_AT).flatMap(([file, prefix]) =>
        routesIn(file).map(([method, route]) => `${method} ${prefix}${route}`)
    );

    expect(found.sort()).toEqual(Object.keys(ACCESS).sort());
});

// The CSRF check skips GET, so a page must never change anything
test("pages are GET only", () => {
    const methods = routesIn("pageRoutes.js").map(([method]) => method);

    expect(new Set(methods)).toEqual(new Set(["GET"]));
});

const routesFor = (...levels) => Object.keys(ACCESS).filter((r) => levels.includes(ACCESS[r]));

function call(route, token) {
    const [method, url] = route.split(" ");
    const id = new mongoose.Types.ObjectId().toString();
    const req = request(app)[method.toLowerCase()](url.replace(/:\w+/, id));

    return token ? req.set("Authorization", `Bearer ${token}`) : req;
}

test.each(routesFor("user", "admin"))("%s: 401 without a login", async (route) => {
    expect((await call(route)).status).toBe(401);
});

// Without a body: the role is checked before the input
test.each(routesFor("admin"))("%s: 403 for a customer", async (route) => {
    const { token } = await createUser();

    expect((await call(route, token)).status).toBe(403);
});

describe("two users", () => {
    let me;
    let other;
    let product;
    let othersCart;

    beforeEach(async () => {
        me = await createUser();
        other = await createUser();
        product = await createProduct({ stock: 50 });
        await Cart.create({
            user: other.user._id,
            items: [{ product: product._id, quantity: 7 }]
        });
        othersCart = await Cart.findOne({ user: other.user._id }).lean();
    });

    // Every name an attacker might try for "act as this user"
    const asOther = () => {
        const id = other.user._id.toString();
        return { user: id, userId: id, id, _id: id, sub: id, cart: othersCart._id.toString() };
    };

    const mine = (req) => req.set("Authorization", `Bearer ${me.token}`).query(asOther());

    const expectOthersCartUnchanged = async () =>
        expect(await Cart.findOne({ user: other.user._id }).lean()).toEqual(othersCart);

    test("the profile is always my own", async () => {
        const res = await mine(request(app).get("/api/users/profile"));

        expect(res.body.user._id).toBe(me.user._id.toString());
    });

    test("the cart is always my own", async () => {
        const res = await mine(request(app).get("/api/cart"));

        expect(res.status).toBe(200);
        expect(res.body.data.items).toEqual([]);
    });

    test("adding goes to my own cart", async () => {
        const res = await mine(request(app).post("/api/cart/add")).send({
            ...asOther(),
            productId: product._id.toString()
        });

        expect(res.status).toBe(200);
        expect(res.body.data.totalItems).toBe(1);
        await expectOthersCartUnchanged();
    });

    test("I can't change or remove what is only in the other cart", async () => {
        const url = `/api/cart/items/${product._id}`;

        for (const action of ["increase", "decrease"]) {
            const res = await mine(request(app).patch(url)).send({ ...asOther(), action });
            expect(res.status).toBe(404);
        }
        expect((await mine(request(app).delete(url)).send(asOther())).status).toBe(404);
        await expectOthersCartUnchanged();
    });
});
