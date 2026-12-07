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

const app = require("./app");
const initSocket = require("./socket");
const connectDB = require("./config/db");

const PORT = config.port;

const server = http.createServer(app);

const io = initSocket(server);

// Cart controllers emit "cart:updated" through this instance
app.set("io", io);

// Connect database before starting server
async function startServer() {
    try {
        await connectDB();

        server.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Application startup failed:", error);
        process.exit(1);
    }
}

startServer();
