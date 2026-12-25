const fs = require("node:fs/promises");

module.exports = async function globalTeardown() {
    if (globalThis.__MONGOD__) {
        await globalThis.__MONGOD__.stop();
    }

    if (process.env.TEST_MAIL_DIR) {
        await fs.rm(process.env.TEST_MAIL_DIR, { recursive: true, force: true });
    }
};
