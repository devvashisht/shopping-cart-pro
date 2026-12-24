// Socket.IO setup: JWT handshake, one private room per user and per login,
// and the initial "cart:updated" event. Cart controllers emit later updates
// through the instance stored with app.set("io", io), and the auth controller
// closes the connections of a login that ends.

const { Server } = require("socket.io");

const config = require("./config");
const User = require("./models/User");
const logger = require("./utils/logger");
const { isOriginAllowed } = require("./utils/origin");
const { getCartSummary } = require("./utils/cartSummary");
const { readAuthCookie } = require("./utils/authCookie");
const { verifyAccessToken } = require("./utils/accessToken");
const { isSessionActive } = require("./utils/sessions");

// Node's timers can't wait longer than this (about 24.8 days), and fire at
// once if asked to
const MAX_TIMER_MS = 2 ** 31 - 1;

function initSocket(httpServer) {
    const io = new Server(httpServer, {
        // CORS headers for the HTTP long-polling transport
        cors: {
            origin: [...config.corsOrigins],
            methods: ["GET", "POST"]
        },

        // Runs for every transport, including WebSocket, which browsers
        // never apply CORS to: refuse pages from other sites outright
        allowRequest(req, callback) {
            const origin = req.headers.origin;
            const allowed = isOriginAllowed(origin, {
                host: req.headers.host,
                allowlist: config.corsOrigins
            });

            if (!allowed) {
                logger.warn({ origin }, "Socket connection from a disallowed origin refused");
            }

            callback(null, allowed);
        }
    });

    // Reject connections without a valid JWT, or whose user has logged out
    io.use(async (socket, next) => {
        // Browsers send the login cookie with the handshake request.
        // Other clients pass the token themselves, and that one wins.
        const token =
            socket.handshake.auth.token ?? readAuthCookie(socket.handshake.headers.cookie);

        if (!token) {
            return next(new Error("Authentication token missing"));
        }

        let login;

        try {
            login = verifyAccessToken(token);
        } catch {
            return next(new Error("Invalid or expired token"));
        }

        try {
            const [active, user] = await Promise.all([
                isSessionActive(login.sessionId, login.userId),
                User.exists({ _id: login.userId })
            ]);

            if (!active || !user) {
                return next(new Error("Invalid or expired token"));
            }
        } catch (error) {
            // Not the token's fault: the page must not log the user out
            logger.error({ err: error }, "Unable to check a socket's session");
            return next(new Error("Unable to check the login"));
        }

        socket.data.userId = login.userId;
        socket.data.sessionId = login.sessionId;
        socket.data.expiresAt = login.expiresAt;
        next();
    });

    io.on("connection", async (socket) => {
        const { userId, sessionId, expiresAt } = socket.data;

        // Private rooms: one for all the user's connections, one for those of
        // this login, to close them when it ends
        const userRoom = `user:${userId}`;

        await socket.join([userRoom, `session:${sessionId}`]);

        // A child logger adds these fields to every line it writes
        const log = logger.child({ socketId: socket.id, userId });

        log.info({ room: userRoom }, "Socket connected");

        // The token was checked only when connecting, so stop when it runs out.
        // Our pages renew their login and reconnect (public/js/cart-live.js).
        const expiry = setTimeout(
            () => socket.disconnect(true),
            Math.min(expiresAt - Date.now(), MAX_TIMER_MS)
        );

        socket.on("disconnect", (reason) => {
            clearTimeout(expiry);
            log.info({ reason }, "Socket disconnected");
        });

        try {
            // A logout between the handshake's check and joining the room
            // couldn't find this connection, so look once more
            if (!(await isSessionActive(sessionId, userId))) {
                socket.disconnect(true);
                return;
            }

            // Send the current cart so a newly opened page starts in sync
            socket.emit("cart:updated", await getCartSummary(userId));
        } catch (error) {
            log.error({ err: error }, "Unable to send initial cart");
        }
    });

    return io;
}

module.exports = initSocket;
