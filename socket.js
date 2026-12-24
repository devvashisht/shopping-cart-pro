// Socket.IO setup: JWT handshake, one private room per user, and the
// initial "cart:updated" event. Cart controllers emit later updates
// through the instance stored with app.set("io", io).

const { Server } = require("socket.io");

const config = require("./config");
const logger = require("./utils/logger");
const { isOriginAllowed } = require("./utils/origin");
const { getCartSummary } = require("./utils/cartSummary");
const { readAuthCookie } = require("./utils/authCookie");
const { verifyAccessToken } = require("./utils/accessToken");
const { isSessionActive } = require("./utils/sessions");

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
            if (!(await isSessionActive(login.sessionId, login.userId))) {
                return next(new Error("Invalid or expired token"));
            }
        } catch (error) {
            // Not the token's fault: the page must not log the user out
            logger.error({ err: error }, "Unable to check a socket's session");
            return next(new Error("Unable to check the login"));
        }

        socket.data.userId = login.userId;
        next();
    });

    io.on("connection", async (socket) => {
        const userId = socket.data.userId;

        // Create and join the authenticated user's private room
        const userRoom = `user:${userId}`;

        await socket.join(userRoom);

        // A child logger adds these fields to every line it writes
        const log = logger.child({ socketId: socket.id, userId });

        log.info({ room: userRoom }, "Socket connected");

        socket.on("disconnect", (reason) => {
            log.info({ reason }, "Socket disconnected");
        });

        // Send the current cart so a newly opened page starts in sync
        try {
            socket.emit("cart:updated", await getCartSummary(userId));
        } catch (error) {
            log.error({ err: error }, "Unable to send initial cart");
        }
    });

    return io;
}

module.exports = initSocket;
