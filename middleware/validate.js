// Checks a request against zod schemas before its controller runs:
//
//   router.patch("/items/:productId", validate({ params, body }), controller)
//
// Valid: the parsed values (trimmed, defaults filled in, unknown fields
// dropped) go in req.valid.params / .query / .body, and the controller reads
// only those. Invalid: 400 with every problem, and the controller never runs.

// Checked in this order, so `message` names a bad URL before a bad body
const PARTS = ["params", "query", "body"];

// One entry per field: a value can break several rules at once (an empty
// email is missing and also malformed), and the first says it best.
// Never includes the submitted value: it may be a password.
function toErrors(part, issues) {
    const errors = new Map();

    for (const issue of issues) {
        // An empty path means the whole part is wrong: an array as body, or
        // a rule of ours about all fields together ("custom"), which has its
        // own message
        const field = issue.path.join(".") || part;
        const ownMessage = issue.path.length > 0 || issue.code === "custom";

        if (!errors.has(field)) {
            errors.set(field, ownMessage ? issue.message : `${part} must be an object`);
        }
    }

    return [...errors].map(([field, message]) => ({ field, message }));
}

function validate(schemas) {
    // A typo such as { boddy: schema } would otherwise skip validation
    for (const part of Object.keys(schemas)) {
        if (!PARTS.includes(part)) {
            throw new Error(`validate: unknown request part "${part}"`);
        }
    }

    const parts = PARTS.filter((part) => schemas[part]);

    return (req, res, next) => {
        const valid = {};
        const errors = [];

        for (const part of parts) {
            // Express 5 leaves req.body undefined when no body is sent; {}
            // makes the schema report which fields are missing
            const result = schemas[part].safeParse(req[part] ?? {});

            if (result.success) {
                valid[part] = result.data;
            } else {
                errors.push(...toErrors(part, result.error.issues));
            }
        }

        if (errors.length > 0) {
            return res.status(400).json({ success: false, message: errors[0].message, errors });
        }

        // Not written back to req.query: in Express 5 it's a getter, and a
        // separate name shows that a controller reads checked values
        req.valid = valid;
        next();
    };
}

module.exports = { validate };
