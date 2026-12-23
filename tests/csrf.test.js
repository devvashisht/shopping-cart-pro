// CSRF: requests that change something must not come from another site's
// page. The browser adds the login cookie to those by itself, so every
// request here carries a valid cookie. tests/setupEnv.js allows
// http://allowed.example. e2e/csrf.js runs the attack in a real browser.

const request = require("supertest");

const app = require("../app");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createProduct, createUser, PASSWORD } = require("./helpers/factory");

const HOST = "shop.example";

let user;
let cookie;
let product;

beforeAll(connectTestDB);
beforeEach(async () => {
    const created = await createUser();
    user = created.user;
    cookie = `access_token=${created.token}`;
    product = await createProduct();
});
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// A request as a browser sends it from a page on `origin`
function send(method, path, origin) {
    const req = request(app)[method](path).set("Host", HOST).set("Cookie", cookie);
    return origin === undefined ? req : req.set("Origin", origin);
}

const add = (origin) => send("post", "/api/cart/add", origin).send({ productId: product._id });

const totalItems = async () => (await send("get", "/api/cart")).body.data.totalItems;

describe("requests from other sites", () => {
    test.each([
        ["another site", "https://evil.example"],
        ["a subdomain, which SameSite cookies allow", `http://blog.${HOST}`],
        ["another port, which SameSite cookies allow", `http://${HOST}:4000`],
        ["an address that only starts like ours", `http://${HOST}.evil.example`],
        ["a sandboxed frame or a local file", "null"]
    ])("%s can't change the cart", async (_, origin) => {
        const res = await add(origin);

        expect(res.status).toBe(403);
        expect(res.body).toEqual({
            success: false,
            message: "Requests from other sites are not allowed"
        });
        expect(await totalItems()).toBe(0);
    });

    // The easiest attack: a form needs no JavaScript and no CORS preflight
    test("a plain HTML form can't change the cart", async () => {
        const res = await send("post", "/api/cart/add", "https://evil.example")
            .type("form")
            .send({ productId: product._id.toString() });

        expect(res.status).toBe(403);
        expect(await totalItems()).toBe(0);
    });

    test.each([
        ["post", "/api/auth/register"],
        ["post", "/api/auth/login"],
        ["post", "/api/auth/logout"],
        ["post", "/api/cart/add"],
        ["patch", "/api/cart/items/507f1f77bcf86cd799439011"],
        ["delete", "/api/cart/items/507f1f77bcf86cd799439011"],
        ["post", "/no-such-route"]
    ])("%s %s is refused", async (method, path) => {
        const res = await send(method, path, "https://evil.example").send({});

        expect(res.status).toBe(403);
        expect(res.headers["set-cookie"]).toBeUndefined();
    });

    // Otherwise a page could use up a visitor's 10 login attempts for them
    test("don't count toward the visitor's rate limits", async () => {
        const res = await send("post", "/api/auth/login", "https://evil.example").send({});

        expect(res.headers.ratelimit).toBeUndefined();
    });

    // Reading changes nothing, and CORS already hides the answer
    test("may still read, for example by following a link", async () => {
        const res = await send("get", "/api/products", "https://evil.example");

        expect(res.status).toBe(200);
        expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    });
});

describe("requests that are allowed", () => {
    test.each([
        ["our own page", `http://${HOST}`],
        ["our own page over HTTPS", `https://${HOST}`],
        ["a site listed in CORS_ORIGINS", "http://allowed.example"],
        ["a client that isn't a browser, so sends no Origin", undefined]
    ])("%s can change the cart", async (_, origin) => {
        const res = await add(origin);

        expect(res.status).toBe(200);
        expect(await totalItems()).toBe(1);
    });

    test("our own page can log in and out", async () => {
        const login = await send("post", "/api/auth/login", `http://${HOST}`).send({
            email: user.email,
            password: PASSWORD
        });
        const logout = await send("post", "/api/auth/logout", `http://${HOST}`);

        expect(login.status).toBe(200);
        expect(logout.status).toBe(200);
    });
});
