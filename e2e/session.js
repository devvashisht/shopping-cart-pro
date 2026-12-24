// Browser test of login sessions. When the short-lived access token is gone,
// pages get a new one by themselves and the user notices nothing. Logging out
// cancels copied tokens at once, on this device or on all of them.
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

async function login(page, { email, password }) {
    await page.goto(`${BASE_URL}/login`);
    await page.fill("#email", email);
    await page.fill("#password", password);
    await page.click("#login-btn");
    await page.waitForURL("**/products");
}

// What a thief can do with a copied access token
async function profileStatus(token) {
    const response = await fetch(`${BASE_URL}/api/users/profile`, {
        headers: { Authorization: `Bearer ${token}` }
    });

    return response.status;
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
        await login(page, data);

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
        // Usually they share one refresh. A second one follows when the socket
        // is refused just after the first finished; it is harmless.
        assert.ok(refreshes.length === 1 || refreshes.length === 2, `Refreshes: ${refreshes}`);
        assert.ok(
            refreshes.every((status) => status === 200),
            `Refreshes: ${refreshes}`
        );
        step("Cart page with an expired access token: cart and live updates work");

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

        // Logout, with a thief holding a copy of the access token
        await login(page, data);
        const copied = (await cookie("access_token")).value;
        assert.equal(await profileStatus(copied), 200);
        const otherTab = await context.newPage();
        await otherTab.goto(`${BASE_URL}/cart`);
        await cartIsShown(otherTab, 2);
        await page.click("#logout-link");
        await page.waitForURL("**/login");
        assert.equal(await profileStatus(copied), 401);
        step("Logout: a copied access token stops working at once");

        // Its live connection was closed, and that is how it noticed
        await otherTab.waitForURL("**/login?expired=1");
        await otherTab.close();
        // This tab asked for it, so it must not say "your session has expired"
        assert.equal(new URL(page.url()).search, "");
        step("Logout: another open tab goes to login by itself");

        // A second browser context has its own cookies, like another device
        const phone = await (await browser.newContext()).newPage();
        phone.setDefaultTimeout(10000);
        await login(phone, data);
        await phone.goto(`${BASE_URL}/cart`);
        await cartIsShown(phone, 2);
        await login(page, data);
        await expireAccessToken();
        await page.click("#logout-all-link");
        await page.waitForURL("**/login");
        assert.equal(await cookie("refresh_token"), undefined);
        await phone.waitForURL("**/login?expired=1");
        step("Logout on all devices: the other device's open cart goes to login by itself");

        console.log("\nSession test passed.");
    } finally {
        await browser.close();
    }
}

run().catch((error) => {
    console.error("\nSession test failed:", error.message);
    process.exit(1);
});
