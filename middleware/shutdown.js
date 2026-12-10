
// While the server shuts down (utils/shutdown.js sets "shuttingDown"), each
// response tells the client to close its connection instead of reusing it
// (keep-alive). The client's next request then opens a new connection, which
// a load balancer sends to another instance, rather than arriving on a
// connection this server is about to close.

function closeConnectionWhileShuttingDown(req, res, next) {
    if (req.app.get("shuttingDown")) {
        res.set("Connection", "close");
    }

    next();
}

module.exports = { closeConnectionWhileShuttingDown };
