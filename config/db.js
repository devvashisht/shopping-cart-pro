
const mongoose = require("mongoose");

async function connectDB() {
    try {
        console.log("MONGO_URI loaded:", !!process.env.MONGO_URI);
        await mongoose.connect(process.env.MONGO_URI);

        console.log("MongoDB connected successfully");
    } catch (error) {
        console.error("MongoDB connection failed:", error.message);

        process.exit(1);
    }
}

module.exports = connectDB;
