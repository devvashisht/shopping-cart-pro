
const mongoose = require("mongoose");

const config = require("./index");
const logger = require("../utils/logger");

async function connectDB() {
    try {
        await mongoose.connect(config.mongoUri);

        logger.info("MongoDB connected");
    } catch (error) {
        // Only the message: the error object can include the URI with its password
        logger.fatal({ error: error.message }, "MongoDB connection failed");

        process.exit(1);
    }
}

// Used by the graceful shutdown, after the last request has finished
async function disconnectDB() {
    await mongoose.connection.close();
}

module.exports = connectDB;
module.exports.disconnectDB = disconnectDB;
