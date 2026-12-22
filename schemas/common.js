// Building blocks shared by the request schemas

const { z } = require("zod");

// A MongoDB ObjectId as it appears in a URL or JSON: 24 hex characters.
// Being a string also rules out operator objects such as { "$ne": null }.
const objectId = (message) => z.string({ error: message }).regex(/^[a-fA-F0-9]{24}$/, message);

const productId = objectId("Invalid product ID");

// "Name is required" when missing, "Name must be a string" for a wrong type
const text = (label) =>
    z.string({
        error: (issue) =>
            issue.input === undefined ? `${label} is required` : `${label} must be a string`
    });

module.exports = { objectId, productId, text };
