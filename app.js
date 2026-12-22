// Express application: middleware, views, routes and error handlers.
// It does not listen or connect to MongoDB, so tests can import it
// directly (for example with Supertest). server.js starts it for real.

const express = require("express");
const path = require("path");

const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const pageRoutes = require("./routes/pageRoutes");
const healthRoutes = require("./routes/healthRoutes");
const requestLogger = require("./middleware/requestLogger");
const { closeConnectionWhileShuttingDown } = require("./middleware/shutdown");
const { securityHeaders, corsPolicy } = require("./middleware/security");
const { createApiLimiter, createAuthLimiter } = require("./middleware/rateLimit");
const config = require("./config");

const app = express();

// Number of proxies in front of the app; decides what req.ip is, and so
// which client each rate limit applies to
app.set("trust proxy", config.trustProxy);

// First, so every request (even a 404) gets an ID and a log line
app.use(requestLogger);

// Set by server.js on SIGTERM/SIGINT; read here and by /health/ready
app.set("shuttingDown", false);
app.use(closeConnectionWhileShuttingDown);

// Before any route, so every response (pages, API, static files, errors)
// gets the headers, and CORS preflights are answered here
app.use(securityHeaders);
app.use(corsPolicy);

// Health checks: before the rate limits, since load balancers poll them often.
// /api/health is the original check, kept for existing callers; it answers
// the same question as /health/live.
app.use("/health", healthRoutes);
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "Shopping Cart API is running"
    });
});

// Before the body parsers, so a blocked request is refused before its body
// is read. Pages and static files aren't limited.
app.use("/api", createApiLimiter());
app.use("/api/auth", createAuthLimiter());

// Body parsers. JSON bodies can hold objects such as { "$ne": null }, so
// every controller checks types before querying (NoSQL operator injection).
// Form bodies are kept flat: with extended: true, the qs library would turn
// email[$regex]=. into { email: { $regex: "." } }. Our pages send JSON only.
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// EJS configuration
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// The store opens on the product list
app.get("/", (req, res) => {
    res.redirect("/products");
});

app.use(express.static(path.join(__dirname, "public")));

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/products", productRoutes);
app.use("/api/cart", cartRoutes);

// EJS pages
app.use("/", pageRoutes);

// Unknown route handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found"
    });
});

// Error handling middleware
app.use((err, req, res, next) => {
    // req.log adds this request's ID; "err" gets pino's error serializer
    // (type, message, stack)
    req.log.error({ err }, "Unhandled error");

    if (res.headersSent) {
        return next(err);
    }

    res.status(500).json({
        success: false,
        message: "Internal server error"
    });
});

module.exports = app;
