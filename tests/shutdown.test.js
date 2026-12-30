// Graceful shutdown with a real HTTP server, real keep-alive connections and
// a real Socket.IO client. exit and closeDatabase are fakes, so the test
// process and its database survive; they record the order things happen in.

const http = require("http");
const express = require("express");
const { io: connectClient } = require("socket.io-client");

const initSocket = require("../socket");
const logger = require("../utils/logger");
const { createShutdown } = require("../utils/shutdown");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser } = require("./helpers/factory");

// initSocket reads the cart on connect, so a database must be there
beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

// A server with a slow route and a route that never answers. `arrived`
// resolves when the slow request reaches the handler, so the test can start
// the shutdown while it is in flight.
async function startServer({ withSocket = false } = {}) {
    const app = express();
    let markArrived;
    const arrived = new Promise((resolve) => (markArrived = resolve));

    app.get("/slow", (req, res) => {
        markArrived();
        setTimeout(() => res.json({ done: true }), 300);
    });
    app.get("/hang", () => markArrived());
    app.get("/fast", (req, res) => res.json({ done: true }));

    const server = http.createServer(app);
    const io = withSocket ? initSocket(server) : undefined;
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

    return { app, server, io, arrived, port: server.address().port };
}

// The fakes for process.exit and the database, recording into one timeline
function fakes() {
    const events = [];
    let exited;
    const exitPromise = new Promise((resolve) => (exited = resolve));

    return {
        events,
        exitPromise,
        exit: jest.fn((code) => {
            events.push(`exit ${code}`);
            exited(code);
        }),
        closeDatabase: jest.fn(async () => {
            events.push("database closed");
        })
    };
}

// GET over a keep-alive connection, like a browser
function get(port, path, agent) {
    return new Promise((resolve, reject) => {
        http.get({ host: "127.0.0.1", port, path, agent }, (res) => {
            let body = "";
            res.on("data", (chunk) => (body += chunk));
            res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
        }).on("error", reject);
    });
}

describe("graceful shutdown", () => {
    let agent;

    beforeEach(() => {
        agent = new http.Agent({ keepAlive: true });
    });

    afterEach(() => agent.destroy());

    test("marks the app as not ready straight away", async () => {
        const { app, server } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 5000, ...f });

        const done = shutdown("SIGTERM");

        expect(app.get("shuttingDown")).toBe(true);
        await done;
    });

    test("lets an in-flight request finish, then closes the database and exits 0", async () => {
        const { app, server, arrived, port } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 5000, ...f });

        // Recorded where the server sends it. The client reads it a moment
        // later, on a busy computer even after the fake exit.
        server.on("request", (req, res) => res.on("finish", () => f.events.push("response")));

        const response = get(port, "/slow", agent);
        await arrived;
        shutdown("SIGTERM");

        expect((await response).status).toBe(200);
        expect(await f.exitPromise).toBe(0);
        expect(f.events).toEqual(["response", "database closed", "exit 0"]);
    });

    test("doesn't wait for the keep-alive timeout once the last response is sent", async () => {
        const { app, server, arrived, port } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 10000, ...f });

        const response = get(port, "/slow", agent);
        await arrived;
        shutdown("SIGTERM");
        await response;
        const responseAt = Date.now();
        await f.exitPromise;

        // Node's keepAliveTimeout is 5 s; without closing idle connections
        // the exit came about 6 s after the request started
        expect(Date.now() - responseAt).toBeLessThan(1000);
    });

    test("refuses new connections while finishing the old ones", async () => {
        const { app, server, arrived, port } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 5000, ...f });

        const inFlight = get(port, "/slow", agent);
        await arrived;
        shutdown("SIGTERM");

        await expect(get(port, "/fast")).rejects.toMatchObject({ code: "ECONNREFUSED" });
        await inFlight;
        await f.exitPromise;
    });

    test("disconnects Socket.IO clients so they can reconnect elsewhere", async () => {
        const { app, server, io, port } = await startServer({ withSocket: true });
        const { token } = await createUser();
        const client = connectClient(`http://127.0.0.1:${port}`, {
            auth: { token },
            transports: ["websocket"],
            reconnection: false
        });
        await new Promise((resolve, reject) => {
            client.on("connect", resolve);
            client.on("connect_error", reject);
        });
        const disconnected = new Promise((resolve) => client.on("disconnect", resolve));

        const f = fakes();
        createShutdown({ app, server, io, logger, timeoutMs: 5000, ...f })("SIGTERM");

        // "transport close", not "io server disconnect": the client library
        // reconnects on its own after the first, but not after the second
        expect(await disconnected).toBe("transport close");
        expect(await f.exitPromise).toBe(0);
        client.close();
    });

    test("gives up after the timeout: cuts the stuck request and exits 1", async () => {
        const { app, server, arrived, port } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 200, ...f });

        const stuck = get(port, "/hang", agent);
        await arrived;
        shutdown("SIGTERM");

        expect(await f.exitPromise).toBe(1);
        await expect(stuck).rejects.toMatchObject({ code: "ECONNRESET" });
        expect(f.closeDatabase).not.toHaveBeenCalled();
        expect(f.exit).toHaveBeenCalledTimes(1);
    });

    test("a second signal exits 1 at once (Ctrl+C twice)", async () => {
        const { app, server, arrived, port } = await startServer();
        const f = fakes();
        const shutdown = createShutdown({ app, server, logger, timeoutMs: 5000, ...f });

        const stuck = get(port, "/hang", agent).catch(() => {});
        await arrived;
        shutdown("SIGINT");
        shutdown("SIGINT");

        expect(await f.exitPromise).toBe(1);
        expect(f.exit).toHaveBeenCalledTimes(1);
        server.closeAllConnections();
        await stuck;
    });

    // An email that is sent after its response, for example
    test("waits for background work before closing the database", async () => {
        const { app, server } = await startServer();
        const f = fakes();
        const backgroundWorkDone = async () => {
            await new Promise((resolve) => setImmediate(resolve));
            f.events.push("background work done");
        };

        createShutdown({ app, server, backgroundWorkDone, logger, timeoutMs: 5000, ...f })(
            "SIGTERM"
        );
        await f.exitPromise;

        expect(f.events).toEqual(["background work done", "database closed", "exit 0"]);
    });

    test("gives up after the timeout when background work is stuck", async () => {
        const { app, server } = await startServer();
        const f = fakes();
        const backgroundWorkDone = () => new Promise(() => {});

        createShutdown({ app, server, backgroundWorkDone, logger, timeoutMs: 200, ...f })(
            "SIGTERM"
        );

        expect(await f.exitPromise).toBe(1);
        expect(f.closeDatabase).not.toHaveBeenCalled();
    });

    test("exits 1 if closing the database fails", async () => {
        const { app, server } = await startServer();
        const f = fakes();
        f.closeDatabase.mockRejectedValue(new Error("close failed"));

        await createShutdown({ app, server, logger, timeoutMs: 5000, ...f })("SIGTERM");

        expect(await f.exitPromise).toBe(1);
        expect(f.exit).toHaveBeenCalledTimes(1);
    });
});
