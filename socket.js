
// Socket.IO setup: JWT handshake, one private room per user, and the
// initial "cart:updated" event. Cart controllers emit later updates
// through the instance stored with app.set("io", io).

const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");

const config = require("./config");
const logger = require("./utils/logger");
const { getCartSummary } = require("./utils/cartSummary");

function initSocket(httpServer) {
    const io = new Server(httpServer, {
        cors: {
            origin: "*",
            methods: ["GET", "POST"]
        }
    });

    // Reject connections without a valid JWT
    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth.token;

            if (!token) {
                return next(new Error("Authentication token missing"));
            }

            const decoded = jwt.verify(token, config.jwt.secret, {
                algorithms: ["HS256"]
            });

            // The login controller stores the user ID in the JWT subject (sub)
            socket.data.userId = decoded.sub;

            next();
        } catch (error) {
            next(new Error("Invalid or expired token"));
        }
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
