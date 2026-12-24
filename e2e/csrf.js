// Browser test of CSRF (cross-site request forgery): a logged-in user opens
// another site's page, and that page sends requests to our server. The
// browser adds the login cookie by itself, so the server has to notice that
// the request didn't come from our own pages.
// Start the server first (npm run dev), then run: npm run test:e2e:csrf
//
// The other site here is a small server on another port of the same host.
// SameSite cookies don't stop it: to a browser, two ports or two subdomains
// of one domain are the "same site" (but not the same origin).
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js)

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const http = require("node:http");
const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

function step(message) {
    console.log(`✔ ${message}`);
}

// A page that submits a form to our server as soon as it opens. Forms may
// be sent to any site, without CORS and without asking the user.
function attackPage(path, fields) {
    const inputs = Object.entries(fields)
        .map(([name, value]) => `<input type="hidden" name="${name}" value="${value}">`)
        .join("");

    return `<h1>You won a prize!</h1>
        <form method="post" action="${BASE_URL}${path}">${inputs}</form>
        <script>document.forms[0].submit()</script>`;
}

async function startOtherSite(pages) {
    const server = http.createServer((req, res) => {
        res.setHeader("Content-Type", "text/html");
        res.end(pages[req.url] || "");
    });

    await new Promise((resolve) => server.listen(0, resolve));

    return { server, url: `http://${new URL(BASE_URL).hostname}:${server.address().port}` };
}

async function run() {
    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);

    let otherSite;

    try {
        // context.request shares the browser's cookies
        const api = context.request;
        const data = { email: `e2e-csrf-${Date.now()}@example.com`, password: "password123" };
        await api.post(`${BASE_URL}/api/auth/register`, { data: { name: "E2E CSRF", ...data } });
        const login = await api.post(`${BASE_URL}/api/auth/login`, { data });
        assert.equal(login.status(), 200, `Login failed: ${await login.text()}`);

        const products = (await (await api.get(`${BASE_URL}/api/products`)).json()).data;
        const product = products.find((p) => p.stock > 0);
        assert.ok(product, 'No in-stock products. Run "node seedProduct.js" first.');

        const cartItems = async () => {
            const cart = await api.get(`${BASE_URL}/api/cart`);
            assert.equal(cart.status(), 200, "The user should still be logged in");
            return (await cart.json()).data.totalItems;
        };

        otherSite = await startOtherSite({
            "/add": attackPage("/api/cart/add", { productId: product._id }),
            "/logout": attackPage("/api/auth/logout", {})
        });

        const page = await context.newPage();

        // Opens a page of the other site; returns our server's answer to its form
        async function attack(path) {
            const [answer] = await Promise.all([
                page.waitForResponse((r) => r.request().method() === "POST"),
                page.goto(otherSite.url + path).catch(() => {}) // the form navigates away
            ]);

            return answer;
        }

        const add = await attack("/add");
        const sent = await add.request().allHeaders();
        assert.match(sent.cookie || "", /access_token=/, "The browser should send the cookie");
        step("The other site's form reached our server with the user's login cookie");

        assert.equal(await cartItems(), 0, "Another site added a product to the cart");
        assert.equal(add.status(), 403);
        step("Adding to the cart from another site: refused, the cart is still empty");

        const logout = await attack("/logout");
        assert.equal(logout.status(), 403, "Another site logged the user out");
        await cartItems();
        step("Logging out from another site: refused, the user is still logged in");

        // The same change from our own page
        await page.goto(`${BASE_URL}/login`);
        const own = await page.evaluate(async (productId) => {
            const response = await fetch("/api/cart/add", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ productId })
            });
            return response.status;
        }, product._id);
        assert.equal(own, 200);
        assert.equal(await cartItems(), 1);
        step("Adding to the cart from our own page: works");

        console.log("\nCSRF test passed.");
    } finally {
        otherSite?.server.close();
        await browser.close();
    }
}

run().catch((error) => {
    console.error("\nCSRF test failed:", error.message);
    process.exit(1);
});
