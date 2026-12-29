const request = require("supertest");

const app = require("../app");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createProduct } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

describe("page routes", () => {
    test("/ redirects to /products", async () => {
        const res = await request(app).get("/");

        expect(res.status).toBe(302);
        expect(res.headers.location).toBe("/products");
    });

    test("GET /api/health returns the status message", async () => {
        const res = await request(app).get("/api/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            success: true,
            message: "Shopping Cart API is running"
        });
    });

    test("/products lists products with name, image, price, stock and an Add to Cart button", async () => {
        const product = await createProduct({ name: "USB Hub", price: 599, stock: 30 });

        const res = await request(app).get("/products");

        expect(res.status).toBe(200);
        expect(res.type).toBe("text/html");
        expect(res.text).toContain("USB Hub");
        expect(res.text).toContain(product.image);
        expect(res.text).toContain("599");
        expect(res.text).toContain("30");
        expect(res.text).toContain(`data-product-id="${product._id}"`);
    });

    test("/products escapes product text", async () => {
        await createProduct({ name: "<script>alert(1)</script>" });

        const res = await request(app).get("/products");

        expect(res.text).not.toContain("<script>alert(1)</script>");
        expect(res.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    });

    // Without a method, a browser whose script didn't load puts the password in
    // the page's address, and from there in the server log
    test.each([
        "/login",
        "/register",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
        "/admin/products"
    ])("%s never sends its form as a GET", async (path) => {
        const res = await request(app).get(path);

        expect(res.text.match(/<form[^>]*>/g)).toEqual([expect.stringContaining('method="post"')]);
    });

    test.each([
        "/cart",
        "/login",
        "/register",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
        "/admin/products"
    ])("%s renders", async (path) => {
        const res = await request(app).get(path);

        expect(res.status).toBe(200);
        expect(res.type).toBe("text/html");
    });

    // Anyone can open the page. The API checks who changes something.
    test("the admin page itself contains no products", async () => {
        await createProduct({ name: "Secret Gadget" });

        const res = await request(app).get("/admin/products");

        expect(res.status).toBe(200);
        expect(res.text).not.toContain("Secret Gadget");
    });

    test("the link to it is hidden until the script finds an admin", async () => {
        const res = await request(app).get("/products");

        expect(res.text).toMatch(/<a href="\/admin\/products" data-auth="admin" hidden>/);
    });

    test("every page loads session.js and has both guest and user nav links", async () => {
        const res = await request(app).get("/cart");

        expect(res.text).toMatch(/<script src="\/js\/session\.js\?v=[0-9a-f]{12}"><\/script>/);
        expect(res.text).toContain('data-auth="guest"');
        expect(res.text).toContain('id="nav-user-name"');
        expect(res.text).toContain('id="logout-all-link"');
        expect(res.text).toContain('id="cart-count"');
    });

    test.each(["/socket-test", "/ejs-test", "/js/socket-test.js"])(
        "removed test page %s returns 404",
        async (path) => {
            const res = await request(app).get(path);

            expect(res.status).toBe(404);
        }
    );
});
