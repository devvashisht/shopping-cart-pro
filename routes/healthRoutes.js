// Two health checks for whatever runs the app (Docker, Kubernetes, a load
// balancer). They answer different questions, and get different reactions:
//
// - /health/live: is the process alive and is its event loop answering?
//   If not, the process is stuck: restart it. Deliberately ignores the
//   database: if MongoDB goes down, restarting every app server won't fix it
//   and only adds a stampede of reconnects.
// - /health/ready: can this instance serve traffic right now? If not, stop
//   sending it requests, but don't restart it. False while the database is
//   disconnected and during a graceful shutdown.

const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

// A health answer is about this moment; no proxy or browser may cache it
router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});

router.get("/live", (req, res) => {
    res.json({ success: true, message: "Alive" });
});

router.get("/ready", (req, res) => {
    // "connected", "connecting", "disconnected", ... (mongoose.STATES)
    const database = mongoose.STATES[mongoose.connection.readyState];

    // Checked first: during a shutdown the database is still up, but this
    // instance is about to go and must get no new traffic
    if (req.app.get("shuttingDown")) {
        return res
            .status(503)
            .json({ success: false, message: "Shutting down", data: { database } });
    }

    if (database !== "connected") {
        return res
            .status(503)
            .json({ success: false, message: "Database not connected", data: { database } });
    }

    res.json({ success: true, message: "Ready", data: { database } });
});

module.exports = router;
