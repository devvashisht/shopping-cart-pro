// Browser test of confirming an email address: register, log in, see the
// notice, open the link from the email and press the button.
// Start the server first (npm run dev), then run: npm run test:e2e:verify
//
// It reads the email from the folder where the server saves it, so the server
// must run in this folder and without SMTP_URL.
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js), MAIL_DIR

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
const MAIL_DIR = process.env.MAIL_DIR || "mail";

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

function step(message) {
    console.log(`✔ ${message}`);
}

function linkSentTo(email) {
    const names = fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).sort().reverse() : [];
    const mail = names
        .map((name) => fs.readFileSync(path.join(MAIL_DIR, name), "utf8"))
        .find((text) => text.includes(`To: ${email}\n`));

    assert.ok(
        mail,
        `No email in "${MAIL_DIR}". Is SMTP_URL set, or does the server run elsewhere?`
    );

    // The path only: APP_URL may differ from BASE_URL
    return mail.match(/\/verify-email#token=[\w-]+/)[0];
}

async function run() {
    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });

    try {
        const context = await browser.newContext();
        context.setDefaultTimeout(10000);
        const page = await context.newPage();
        const errors = [];
        const urls = [];
        page.on("pageerror", (error) => errors.push(error.message));
        context.on("request", (req) => urls.push(req.url()));

        const email = `e2e-verify-${Date.now()}@example.com`;
        const notice = page.locator(".verify-notice");

        await page.goto(`${BASE_URL}/register`);
        assert.equal(await notice.isVisible(), false, "Guests should see no notice");
        await page.fill("#name", "E2E Verify");
        await page.fill("#email", email);
        await page.fill("#password", "password123");
        await page.click("#register-btn");
        await page.waitForURL("**/login");
        const link = linkSentTo(email);
        step("Registered, and an email with a link was sent");

        await page.fill("#email", email);
        await page.fill("#password", "password123");
        await page.click("#login-btn");
        await page.waitForURL("**/products");
        await notice.waitFor();
        step("Logged in without confirming; the notice asks to do it");

        await page.click("#resend-verification");
        await page.getByText("We sent you an email in the last 5 minutes").waitFor();
        step("Asking for another email right away is refused");

        const verified = async () => {
            const res = await context.request.get(`${BASE_URL}/api/users/profile`);
            return Boolean((await res.json()).user.emailVerifiedAt);
        };

        // As when the link is opened on another device, which has no login
        const phone = await browser.newContext();
        const phonePage = await phone.newPage();
        await phonePage.goto(BASE_URL + link);
        assert.equal(await verified(), false, "Opening the link must not confirm anything");
        await phone.close();
        step("Opening the link alone confirms nothing");

        await page.goto(BASE_URL + link);
        await page.click("#verify-btn");
        await page.getByText("Your email address is confirmed").waitFor();
        assert.equal(await verified(), true);
        assert.equal(await notice.isVisible(), false, "The notice should be gone");
        assert.equal(page.url(), `${BASE_URL}/verify-email`, "The token should leave the address");
        step("The button confirms the address, and the notice is gone");

        // A new tab: only the part after # would differ, and that reloads nothing
        const again = await context.newPage();
        await again.goto(BASE_URL + link);
        await again.click("#verify-btn");
        await again.getByText("invalid, expired or already used").waitFor();
        step("The same link doesn't work twice");

        // What the browser sends to the server: everything before the #
        const token = link.split("token=")[1];
        const sent = urls.map((url) => url.split("#")[0]);
        assert.equal(sent.filter((url) => url.includes(token)).length, 0);
        assert.deepEqual(errors, [], "Page errors");
        step("The token was never part of an address sent to the server");

        console.log("\nEmail verification test passed.");
    } finally {
        await browser.close();
    }
}

run().catch((error) => {
    console.error(`\n✘ ${error.message}`);
    process.exitCode = 1;
});
