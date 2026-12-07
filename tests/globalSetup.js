
// Starts one in-memory MongoDB for the whole test run.
// Each test file connects to its own database on it (see helpers/db.js).

const { MongoMemoryServer } = require("mongodb-memory-server");

module.exports = async function globalSetup() {
    const mongod = await MongoMemoryServer.create();

    globalThis.__MONGOD__ = mongod;
    process.env.TEST_MONGO_URI = mongod.getUri();
};
