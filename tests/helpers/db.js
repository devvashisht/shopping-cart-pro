
const os = require("os");
const mongoose = require("mongoose");

// Connect to a fresh database for this test file
async function connectTestDB() {
    const dbName = `test_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    await mongoose.connect(process.env.TEST_MONGO_URI, {
        dbName,
        // The MongoDB driver loads "os" with a dynamic import(), which Jest
        // doesn't support. The handshake then fails with "Missing required
        // sub-document 'driver'". Passing the module in skips that import.
        runtimeAdapters: { os }
    });

    // Build unique indexes (User.email, Cart.user) before tests run
    await Promise.all(
        Object.values(mongoose.models).map(model => model.init())
    );
}

// Empty every collection between tests, keeping indexes
async function clearTestDB() {
    const collections = await mongoose.connection.db.collections();

    await Promise.all(
        collections.map(collection => collection.deleteMany({}))
    );
}

async function disconnectTestDB() {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
}

module.exports = {
    connectTestDB,
    clearTestDB,
    disconnectTestDB
};
