// Entry point: loads .env, attaches Socket.IO, connects to MongoDB and listens.
// The Express app itself lives in app.js so tests can import it without this.

require("dotenv").config();

const http = require("http");

const app = require("./app");
const initSocket = require("./socket");
const connectDB = require("./config/db");

// Validate environment variables
if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
    throw new Error("MONGO_URI and JWT_SECRET are required");
}

const PORT = process.env.PORT || 3000;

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
