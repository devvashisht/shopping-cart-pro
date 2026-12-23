// Browser test of login renewal: when the short-lived access token is gone,
// pages get a new one by themselves and the user notices nothing.
// Start the server first (npm run dev), then run: npm run test:e2e:session
//
// Deleting the access_token cookie stands for its 15 minutes being over: the
// browser does the same when the cookie expires.
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js)

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const REFRESH = "**/api/auth/refresh";

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

function step(message) {
    console.log(`✔ ${message}`);
}

async function run() {
    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);

    // Every answer to a refresh, from any tab
    const refreshes = [];
    context.on("response", (response) => {
        if (response.url().endsWith("/api/auth/refresh")) refreshes.push(response.status());
    });

    const expireAccessToken = () => context.clearCookies({ name: "access_token" });
    const cookie = async (name) =>
        (await context.cookies(`${BASE_URL}/api/auth`)).find((c) => c.name === name);

    const cartIsShown = (page, items) =>
        page.locator("#total-items", { hasText: new RegExp(`^${items}$`) }).waitFor();

    try {
        const data = { email: `e2e-session-${Date.now()}@example.com`, password: "password123" };
        await context.request.post(`${BASE_URL}/api/auth/register`, {
            data: { name: "E2E Session", ...data }
        });

        const page = await context.newPage();
        await page.goto(`${BASE_URL}/login`);
        await page.fill("#email", data.email);
        await page.fill("#password", data.password);
        await page.click("#login-btn");
        await page.waitForURL("**/products");

        const refreshCookie = await cookie("refresh_token");
        assert.ok(refreshCookie, "Login should set the refresh_token cookie");
        assert.equal(refreshCookie.httpOnly, true);
        assert.equal(refreshCookie.path, "/api/auth");
        step("Login set a refresh token that only /api/auth receives");

        // A click after the access token expired: same page, no login
        await expireAccessToken();
        const button = page.locator(".add-to-cart-btn:not([disabled])").first();
        assert.ok(await button.count(), 'No in-stock products. Run "node seedProduct.js" first.');
        const productId = await button.getAttribute("data-product-id");
        await button.click();
        await page.locator(`#message-${productId}`, { hasText: /added/i }).waitFor();
        assert.deepEqual(refreshes, [200]);
        assert.ok(await cookie("access_token"), "The page should have a new access token");
        assert.notEqual((await cookie("refresh_token")).value, refreshCookie.value);
        step("Add to cart with an expired access token: renewed by itself, product added");

        // The page's own request and its socket both find the token missing
        await expireAccessToken();
        refreshes.length = 0;
        await page.goto(`${BASE_URL}/cart`);
        await cartIsShown(page, 1);
        await page.locator("#cart-count", { hasText: /^1$/ }).waitFor();
        assert.deepEqual(refreshes, [200], "One page should refresh once");
        step("Cart page with an expired access token: cart and live updates work, one refresh");

        // Hold every tab's refresh until all have sent one, so that they
        // really arrive with the same refresh token
        const tabs = [page, await context.newPage(), await context.newPage()];
        await expireAccessToken();
        refreshes.length = 0;
        const held = [];
        await context.route(REFRESH, async (route) => {
            held.push(route);
            if (held.length === tabs.length) await Promise.all(held.map((r) => r.continue()));
        });
        await Promise.all(tabs.map((tab) => tab.goto(`${BASE_URL}/cart`)));
        await Promise.all(tabs.map((tab) => cartIsShown(tab, 1)));
        await context.unroute(REFRESH);
        assert.deepEqual(refreshes, [200, 200, 200]);
        step("Three tabs renewing at the same moment: all stay logged in");

        // The server has a problem: that says nothing about the login
        await Promise.all(tabs.slice(1).map((tab) => tab.close()));
        await expireAccessToken();
        await context.route(REFRESH, (route) => route.fulfill({ status: 503, body: "" }));
        await page.click("button[data-action='increase']");
        await page.locator("#cart-message", { hasText: "Unable to renew your login" }).waitFor();
        assert.equal(new URL(page.url()).pathname, "/cart");
        await context.unroute(REFRESH);
        await page.click("button[data-action='increase']");
        await cartIsShown(page, 2);
        step("Refresh failed with a server error: still logged in, and the next click worked");

        // The session is over: only now does the user see the login page
        await context.clearCookies();
        await page.goto(`${BASE_URL}/cart`);
        await page.waitForURL("**/login?expired=1");
        step("Without a refresh token: sent to login");

        console.log("\nSession test passed.");
    } finally {
        await browser.close();
    }
}

run().catch((error) => {
    console.error("\nSession test failed:", error.message);
    process.exit(1);
});
