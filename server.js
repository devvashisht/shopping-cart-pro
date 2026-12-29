// Entry point: loads .env, attaches Socket.IO, connects to MongoDB and listens.
// The Express app itself lives in app.js so tests can import it without this.

require("dotenv").config();

// Validate the environment before anything else loads, and exit with a
// readable list of problems (no stack trace) if it is wrong
let config;
try {
    config = require("./config");
} catch (error) {
    console.error(error.message);
    process.exit(1);
}

const http = require("http");

const logger = require("./utils/logger");
const app = require("./app");
const initSocket = require("./socket");
const connectDB = require("./config/db");
const { disconnectDB } = connectDB;
const { backgroundWorkDone } = require("./utils/background");
const { createShutdown } = require("./utils/shutdown");

const PORT = config.port;

const server = http.createServer(app);

const io = initSocket(server);

// Cart controllers emit "cart:updated" through this instance
app.set("io", io);

// SIGTERM: a deploy, `docker stop`, Kubernetes. SIGINT: Ctrl+C.
// Finish the requests and emails in progress, then close the database and exit.
const shutdown = createShutdown({
    app,
    server,
    io,
    backgroundWorkDone,
    closeDatabase: disconnectDB,
    logger,
    timeoutMs: config.shutdownTimeoutMs,
    exit: (code) => process.exit(code)
});

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

// Connect database before starting server
async function startServer() {
    try {
        await connectDB();

        server.listen(PORT, () => {
            logger.info({ port: PORT, env: config.env }, "Server listening");
        });
    } catch (error) {
        logger.fatal({ err: error }, "Application startup failed");
        process.exit(1);
    }
}

startServer();
