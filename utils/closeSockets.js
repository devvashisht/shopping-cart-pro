// Closes the live connections that belong to an ended login: one session's
// (room "session:<id>"), or all of a user's ("user:<id>"). The rooms are
// joined in socket.js. All code that ends a session must call this.
function closeSockets(req, room) {
    req.app.get("io")?.in(room).disconnectSockets(true);
}

module.exports = { closeSockets };
