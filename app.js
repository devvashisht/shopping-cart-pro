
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
const requestLogger = require("./middleware/requestLogger");
const { securityHeaders, corsPolicy } = require("./middleware/security");

const app = express();

// First, so every request (even a 404) gets an ID and a log line
app.use(requestLogger);

// Before any route, so every response (pages, API, static files, errors)
// gets the headers, and CORS preflights are answered here
app.use(securityHeaders);
app.use(corsPolicy);

// Built-in middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// EJS configuration
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// The store opens on the product list
app.get("/", (req, res) => {
    res.redirect("/products");
});

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "Shopping Cart API is running"
    });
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
