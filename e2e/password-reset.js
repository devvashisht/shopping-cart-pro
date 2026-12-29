// Browser test of a forgotten password: ask for a link, open it from the
// email, choose a new password, and see every other login end.
// Start the server first (npm run dev), then run: npm run test:e2e:reset
//
// It reads the emails from the folder where the server saves them, so the
// server must run in this folder and without SMTP_URL.
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js), MAIL_DIR

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

const { linkSentTo } = require("./helpers/mail");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

function step(message) {
    console.log(`✔ ${message}`);
}

async function run() {
    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });

    try {
        const errors = [];
        const urls = [];

        // A browser of its own, with its own cookies
        async function newBrowser() {
            const context = await browser.newContext();
            context.setDefaultTimeout(10000);
            context.on("request", (req) => urls.push(req.url()));
            const page = await context.newPage();
            page.on("pageerror", (error) => errors.push(error.message));
            return { context, page };
        }

        async function logIn(page, password) {
            await page.goto(`${BASE_URL}/login`);
            await page.fill("#email", email);
            await page.fill("#password", password);
            await page.click("#login-btn");
        }

        // Returns the answer on the page
        async function askForLink(page, address) {
            await page.goto(`${BASE_URL}/login`);
            await page.click("text=Forgot your password?");
            await page.fill("#email", address);
            await page.click("#forgot-form button");
            await page.locator("#password-message.success-message").waitFor();
            return page.textContent("#password-message");
        }

        async function choosePassword(page, password) {
            await page.fill("#password", password);
            await page.click("#reset-form button");
        }

        const email = `e2e-reset-${Date.now()}@example.com`;
        const user = await newBrowser();
        const other = await newBrowser();
        const { page } = user;

        const registered = await user.context.request.post(`${BASE_URL}/api/auth/register`, {
            data: { name: "E2E Reset", email, password: "old password" }
        });
        assert.equal(registered.status(), 201);

        for (const login of [user, other]) {
            await logIn(login.page, "old password");
            await login.page.waitForURL("**/products");
        }
        await other.page.goto(`${BASE_URL}/cart`);
        await other.page.locator("#nav-user-name").waitFor();
        step("Logged in with the old password in two browsers");

        const answer = await askForLink(page, email);
        const first = await linkSentTo(email, "/reset-password");
        assert.equal(await askForLink(page, `nobody-${email}`), answer);
        step("Asked for a link; an email nobody has gets the same answer");

        await page.goto(BASE_URL + first);
        await choosePassword(page, "new password");
        await page.getByText("Your password is changed").waitFor();
        assert.equal(
            page.url(),
            `${BASE_URL}/reset-password`,
            "The token should leave the address"
        );
        await page.locator("[data-auth='guest']").first().waitFor();
        step("Chose a new password; this browser is logged out and stays on the page");

        await other.page.waitForURL("**/login?expired=1");
        step("The other browser went to login by itself");

        await logIn(page, "old password");
        await page.getByText("Invalid email or password").waitFor();
        await logIn(page, "new password");
        await page.waitForURL("**/products");
        step("The old password is refused, the new one works");

        // The page remembers the user, but the login is over. It must not go
        // to /login: that would lose the link.
        await askForLink(page, email);
        const second = await linkSentTo(email, "/reset-password", first);
        await user.context.clearCookies();
        await page.goto(BASE_URL + second);
        await page.locator("[data-auth='guest']").first().waitFor();
        assert.equal(page.url(), BASE_URL + second);
        await choosePassword(page, "newer password");
        await page.getByText("Your password is changed").waitFor();
        step("The link also works in a browser whose login has expired");

        await other.page.goto(BASE_URL + second);
        await choosePassword(other.page, "stolen password");
        await other.page.getByText("invalid, expired or already used").waitFor();
        step("The same link doesn't work twice");

        // What the browser sends to the server: everything before the #
        const tokens = [first, second].map((link) => link.split("token=")[1]);
        const sent = urls.map((url) => url.split("#")[0]);
        assert.ok(sent.length > 0);
        assert.equal(sent.filter((url) => tokens.some((token) => url.includes(token))).length, 0);
        assert.deepEqual(errors, [], "Page errors");
        step("No token was ever part of an address sent to the server");

        console.log("\nPassword reset test passed.");
    } finally {
        await browser.close();
    }
}

run().catch((error) => {
    console.error(`\n✘ ${error.message}`);
    process.exitCode = 1;
});
