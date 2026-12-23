// Browser test of simultaneous cart changes from several tabs of the same
// user, as when someone has the shop open on two tabs or two devices.
// Start the server first (npm run dev), then run: npm run test:e2e:concurrency
//
// Inside one tab the buttons disable themselves while a request runs, so
// races come from several tabs or devices. Clicking in each tab one after the
// other would rarely overlap on the server, so a "gate" holds back each cart
// request until every tab has sent its own, then lets them all through at
// once. The requests reach the server together on every run.
//
// Env options: BASE_URL, HEADLESS=1, SLOW_MO=<ms> (as in cart-flow.js)

require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

const BASE_URL = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

const headless = process.env.HEADLESS === "1";
const slowMo = Number(process.env.SLOW_MO || (headless ? 0 : 300));

// Every HTTP response the browser gets is checked: a 5xx is a server bug.
// Collected per scenario.
const problems = [];

// Browser contexts of the running scenario, closed when it ends
const openContexts = [];

// Call the API from Node (setup and checking the real cart state)
async function api(path, { method = "GET", token, body } = {}) {
    const response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers: {
            ...(body && { "Content-Type": "application/json" }),
            ...(token && { Authorization: `Bearer ${token}` })
        },
        body: body && JSON.stringify(body)
    });

    if (response.status === 429) {
        throw new Error(
            `Rate limited on ${path}. Restart the server, or raise RATE_LIMIT_API_MAX in .env for local testing.`
        );
    }

    return {
        status: response.status,
        data: await response.json(),
        cookies: response.headers.getSetCookie()
    };
}

// A new user for each scenario, so the carts don't interfere
async function newUser() {
    const email = `e2e-conc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
    const password = "password123";

    const registered = await api("/api/auth/register", {
        method: "POST",
        body: { name: "E2E Concurrency", email, password }
    });
    assert.equal(registered.status, 201, `Register failed: ${registered.data.message}`);

    const { data, cookies } = await api("/api/auth/login", {
        method: "POST",
        body: { email, password }
    });

    // "access_token=<token>; Path=/; HttpOnly; ..."
    const token = cookies[0].split(";")[0].slice("access_token=".length);

    return { token, user: data.user };
}

async function cartQuantity(session, productId) {
    const { data } = await api("/api/cart", { token: session.token });
    const item = data.data.items.find((i) => i.product._id === productId);
    return item ? item.quantity : 0;
}

// n tabs of the same logged-in user (one context shares cookies and localStorage)
async function openTabs(browser, session, n, path) {
    const context = await browser.newContext();
    context.setDefaultTimeout(10000);
    openContexts.push(context);

    // The state a browser is in after a login: the cookie from the server,
    // and the user that session.js remembers
    await context.addCookies([
        {
            name: "access_token",
            value: session.token,
            url: BASE_URL,
            httpOnly: true,
            sameSite: "Strict"
        }
    ]);

    // The callback runs in the page, so it uses browser globals
    /* global location */
    await context.addInitScript((user) => {
        // Also runs on the blank page a new tab starts on, which has no storage
        if (!location.protocol.startsWith("http")) {
            return;
        }
        localStorage.setItem("user", JSON.stringify(user));
    }, session.user);

    context.on("response", (response) => {
        if (response.status() >= 500) {
            problems.push(`${response.status()} ${response.request().method()} ${response.url()}`);
        }
    });
    context.on("weberror", (error) => problems.push(`Browser error: ${error.error().message}`));

    const pages = [];
    for (let i = 0; i < n; i++) {
        const page = await context.newPage();
        await page.goto(`${BASE_URL}${path}`);
        pages.push(page);
    }

    return { context, pages };
}

// Hold requests matching `url` until `count` have arrived, then release
// them together. The returned function waits until all have been answered.
async function gate(context, url, count) {
    const waiting = [];
    let release;
    const released = new Promise((resolve) => (release = resolve));

    let open = false;

    await context.route(url, async (route) => {
        // Once open, later requests (none expected) pass straight through
        if (open) {
            return route.continue();
        }

        waiting.push(route);

        if (waiting.length === count) {
            open = true;
            await Promise.all(waiting.map((r) => r.continue()));
            // continue() returns once a request is sent; wait for the answers
            await Promise.all(waiting.map((r) => r.request().response()));
            release();
        }
    });

    return () =>
        withTimeout(released, 5000, `Only ${waiting.length} of ${count} requests reached the gate`);
}

function withTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise(
        (_, reject) => (timer = setTimeout(() => reject(new Error(message)), ms))
    );
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Click the same thing in every tab at once
function clickInAll(pages, selector) {
    return Promise.all(pages.map((page) => page.locator(selector).click()));
}

// Wait until the add-to-cart message in each tab has a result; return them
async function addResults(pages, productId) {
    return Promise.all(
        pages.map(async (page) => {
            const message = page.locator(`#message-${productId}`);
            await message.filter({ hasText: /\S/ }).waitFor();
            return {
                ok: (await message.evaluate((el) => el.style.color)) === "green",
                text: (await message.textContent()).trim()
            };
        })
    );
}

function waitForText(page, selector, text) {
    const pattern = text instanceof RegExp ? text : new RegExp(`^${text}$`);
    return page.locator(selector, { hasText: pattern }).waitFor();
}

// Every tab's nav badge shows the server's count (live over Socket.IO)
async function badgesShow(pages, count) {
    await Promise.all(pages.map((page) => waitForText(page, "#cart-count", String(count))));
}

// On the cart page: wait until each tab has drawn its cart
async function cartPagesReady(pages, totalItems) {
    await Promise.all(pages.map((page) => waitForText(page, "#total-items", String(totalItems))));
}

// Each scenario gets a fresh user and its own tabs. Scenarios run
// independently: one failing doesn't stop the others.
const scenarios = [
    {
        name: 'Empty cart, "Add to Cart" in 2 tabs at once: both added, quantity 2 (#3)',
        async run({ browser, id, addButton }) {
            const session = await newUser();
            const { context, pages } = await openTabs(browser, session, 2, "/products");
            const released = await gate(context, "**/api/cart/add", 2);

            await clickInAll(pages, addButton);
            await released();

            const results = await addResults(pages, id);
            assert.ok(
                results.every((r) => r.ok),
                `Tab messages: ${JSON.stringify(results)}`
            );
            assert.equal(await cartQuantity(session, id), 2);
            await badgesShow(pages, 2);
        }
    },
    {
        name: "5 tabs add the same product at once: all 5 count, quantity 6 in every tab (#2)",
        async run({ browser, id, addButton }) {
            const session = await newUser();
            await api("/api/cart/add", {
                method: "POST",
                token: session.token,
                body: { productId: id }
            });
            const { context, pages } = await openTabs(browser, session, 5, "/products");
            const released = await gate(context, "**/api/cart/add", 5);

            await clickInAll(pages, addButton);
            await released();

            const results = await addResults(pages, id);
            assert.ok(
                results.every((r) => r.ok),
                `Tab messages: ${JSON.stringify(results)}`
            );
            assert.equal(await cartQuantity(session, id), 6, "Every add should count: 1 + 5");
            await badgesShow(pages, 6);
        }
    },
    {
        name: '"+" in 2 cart tabs at once: both count, both tabs show 3 (#2)',
        async run({ browser, id, cartButton }) {
            const session = await newUser();
            await api("/api/cart/add", {
                method: "POST",
                token: session.token,
                body: { productId: id }
            });
            const { context, pages } = await openTabs(browser, session, 2, "/cart");
            await cartPagesReady(pages, 1);
            const released = await gate(context, "**/api/cart/items/*", 2);

            await clickInAll(pages, cartButton("increase"));
            await released();

            assert.equal(await cartQuantity(session, id), 3);
            await cartPagesReady(pages, 3);
        }
    },
    {
        name: '1 unit left, 3 tabs add it at once: 1 added, 2 told "exceeds available stock"',
        async run({ browser, id, addButton, product }) {
            const session = await newUser();
            await api("/api/cart/add", {
                method: "POST",
                token: session.token,
                body: { productId: id, quantity: product.stock - 1 }
            });
            const { context, pages } = await openTabs(browser, session, 3, "/products");
            const released = await gate(context, "**/api/cart/add", 3);

            await clickInAll(pages, addButton);
            await released();

            const results = await addResults(pages, id);
            assert.equal(
                results.filter((r) => r.ok).length,
                1,
                `Tab messages: ${JSON.stringify(results)}`
            );
            for (const refused of results.filter((r) => !r.ok)) {
                assert.equal(refused.text, "Requested quantity exceeds available stock");
            }
            assert.equal(await cartQuantity(session, id), product.stock);
            await badgesShow(pages, product.stock);
        }
    },
    {
        name: '"×" in 2 cart tabs at once: one removes it, the other says it\'s already gone',
        async run({ browser, id, cartButton }) {
            const session = await newUser();
            await api("/api/cart/add", {
                method: "POST",
                token: session.token,
                body: { productId: id }
            });
            const { context, pages } = await openTabs(browser, session, 2, "/cart");
            await cartPagesReady(pages, 1);
            const released = await gate(context, "**/api/cart/items/*", 2);

            await clickInAll(pages, cartButton("remove"));
            await released();

            await Promise.all(
                pages.map((page) =>
                    waitForText(page, "#cart-items", "Your shopping cart is empty.")
                )
            );
            const messages = await Promise.all(
                pages.map((page) =>
                    page.locator("#cart-message").filter({ hasText: /\S/ }).textContent()
                )
            );
            assert.deepEqual(messages.sort(), [
                "Product not found in cart",
                "Product removed from cart"
            ]);
            assert.equal(await cartQuantity(session, id), 0);
        }
    },
    {
        name: '"−" at quantity 1 in 2 cart tabs at once: removed once, never below zero',
        async run({ browser, id, cartButton }) {
            const session = await newUser();
            await api("/api/cart/add", {
                method: "POST",
                token: session.token,
                body: { productId: id }
            });
            const { context, pages } = await openTabs(browser, session, 2, "/cart");
            await cartPagesReady(pages, 1);
            const released = await gate(context, "**/api/cart/items/*", 2);

            await clickInAll(pages, cartButton("decrease"));
            await released();

            await Promise.all(
                pages.map((page) =>
                    waitForText(page, "#cart-items", "Your shopping cart is empty.")
                )
            );
            assert.equal(await cartQuantity(session, id), 0);
        }
    }
];

async function run() {
    try {
        await fetch(BASE_URL);
    } catch {
        throw new Error(`Server not reachable at ${BASE_URL}. Start it with "npm run dev" first.`);
    }

    // A product with enough stock for every scenario
    const { data: list } = await api("/api/products");
    const product = list.data.find((p) => p.stock >= 10);
    assert.ok(product, 'Need a product with stock >= 10. Run "node seedProduct.js" first.');
    const id = product._id;
    const shared = {
        product,
        id,
        addButton: `.add-to-cart-btn[data-product-id="${id}"]`,
        cartButton: (action) =>
            `.cart-item button[data-action="${action}"][data-product-id="${id}"]`
    };
    console.log(`Using "${product.name}" (stock ${product.stock})\n`);

    const browser = await chromium.launch({ channel: "chrome", headless, slowMo });
    let failed = 0;

    try {
        for (const scenario of scenarios) {
            problems.length = 0;

            try {
                await scenario.run({ browser, ...shared });

                // A scenario can pass its checks and still have hit a 500
                assert.deepEqual(problems, [], `Errors:\n      ${problems.join("\n      ")}`);
                console.log(`✔ ${scenario.name}`);
            } catch (error) {
                failed += 1;
                console.log(`✖ ${scenario.name}`);
                console.log(`    ${error.message.split("\n").join("\n    ")}`);

                if (failed === 1) {
                    await screenshotFirstTab();
                }
            } finally {
                await closeContexts();
            }
        }
    } finally {
        await browser.close();
    }

    if (failed > 0) {
        throw new Error(`${failed} of ${scenarios.length} scenarios failed`);
    }

    console.log(
        `\nAll ${scenarios.length} concurrency scenarios passed, with no 5xx responses or browser errors.`
    );
}

async function screenshotFirstTab() {
    const page = openContexts.flatMap((context) => context.pages())[0];

    if (page) {
        await page.screenshot({ path: "e2e/failure.png", fullPage: true }).catch(() => {});
        console.log("    Screenshot saved to e2e/failure.png");
    }
}

async function closeContexts() {
    await Promise.all(openContexts.splice(0).map((context) => context.close()));
}

run().catch((error) => {
    console.error("\nE2E concurrency checks failed:", error.message);
    process.exit(1);
});
