
// Logs one line per HTTP request (method, url, status, time taken) and
// gives each request an ID. The ID is returned in X-Request-Id, so a user
// or a support ticket can quote it, and req.log adds it to every log line
// written while handling that request.

const crypto = require("crypto");
const pinoHttp = require("pino-http");

const logger = require("../utils/logger");

// A load balancer or another service may already have assigned an ID; reuse
// it so one request can be followed across systems. It's client input, so
// accept only short, plain IDs: a newline could forge fake log lines.
const SAFE_ID = /^[A-Za-z0-9_-]{1,64}$/;

// /health/live, /health/ready and the original /api/health
const HEALTH_CHECK = /^\/(api\/health|health\/(live|ready))(\?|$)/;

function resolveRequestId(incoming) {
    return typeof incoming === "string" && SAFE_ID.test(incoming)
        ? incoming
        : crypto.randomUUID();
}

// A readable summary; the same values are also separate fields to filter on.
// originalUrl, not url: a mounted router strips its prefix from req.url
function summary(req, res) {
    return `${req.method} ${req.originalUrl} ${res.statusCode}`;
}

// Takes the logger as an argument so tests can capture what it writes
function createRequestLogger(baseLogger) {
    return pinoHttp({
        logger: baseLogger,

        genReqId(req, res) {
            const id = resolveRequestId(req.headers["x-request-id"]);
            res.setHeader("X-Request-Id", id);
            return id;
        },

        // 5xx is our bug, 4xx is usually the client's mistake
        customLogLevel(req, res, error) {
            if (error) return "error";
            // Polled every few seconds by load balancers: log only failures,
            // and a 503 from /health/ready is expected during a shutdown
            if (HEALTH_CHECK.test(req.originalUrl)) return res.statusCode < 400 ? "silent" : "warn";
            if (res.statusCode >= 500) return "error";
            if (res.statusCode >= 400) return "warn";
            return "info";
        },

        customSuccessMessage: summary,
        customErrorMessage: summary,

        // Static files would drown out the API lines
        autoLogging: {
            ignore: (req) => /^\/(js|css|images)\//.test(req.url)
        },

        // The default req/res serializers log every header; keep what's useful
        serializers: {
            req: (req) => ({ id: req.id, method: req.method, url: req.originalUrl || req.url }),
            res: (res) => ({ statusCode: res.statusCode })
        }
    });
}

module.exports = createRequestLogger(logger);
module.exports.createRequestLogger = createRequestLogger;
module.exports.resolveRequestId = resolveRequestId;
