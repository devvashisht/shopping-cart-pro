// Starts one in-memory MongoDB for the whole test run.
// Each test file connects to its own database on it (see helpers/db.js).
// Also makes a temporary folder for the emails the app sends.

const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const { MongoMemoryServer } = require("mongodb-memory-server");

module.exports = async function globalSetup() {
    // A newly downloaded MongoDB can take over 15 seconds to start the first
    // time (probably a virus scan); later starts take about 1. The default
    // limit of 10 seconds then fails the whole test run.
    const mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });

    globalThis.__MONGOD__ = mongod;
    process.env.TEST_MONGO_URI = mongod.getUri();
    process.env.TEST_MAIL_DIR = await fs.mkdtemp(path.join(os.tmpdir(), "shop-mail-"));
};
