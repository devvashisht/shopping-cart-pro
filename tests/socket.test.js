// Live cart updates with a real HTTP server, the real Socket.IO server and
// real clients. Each client stands for one open browser tab.
// (cart.test.js checks the emit with a fake io; the Origin check on
// connections is in security.test.js.)

const http = require("http");
const jwt = require("jsonwebtoken");
const request = require("supertest");
const { io: connectClient } = require("socket.io-client");

const app = require("../app");
const initSocket = require("../socket");
const Session = require("../models/Session");
const User = require("../models/User");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createProduct, createUser, signToken, PASSWORD } = require("./helpers/factory");

let server;
let io;
let url;
const tabs = [];

beforeAll(async () => {
    await connectTestDB();

    // The same wiring as server.js
    server = http.createServer(app);
    io = initSocket(server);
    app.set("io", io);

    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://localhost:${server.address().port}`;
});

afterEach(async () => {
    jest.restoreAllMocks();
    tabs.splice(0).forEach((tab) => tab.close());
    await clearTestDB();
});

afterAll(async () => {
    app.set("io", undefined);
    // Also closes the HTTP server
    await io.close();
    await disconnectTestDB();
});

// Browsers send the cookie with the handshake; other clients pass `auth`
function connect({ token, cookie }, transport = "websocket") {
    const socket = connectClient(url, {
        auth: { token },
        extraHeaders: cookie ? { Cookie: cookie } : {},
        transports: [transport],
        reconnection: false,
        // Otherwise clients with the same URL share one connection
        forceNew: true
    });
    tabs.push(socket);
    return socket;
}

// Opens a tab and waits for its first cart. nextCart() gives the events in
// the order they arrived, waiting if there is none yet, so tests never sleep.
async function openTab(token, transport) {
    const socket = connect({ cookie: `access_token=${token}` }, transport);
    const received = [];
    const waiting = [];

    socket.on("cart:updated", (cart) => {
        const resolve = waiting.shift();
        if (resolve) resolve(cart);
        else received.push(cart);
    });

    const tab = {
        socket,
        nextCart: () =>
            received.length > 0
                ? Promise.resolve(received.shift())
                : new Promise((resolve) => waiting.push(resolve))
    };

    tab.firstCart = await tab.nextCart();
    return tab;
}

function cartApi(token) {
    const send = (method, path, body) =>
        request(server)
            [method](`/api/cart${path}`)
            .set("Authorization", `Bearer ${token}`)
            .send(body);

    return {
        add: (product, quantity) => send("post", "/add", { productId: product._id, quantity }),
        change: (product, action) => send("patch", `/items/${product._id}`, { action }),
        remove: (product) => send("delete", `/items/${product._id}`)
    };
}

describe("who receives cart:updated", () => {
    test.each(["websocket", "polling"])(
        "every tab of the user gets every change, over %s",
        async (transport) => {
            const { token } = await createUser();
            const product = await createProduct();
            const api = cartApi(token);
            const [one, two] = await Promise.all([
                openTab(token, transport),
                openTab(token, transport)
            ]);

            const changes = [
                () => api.add(product, 2),
                () => api.change(product, "increase"),
                () => api.change(product, "decrease"),
                () => api.remove(product)
            ];

            const totals = [];
            for (const change of changes) {
                const res = await change();
                expect(res.status).toBe(200);

                // The same cart the HTTP response carries
                expect(await one.nextCart()).toEqual(res.body.data);
                expect(await two.nextCart()).toEqual(res.body.data);
                totals.push(res.body.data.totalItems);
            }

            expect(totals).toEqual([2, 3, 2, 0]);
        }
    );

    // "Nothing arrived" can't be waited for. Instead Bob changes his own cart
    // afterwards: events on one socket keep their order, so if Alice's had
    // leaked to him, it would come out first.
    test("another user never gets it", async () => {
        const alice = await createUser();
        const bob = await createUser();
        const [secret, own] = [await createProduct(), await createProduct()];
        const aliceTab = await openTab(alice.token);
        const bobTab = await openTab(bob.token);

        await cartApi(alice.token).add(secret, 1);
        await aliceTab.nextCart();
        const res = await cartApi(bob.token).add(own, 3);

        expect(await bobTab.nextCart()).toEqual(res.body.data);
    });

    test("a refused change sends nothing", async () => {
        const { token } = await createUser();
        const product = await createProduct({ stock: 5 });
        const tab = await openTab(token);

        const refused = await cartApi(token).add(product, 6);
        const accepted = await cartApi(token).add(product, 5);

        expect(refused.status).toBe(400);
        expect(await tab.nextCart()).toEqual(accepted.body.data);
    });
});

describe("opening a tab", () => {
    test("sends the user's current cart at once", async () => {
        const { token } = await createUser();
        const product = await createProduct();
        const res = await cartApi(token).add(product, 4);

        const tab = await openTab(token);

        expect(tab.firstCart).toEqual(res.body.data);
        expect(tab.firstCart.totalItems).toBe(4);
    });

    test("sends an empty cart to a user who never added anything", async () => {
        const { token } = await createUser();

        const tab = await openTab(token);

        expect(tab.firstCart).toEqual({ items: [], totalItems: 0, totalPrice: 0 });
    });

    test("catches up on changes made while disconnected", async () => {
        const { token } = await createUser();
        const product = await createProduct();
        const closing = await openTab(token);
        const staying = await openTab(token);

        closing.socket.close();
        const res = await cartApi(token).add(product, 2);

        expect(await staying.nextCart()).toEqual(res.body.data);
        expect((await openTab(token)).firstCart).toEqual(res.body.data);
    });
});

test("a client that isn't a browser can pass the token itself", async () => {
    const { token } = await createUser();
    const socket = connect({ token });

    const cart = await new Promise((resolve) => socket.on("cart:updated", resolve));

    expect(cart.totalItems).toBe(0);
});

// cart-live.js renews the login when it sees this reason, and Socket.IO's own
// client doesn't reconnect by itself after it
const ENDED = "io server disconnect";

describe("a connection ends with its login", () => {
    const closed = (tab) => new Promise((resolve) => tab.socket.once("disconnect", resolve));

    const post = (path, headers) => request(server).post(`/api/auth/${path}`).set(headers);
    const bearer = (token) => ({ Authorization: `Bearer ${token}` });

    // Another device of the same user
    async function login(user) {
        const res = await post("login", {}).send({ email: user.email, password: PASSWORD });
        const [access, refresh] = res.headers["set-cookie"].map((c) => c.split(/[=;]/)[1]);

        return { access, refresh };
    }

    test("at logout, in every tab of that device and on no other device", async () => {
        const { user, token } = await createUser();
        const phone = await login(user);
        const tabsHere = await Promise.all([openTab(token), openTab(token, "polling")]);
        const phoneTab = await openTab(phone.access);
        const ends = Promise.all(tabsHere.map(closed));

        await post("logout", bearer(token));

        expect(await ends).toEqual([ENDED, ENDED]);
        // The phone still gets updates, so it wasn't disconnected before
        const res = await cartApi(phone.access).add(await createProduct(), 2);
        expect(await phoneTab.nextCart()).toEqual(res.body.data);
    });

    test("at logout with only the refresh token, when the access token has expired", async () => {
        const { user } = await createUser();
        const { access, refresh } = await login(user);
        const end = closed(await openTab(access));

        await post("logout", { Cookie: `refresh_token=${refresh}` });

        expect(await end).toBe(ENDED);
    });

    test("on every device when logging out everywhere, but not for other users", async () => {
        const { user, token } = await createUser();
        const other = await createUser();
        const phone = await login(user);
        const ends = Promise.all([
            closed(await openTab(token)),
            closed(await openTab(phone.access))
        ]);
        const otherTab = await openTab(other.token);

        await post("logout-all", bearer(token));

        expect(await ends).toEqual([ENDED, ENDED]);
        const res = await cartApi(other.token).add(await createProduct(), 1);
        expect(await otherTab.nextCart()).toEqual(res.body.data);
    });

    test("when a used refresh token comes back, since someone has a copy", async () => {
        const { user } = await createUser();
        const { access, refresh } = await login(user);
        const end = closed(await openTab(access));
        await post("refresh", { Cookie: `refresh_token=${refresh}` });
        await Session.collection.updateMany({}, { $set: { rotatedAt: new Date(0) } });

        await post("refresh", { Cookie: `refresh_token=${refresh}` });

        expect(await end).toBe(ENDED);
    });

    test("when its access token expires", async () => {
        const { user, token } = await createUser();
        const { sid } = jwt.decode(token);
        const shortLived = signToken(user._id, { sessionId: sid, expiresIn: "2s" });
        const { exp } = jwt.decode(shortLived);

        expect(await closed(await openTab(shortLived))).toBe(ENDED);
        // Not early either. A timer may fire a few milliseconds ahead.
        expect(Date.now()).toBeGreaterThan(exp * 1000 - 50);
    });

    // Node's timers can't wait longer than about 24.8 days and fire at once
    test("but not at once when the token is valid for months", async () => {
        const { user, token } = await createUser();
        const { sid } = jwt.decode(token);
        const tab = await openTab(signToken(user._id, { sessionId: sid, expiresIn: "90d" }));

        const res = await cartApi(token).add(await createProduct(), 1);

        expect(await tab.nextCart()).toEqual(res.body.data);
        expect(tab.socket.connected).toBe(true);
    });

    // The login ends after the check, but before the connection can be found
    // by its session
    test("when the logout comes while it is still connecting", async () => {
        const { token } = await createUser();
        const { exists } = Session;
        jest.spyOn(Session, "exists").mockImplementationOnce(async (filter) => {
            const found = await exists.call(Session, filter);
            await Session.deleteMany({});
            return found;
        });
        const socket = connect({ token });

        const reason = await new Promise((resolve) => socket.on("disconnect", resolve));

        expect(reason).toBe(ENDED);
    });
});

// cart-live.js compares these exact messages to decide whether to log out
describe("refused connections", () => {
    const secret = process.env.JWT_SECRET;
    const subject = "507f1f77bcf86cd799439011";

    const cases = [
        ["no token", undefined, "Authentication token missing"],
        ["garbage", "not-a-token", "Invalid or expired token"],
        ["an expired token", signToken(subject, { expiresIn: -1 }), "Invalid or expired token"],
        [
            "a token signed with another secret",
            signToken(subject, { secret: "someone-elses-secret" }),
            "Invalid or expired token"
        ],
        [
            "an unsigned token (alg: none)",
            jwt.sign({}, "", { subject, algorithm: "none" }),
            "Invalid or expired token"
        ],
        [
            "a token signed with another algorithm",
            jwt.sign({}, secret, { subject, algorithm: "HS512" }),
            "Invalid or expired token"
        ]
    ];

    function outcome(socket) {
        return new Promise((resolve) => {
            socket.on("connect", () => resolve("connected"));
            socket.on("connect_error", (error) => resolve(error.message));
        });
    }

    test.each(cases)("%s in the cookie", async (_, token, message) => {
        const cookie = token && `access_token=${token}`;

        expect(await outcome(connect({ cookie }))).toBe(message);
    });

    test("a copied token after its user logged out", async () => {
        const { token } = await createUser();
        await request(server).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);

        expect(await outcome(connect({ token }))).toBe("Invalid or expired token");
    });

    test("a deleted user's token", async () => {
        const { user, token } = await createUser();
        await User.deleteOne({ _id: user._id });

        expect(await outcome(connect({ token }))).toBe("Invalid or expired token");
    });

    // "Invalid token" would make the page log the user out
    test("a database problem isn't reported as a bad token", async () => {
        const { token } = await createUser();
        jest.spyOn(Session, "exists").mockRejectedValueOnce(new Error("no database"));

        expect(await outcome(connect({ token }))).toBe("Unable to check the login");
    });

    test.each(cases)("%s passed by the client", async (_, token, message) => {
        expect(await outcome(connect({ token }))).toBe(message);
    });
});
