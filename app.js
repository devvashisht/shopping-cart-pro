// Express application: middleware, views, routes and error handlers.
// It does not listen or connect to MongoDB, so tests can import it
// directly (for example with Supertest). server.js starts it for real.

const express = require("express");
const path = require("path");
const compression = require("compression");

const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const pageRoutes = require("./routes/pageRoutes");
const healthRoutes = require("./routes/healthRoutes");
const requestLogger = require("./middleware/requestLogger");
const errorHandler = require("./middleware/errorHandler");
const { closeConnectionWhileShuttingDown } = require("./middleware/shutdown");
const { securityHeaders, corsPolicy } = require("./middleware/security");
const { requireHttps } = require("./middleware/https");
const { refuseOtherSites } = require("./middleware/csrf");
const { createApiLimiter, createAuthLimiter } = require("./middleware/rateLimit");
const { revalidate, neverStore, staticFiles } = require("./middleware/caching");
const { asset } = require("./utils/assets");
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

// Compresses responses over 1 KB with brotli or gzip, whichever the browser
// accepts. Wraps res.write/res.end, so it must come before whatever answers.
// Already compressed types (images) are skipped.
app.use(compression());

// Cache-Control for every response that doesn't set its own
app.use(revalidate);
app.use("/api", neverStore);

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

// After the health checks: load balancers ask for those directly, without https
app.use(requireHttps);

// Before the rate limits, so another site's page can't use up a visitor's
// login attempts. For every route, so a new one is protected by default.
app.use(refuseOtherSites);

// Before the body parsers, so a blocked request is refused before its body
// is read. Pages and static files aren't limited.
app.use("/api", createApiLimiter());
app.use("/api/auth", createAuthLimiter());

// Body parsers. JSON bodies can hold objects such as { "$ne": null }, so
// every route validates them with a schema first (NoSQL operator injection).
// Form bodies are kept flat: with extended: true, the qs library would turn
// email[$regex]=. into { email: { $regex: "." } }. Our pages send JSON only.
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// EJS configuration
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Views link to scripts and styles with <%= asset("/js/cart.js") %>
app.locals.asset = asset;

// The store opens on the product list
app.get("/", (req, res) => {
    res.redirect("/products");
});

app.use(staticFiles);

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

// Last: 4xx for unreadable requests, 500 for everything else
app.use(errorHandler);

module.exports = app;
