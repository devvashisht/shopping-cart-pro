// End-to-end check of the shopping flow in the installed Google Chrome.
// Start the server first (npm run dev), then run: npm run test:e2e
//
// Env options:
//   BASE_URL=http://localhost:3000   server to test
//   HEADLESS=1                       hide the browser window
//   SLOW_MO=250                      delay (ms) between actions, to watch it

require("dotenv").config();

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 1000));

function step(message) {
    console.log(`✔ ${message}`);
}

async function checkServer() {
    try {
        await fetch(BASE_URL);
    } catch {
        throw new Error(`Server not reachable at ${BASE_URL}. Start it with "npm run dev" first.`);
    }
}

async function run() {
    await checkServer();

    const browser = await chromium.launch({
        channel: "chrome",
        headless,
        slowMo
    });

    // One context so both tabs share the same localStorage (logged-in user)
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);

    const page = await context.newPage();

    // Surface browser-side errors in the terminal
    context.on("weberror", (error) => {
        console.error("Browser error:", error.error().message);
    });

    let liveCartPage;

    const email = `e2e-${Date.now()}@example.com`;
    const password = "password123";

    try {
        // 1. Register
        await page.goto(`${BASE_URL}/register`);
        await page.fill("#name", "E2E User");
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click("#register-btn");
        await page.waitForURL("**/login");
        step(`Registered ${email}`);

        // 2. Login
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click("#login-btn");
        await page.waitForURL("**/products");

        // The token is in a cookie the browser sends but scripts can't read
        const cookie = await loginCookie(context);
        assert.ok(cookie, "Login should set the access_token cookie");
        assert.equal(cookie.httpOnly, true);
        assert.equal(cookie.sameSite, "Strict");

        // This callback runs in the page, so it uses browser globals
        /* global document */
        const visibleToScripts = await page.evaluate(() =>
            JSON.stringify([document.cookie, { ...localStorage }, { ...sessionStorage }])
        );
        assert.ok(
            !visibleToScripts.includes(cookie.value),
            "Page scripts must not be able to read the token"
        );
        step("Token is in an httpOnly cookie; page scripts can't read it");

        // Nav shows the signed-in user instead of Login / Register
        await page.locator("#nav-user-name", { hasText: "E2E User" }).waitFor();
        assert.equal(await page.locator("nav a[href='/login']").isHidden(), true);
        assert.equal(await page.locator("#logout-link").isVisible(), true);
        step('Logged in; nav shows "Hi, E2E User" and Logout');

        // Second tab that stays on the cart page and must update live
        liveCartPage = await context.newPage();
        await liveCartPage.goto(`${BASE_URL}/cart`);
        await liveCartPage
            .locator("#cart-items", { hasText: "Your shopping cart is empty." })
            .waitFor();
        await page.bringToFront();
        step("Opened a second tab on the empty cart");

        // 3. Add the first in-stock product
        const addButton = page.locator(".add-to-cart-btn:not([disabled])").first();
        assert.ok(
            await addButton.count(),
            'No in-stock products. Run "node seedProduct.js" first.'
        );

        const productId = await addButton.getAttribute("data-product-id");
        const productName = (
            await page
                .locator(".product-card", { has: addButton })
                .locator("h3")
                .first()
                .textContent()
        ).trim();

        await addButton.click();

        const message = page.locator(`#message-${productId}`);
        await message.filter({ hasText: /\S/ }).waitFor();
        assert.equal(
            await message.evaluate((el) => el.style.color),
            "green",
            `Add to cart failed: ${await message.textContent()}`
        );
        step(`Added "${productName}" to cart`);

        // Real-time: badge on this tab and the other tab's cart update without reload
        await page.locator("#cart-count", { hasText: /^1$/ }).waitFor();
        await liveCartPage.locator(".cart-item", { hasText: productName }).waitFor();
        await assertTotalItems(liveCartPage, "1");
        step("Second tab and nav badge updated live over Socket.IO");

        // 4. Cart shows the item
        await page.click("nav a[href='/cart']");
        await page.waitForURL("**/cart");

        const cartItem = page.locator(".cart-item", { hasText: productName });
        await cartItem.waitFor();
        await assertTotalItems(page, "1");
        step("Cart shows 1 item");

        // 5. Increase quantity
        await cartItem.locator("button[data-action='increase']").click();
        await assertTotalItems(page, "2");
        await assertTotalItems(liveCartPage, "2");
        step("Increased quantity to 2 (both tabs)");

        // 6. Decrease quantity
        await page
            .locator(".cart-item", { hasText: productName })
            .locator("button[data-action='decrease']")
            .click();
        await assertTotalItems(page, "1");
        step("Decreased quantity to 1");

        // 7. Remove item
        await page
            .locator(".cart-item", { hasText: productName })
            .locator("button[data-action='remove']")
            .click();
        await page.locator("#cart-items", { hasText: "Your shopping cart is empty." }).waitFor();
        await assertTotalItems(page, "0");
        await liveCartPage
            .locator("#cart-items", { hasText: "Your shopping cart is empty." })
            .waitFor();
        assert.equal(
            await page.locator("#cart-count").isHidden(),
            true,
            "Cart badge should hide when the cart is empty"
        );
        step("Removed item; cart is empty in both tabs");

        // 8. A token the server rejects (bad signature, not yet expired),
        //    with no refresh token to replace it (e2e/session.js covers that),
        //    must clear the session and send the user to login
        await liveCartPage.close();
        const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
        const forged = [
            encode({ alg: "HS256", typ: "JWT" }),
            encode({
                sub: "000000000000000000000000",
                exp: Math.floor(Date.now() / 1000) + 3600
            }),
            "invalid-signature"
        ].join(".");
        await context.clearCookies({ name: "refresh_token" });
        await context.addCookies([{ ...cookie, value: forged }]);
        await page.goto(`${BASE_URL}/cart`);
        await page.waitForURL("**/login?expired=1");
        await page.locator("#auth-message", { hasText: "Your session has expired" }).waitFor();
        assert.equal(
            await page.evaluate(() => localStorage.getItem("user")),
            null,
            "The page should forget the user after a refused token"
        );
        assert.equal(await page.locator("nav a[href='/login']").isVisible(), true);
        step("Rejected token: session cleared, redirected to login with a message");

        // 9. Logging in replaces the refused cookie; logout deletes it
        await page.fill("#email", email);
        await page.fill("#password", password);
        await page.click("#login-btn");
        await page.waitForURL("**/products");
        await page.click("#logout-link");
        await page.waitForURL("**/login");
        assert.equal(await loginCookie(context), undefined, "Logout should delete the cookie");
        assert.equal(await page.locator("nav a[href='/login']").isVisible(), true);
        step("Logout deleted the cookie");

        // 10. / opens the product list
        await page.goto(BASE_URL);
        await page.waitForURL("**/products");
        step("/ redirects to /products");

        console.log("\nE2E flow passed.");
    } catch (error) {
        const screenshot = "e2e/failure.png";
        await page.screenshot({ path: screenshot, fullPage: true });
        console.error(`Screenshot saved to ${screenshot}`);
        throw error;
    } finally {
        await browser.close();
    }
}

async function loginCookie(context) {
    return (await context.cookies(BASE_URL)).find((c) => c.name === "access_token");
}

async function assertTotalItems(page, expected) {
    await page.locator("#total-items", { hasText: new RegExp(`^${expected}$`) }).waitFor();
}

run().catch((error) => {
    console.error("\nE2E flow failed:", error.message);
    process.exit(1);
});
