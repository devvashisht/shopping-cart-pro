// Compression and Cache-Control: what may be stored by browsers, for how
// long, and which responses are sent compressed.

const fs = require("fs");
const os = require("os");
const path = require("path");
const request = require("supertest");

const app = require("../app");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createProduct, createUser } = require("./helpers/factory");

const ONE_YEAR = "public, max-age=31536000, immutable";

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// Local scripts and styles a page loads (Socket.IO serves its own client)
function assetUrls(html) {
    return [...html.matchAll(/(?:src|href)="(\/(?:js|css)\/[^"]+)"/g)].map((match) => match[1]);
}

describe("compression", () => {
    test.each(["br", "gzip"])("compresses a stylesheet with %s", async (encoding) => {
        const res = await request(app)
            .get("/css/style.css")
            .set("Accept-Encoding", encoding)
            .buffer(false);

        expect(res.status).toBe(200);
        expect(res.headers["content-encoding"]).toBe(encoding);
        expect(res.headers.vary).toMatch(/Accept-Encoding/i);
    });

    test("compresses pages", async () => {
        const res = await request(app).get("/login").set("Accept-Encoding", "gzip");

        expect(res.headers["content-encoding"]).toBe("gzip");
        expect(res.text).toContain("<title>Login</title>");
    });

    test("compresses a long product list", async () => {
        for (let i = 0; i < 10; i++) await createProduct();

        const res = await request(app).get("/api/products").set("Accept-Encoding", "gzip");

        expect(res.headers["content-encoding"]).toBe("gzip");
        expect(res.body.count).toBe(10);
    });

    test("sends plain bytes to a client that can't decompress", async () => {
        const res = await request(app).get("/css/style.css").set("Accept-Encoding", "identity");

        expect(res.headers["content-encoding"]).toBeUndefined();
    });

    test("leaves tiny responses alone", async () => {
        const res = await request(app).get("/api/products").set("Accept-Encoding", "gzip");

        expect(res.headers["content-encoding"]).toBeUndefined();
    });
});

describe("static files", () => {
    test.each(["/login", "/register", "/cart", "/products"])(
        "every script and style on %s has a versioned URL, cached for a year",
        async (page) => {
            const urls = assetUrls((await request(app).get(page)).text);
            expect(urls.length).toBeGreaterThanOrEqual(4);

            for (const url of urls) {
                expect(url).toMatch(/\?v=[0-9a-f]{12}$/);

                const res = await request(app).get(url);
                expect(res.status).toBe(200);
                expect(res.headers["cache-control"]).toBe(ONE_YEAR);
            }
        }
    );

    // No version, or another release's version: storing this file for a year
    // under that URL could pin the wrong content
    test.each(["/css/style.css", "/css/style.css?v=000000000000", "/css/style.css?v=a&v=b"])(
        "%s must be revalidated",
        async (url) => {
            const res = await request(app).get(url);

            expect(res.status).toBe(200);
            expect(res.headers["cache-control"]).toBe("no-cache");
        }
    );

    test("an unchanged file is answered with an empty 304", async () => {
        const first = await request(app).get("/css/style.css");
        expect(first.headers.etag).toBeDefined();

        const second = await request(app)
            .get("/css/style.css")
            .set("If-None-Match", first.headers.etag);

        expect(second.status).toBe(304);
        expect(second.text).toBe("");
    });

    test("a missing file is never cached for long", async () => {
        const res = await request(app).get("/js/missing.js?v=000000000000");

        expect(res.status).toBe(404);
        expect(res.headers["cache-control"]).toBe("no-cache");
    });
});

describe("pages and API", () => {
    test("pages are revalidated, so a deploy's new asset URLs are seen", async () => {
        const res = await request(app).get("/login");

        expect(res.headers["cache-control"]).toBe("no-cache");
    });

    test("API responses are never stored", async () => {
        const { token } = await createUser();
        const cart = await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`);
        const refused = await request(app).get("/api/cart");

        expect(cart.status).toBe(200);
        expect(cart.headers["cache-control"]).toBe("no-store");
        expect(refused.status).toBe(401);
        expect(refused.headers["cache-control"]).toBe("no-store");
    });
});

describe("fileVersion", () => {
    let dir;

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), "assets-"));
    });

    afterEach(() => {
        fs.rmSync(dir, { recursive: true });
    });

    test("changes when the content changes, without a restart", () => {
        const { fileVersion } = require("../utils/assets");
        const file = path.join(dir, "a.css");

        fs.writeFileSync(file, "a { color: red }");
        const before = fileVersion(file);
        expect(fileVersion(file)).toBe(before);

        fs.writeFileSync(file, "a { color: green }");
        expect(fileVersion(file)).not.toBe(before);
    });

    test("depends only on the content, so every server agrees", () => {
        const { fileVersion } = require("../utils/assets");
        const [one, two] = ["one.css", "two.css"].map((name) => path.join(dir, name));

        fs.writeFileSync(one, "same");
        fs.writeFileSync(two, "same");
        fs.utimesSync(two, new Date(0), new Date(0));

        expect(fileVersion(two)).toBe(fileVersion(one));
    });
});
