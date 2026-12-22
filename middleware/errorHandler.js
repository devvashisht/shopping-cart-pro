// The last middleware: turns anything thrown or passed to next(error) into a
// JSON response. Our bugs are a 500 and are logged in full; a request that
// couldn't even be read is the client's mistake and gets its own 4xx.

const { STATUS_CODES } = require("http");

// body-parser sets `type`; other client errors use the status's own name
const MESSAGES = {
    "entity.parse.failed": "Request body is not valid JSON",
    "entity.too.large": "Request body is too large"
};

// Only errors that Express's own parts blame on the client: http-errors
// (used by body-parser) sets `expose`, and the router throws a URIError for a
// URL like /%zz. A bare `status` isn't enough: an error from a failed call to
// another service can carry status 404, and that's our problem.
function isClientError(err) {
    return (
        err.status >= 400 && err.status < 500 && (err.expose === true || err instanceof URIError)
    );
}

// Express recognises an error handler by its four arguments
function errorHandler(err, req, res, next) {
    const clientError = isClientError(err);

    if (clientError) {
        // Not { err }: body-parser puts the raw body on the error, so a
        // malformed login would write the password to the logs
        req.log.warn({ status: err.status, type: err.type || err.name }, "Unreadable request");
    } else {
        // req.log adds this request's ID; "err" gets pino's error serializer
        // (type, message, stack)
        req.log.error({ err }, "Unhandled error");
    }

    if (res.headersSent) {
        return next(err);
    }

    const status = clientError ? err.status : 500;

    res.status(status).json({
        success: false,
        message: clientError
            ? MESSAGES[err.type] || STATUS_CODES[status] || "Bad Request"
            : "Internal server error"
    });
}

module.exports = errorHandler;
