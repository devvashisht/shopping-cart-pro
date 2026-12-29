// Writes to the audit log. The server log says how the app is running and is
// thrown away; the audit log says what people did, and can be searched by
// account.

const AuditEvent = require("../models/AuditEvent");

// Never throws. Users must be able to log in and out even when the event
// can't be saved, so that is reported in the server log instead.
// `details` is for the fields that only some actions have: { product }.
async function recordEvent(req, action, userId, details = {}) {
    try {
        await AuditEvent.create({
            ...details,
            action,
            user: userId,
            ip: req.ip,
            requestId: req.id
        });
    } catch (err) {
        req.log.error({ err, action, userId }, "Unable to save an audit event");
    }
}

module.exports = { recordEvent };
