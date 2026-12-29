// ESLint finds likely bugs (an undefined variable, an unused import, a
// condition that's always true). Style (indentation, quotes, line length)
// is Prettier's job, so eslint-config-prettier switches off every ESLint
// rule that would argue with it.

const js = require("@eslint/js");
const globals = require("globals");
const prettier = require("eslint-config-prettier");

module.exports = [
    {
        ignores: ["node_modules/", "coverage/", "docs/"]
    },

    js.configs.recommended,

    // Server code, tests' helpers, scripts: Node, CommonJS
    {
        files: ["**/*.js"],
        languageOptions: {
            ecmaVersion: 2024,
            sourceType: "commonjs",
            globals: { ...globals.node }
        },
        rules: {
            // An unused variable is usually a leftover or a typo. Arguments
            // starting with _ (like Express's `next` in an error handler) are
            // allowed, and so are caught errors that aren't used.
            "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrors: "none" }],
            eqeqeq: ["error", "always"],
            "no-console": "error"
        }
    },

    // Browser scripts: classic <script> files that share one global scope
    {
        files: ["public/js/**/*.js"],
        languageOptions: {
            sourceType: "script",
            globals: {
                ...globals.browser,
                // From /socket.io/socket.io.js, loaded by the footer
                io: "readonly"
            }
        },
        rules: {
            // The browser console is the right place for client-side errors
            "no-console": "off"
        }
    },

    {
        files: ["tests/**/*.js"],
        languageOptions: { globals: { ...globals.jest } }
    },

    // Allowed to print: they run before (or without) the logger
    {
        files: [
            "seedProduct.js",
            "makeAdmin.js",
            "server.js",
            "e2e/**/*.js",
            "demo/**/*.js",
            "tests/globalSetup.js",
            "tests/globalTeardown.js"
        ],
        rules: { "no-console": "off" }
    },

    prettier
];
