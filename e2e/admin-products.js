// Browser test of the admin page: a customer can't use it, makeAdmin.js opens
// it, and products that are added, edited and deleted there change in the shop
// and in another user's cart.
// Start the server first (npm run dev), then run: npm run test:e2e:admin
//
// It reads the email that confirms the address from the folder where the
// server saves it, and runs makeAdmin.js with the same .env, so the server must
// run in this folder and without SMTP_URL. At the end it takes the admin role
// away again and deletes its product.
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js), MAIL_DIR

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const path = require("node:path");
const { chromium } = require("playwright-core");

const { linkSentTo } = require("./helpers/mail");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

// Not a fixed one: for a moment this user is an admin of a real database
const PASSWORD = crypto.randomBytes(16).toString("hex");

const makeAdmin = (...args) =>
    execFileSync(process.execPath, [path.join(__dirname, "../makeAdmin.js"), ...args], {
        encoding: "utf8",
        stdio: "pipe"
    });

function step(message) {
    console.log(`✔ ${message}`);
}

async function run() {
    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });
    const stamp = Date.now();
    const adminEmail = `e2e-admin-${stamp}@example.com`;
    // Would be bold, or run a script, if a page put it in as HTML
    const productName = `<b>Lamp</b><img src=x onerror=alert(1)> ${stamp}`;
    let isAdmin = false;
    let productId;
    let admin;

    try {
        const errors = [];

        // A logged-in user in a browser of its own
        async function newUser(email) {
            const context = await browser.newContext();
            context.setDefaultTimeout(10000);
            const page = await context.newPage();
            page.on("pageerror", (error) => errors.push(error.message));

            const registered = await context.request.post(`${BASE_URL}/api/auth/register`, {
                data: { name: "E2E Admin", email, password: PASSWORD }
            });
            assert.equal(registered.status(), 201);
            await logIn(page, email);
            return { context, page };
        }

        async function logIn(page, email) {
            await page.goto(`${BASE_URL}/login`);
            await page.fill("#email", email);
            await page.fill("#password", PASSWORD);
            await page.click("#login-btn");
            await page.waitForURL("**/products");
        }

        const message = (page, text) =>
            page.locator("#admin-message").filter({ hasText: text }).waitFor();

        admin = await newUser(adminEmail);
        const { page } = admin;
        const adminLink = page.getByRole("link", { name: "Manage products" });

        assert.equal(await adminLink.isVisible(), false);
        await page.goto(`${BASE_URL}/admin/products`);
        await message(page, "not authorized");
        assert.equal(await page.locator("#admin-content").isVisible(), false);
        step("A customer sees no link, and the page refuses them");

        assert.throws(() => makeAdmin(adminEmail), /hasn't confirmed/);
        await page.goto(BASE_URL + (await linkSentTo(adminEmail, "/verify-email")));
        await page.click("#verify-btn");
        await page.getByText("Your email address is confirmed").waitFor();
        isAdmin = true;
        makeAdmin(adminEmail);
        step("makeAdmin.js refuses an unconfirmed address, and accepts it once confirmed");

        await admin.context.clearCookies();
        await logIn(page, adminEmail);
        await adminLink.click();
        await page.locator("#admin-content").waitFor();

        await page.fill("#name", productName);
        await page.fill("#image", `${BASE_URL}/lamp.jpg`.replace(/^https?/, "https"));
        await page.fill("#price", "100");
        await page.fill("#stock", "5");
        await page.fill("#description", "Made by a test");
        await page.click("#save-btn");
        await message(page, "Product added");

        const row = page.locator("#product-rows tr").filter({ hasText: String(stamp) });
        productId = await row.getAttribute("data-product-id");
        assert.ok((await row.textContent()).includes(productName), "The name should be text");
        step("Added a product; HTML in its name is shown as text");

        const customer = await newUser(`e2e-shopper-${stamp}@example.com`);
        const total = customer.page.locator("#total-price");
        await customer.page.click(`button[data-product-id="${productId}"]`);
        await customer.page.locator(`#message-${productId}`).filter({ hasText: "added" }).waitFor();
        await customer.page.goto(`${BASE_URL}/cart`);
        await total.filter({ hasText: "₹100.00" }).waitFor();
        step("Another user finds it in the shop and puts it in the cart");

        // Changed by someone else while the form is open
        await row.getByRole("button", { name: "Edit" }).click();
        const elsewhere = await admin.context.request.patch(
            `${BASE_URL}/api/products/${productId}`,
            { data: { stock: 3 } }
        );
        assert.equal(elsewhere.status(), 200);
        await page.fill("#price", "250.5");
        await page.click("#save-btn");
        await message(page, "Product saved");

        const { data: saved } = await (
            await page.request.get(`${BASE_URL}/api/products/${productId}`)
        ).json();
        assert.deepEqual(
            [saved.name, saved.price, saved.stock, saved.description],
            [productName, 250.5, 3, "Made by a test"]
        );
        await customer.page.reload();
        await total.filter({ hasText: "₹250.50" }).waitFor();
        step("A new price shows in the cart; the stock saved meanwhile is kept");

        page.once("dialog", (dialog) => dialog.dismiss());
        await row.getByRole("button", { name: "Delete" }).click();
        assert.equal(await row.count(), 1);
        page.once("dialog", (dialog) => dialog.accept());
        await row.getByRole("button", { name: "Delete" }).click();
        await message(page, "Product deleted");
        await row.waitFor({ state: "detached" });
        productId = undefined;
        await customer.page.reload();
        await customer.page.getByText("Your shopping cart is empty").waitFor();
        step("Deleted it after a question; it is gone from the list and the cart");

        makeAdmin(adminEmail, "--remove");
        isAdmin = false;
        await page.fill("#name", "Too late");
        await page.fill("#image", "https://example.com/late.jpg");
        await page.fill("#price", "1");
        await page.fill("#stock", "1");
        await page.click("#save-btn");
        await message(page, "not authorized");
        step("Without the role, the page that is still open can't change anything");

        assert.deepEqual(errors, [], "Page errors");
        console.log("\nAdmin products test passed.");
    } finally {
        // Also after a failure: leave no product and no admin behind
        if (productId) {
            await admin.context.request.delete(`${BASE_URL}/api/products/${productId}`);
        }

        if (isAdmin) {
            makeAdmin(adminEmail, "--remove");
        }

        await browser.close();
    }
}

run().catch((error) => {
    console.error(`\n✘ ${error.message}`);
    process.exitCode = 1;
});
