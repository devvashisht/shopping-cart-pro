// Graceful shutdown. A deploy, `docker stop` or Kubernetes sends SIGTERM;
// Ctrl+C sends SIGINT. Exiting at once would cut off requests mid-way (a
// half-done add to cart, a browser left with a network error). Instead:
//
// 1. Mark the app as shutting down: /health/ready answers 503, so a load
//    balancer stops sending new traffic, and responses say Connection: close.
// 2. Disconnect Socket.IO clients and stop accepting new connections.
// 3. Wait for the requests already in progress to finish.
// 4. Wait for work that goes on after its response, such as sending an email.
// 5. Close the database connection, then exit 0.
//
// If steps 3 and 4 take longer than timeoutMs, cut the remaining connections and
// exit 1: a stuck request must not block a deploy forever. A second signal
// (Ctrl+C twice) also exits 1 at once.
//
// Everything is passed in, so tests can use a real server with a fake exit.

function createShutdown({
    app,
    server,
    io,
    backgroundWorkDone = async () => {},
    closeDatabase,
    logger,
    timeoutMs,
    exit
}) {
    let started = false;
    let finished = false;
    let forceTimer;
    let idleSweeper;

    // Exit exactly once, whichever of done, timeout, error or second signal
    // comes first, and stop the timers so nothing fires afterwards
    function finish(code) {
        if (finished) return;
        finished = true;
        clearTimeout(forceTimer);
        clearInterval(idleSweeper);
        exit(code);
    }

    return async function shutdown(signal) {
        if (started) {
            logger.warn({ signal }, "Second signal received, exiting now");
            return finish(1);
        }
        started = true;

        logger.info({ signal, timeoutMs }, "Shutting down: finishing requests in progress");

        app.set("shuttingDown", true);

        forceTimer = setTimeout(() => {
            logger.error({ timeoutMs }, "Shutdown timed out, closing the remaining connections");
            server.closeAllConnections();
            finish(1);
        }, timeoutMs);

        // server.close() closes keep-alive connections that are idle at that
        // moment. A connection still busy with a request becomes idle only
        // after its response, and would then stay open until Node's
        // keepAliveTimeout (5 s), holding up the exit. Close those as soon as
        // they go idle.
        idleSweeper = setInterval(() => server.closeIdleConnections(), 100);

        // unref: these timers alone must not keep the process running
        forceTimer.unref();
        idleSweeper.unref();

        try {
            await closeHttp(server, io);

            // The timeout or a second signal already exited
            if (finished) return;

            logger.info("HTTP server closed");

            // Only now: no request can start more of it
            await backgroundWorkDone();
            if (finished) return;

            await closeDatabase();
            logger.info("Database connection closed");

            logger.info("Shutdown complete");
            finish(0);
        } catch (err) {
            logger.error({ err }, "Shutdown failed");
            finish(1);
        }
    };
}

// Resolves once every connection has ended. server.close() stops accepting
// new connections at once, then waits for the open ones.
function closeHttp(server, io) {
    // io.close() disconnects every socket, then calls server.close() itself
    if (io) {
        return io.close();
    }

    // An error here only means the server wasn't listening: nothing to wait for
    return new Promise((resolve) => server.close(() => resolve()));
}

module.exports = { createShutdown };
