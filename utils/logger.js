
// The app's one logger. pino writes one JSON object per line: easy for log
// tools (Loki, ELK, CloudWatch) to search by field, e.g. every line with a
// given reqId or userId. In development the lines are pretty-printed.

const pino = require("pino");

const config = require("../config");

// Values that must never reach a log file, wherever they appear
const REDACT_PATHS = [
    "req.headers.authorization",
    "req.headers.cookie",
    'res.headers["set-cookie"]',
    "password",
    "*.password",
    "token",
    "*.token"
];

// createLogger is exported so tests can send output to their own stream
function createLogger(options = {}, destination) {
    return pino(
        {
            level: "info",
            redact: REDACT_PATHS,
            ...options
        },
        destination
    );
}

const logger = createLogger({
    level: config.logLevel,
    // pino-pretty is a dev dependency: only used in development, where it
    // runs in a worker thread so formatting doesn't slow requests down
    ...(config.env === "development" && {
        transport: {
            target: "pino-pretty",
            options: { translateTime: "SYS:HH:MM:ss.l", ignore: "pid,hostname", singleLine: true }
        }
    })
});

module.exports = logger;
module.exports.createLogger = createLogger;
