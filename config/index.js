
// The app's config, validated from process.env when first required.
// Load .env (server.js, seedProduct.js) before requiring anything that
// uses this. Tests never load .env; tests/setupEnv.js sets the values.

const { parseEnv } = require("./env");

module.exports = parseEnv(process.env);
