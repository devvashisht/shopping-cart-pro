const { z } = require("zod");

const { productId } = require("./common");

const QUANTITY = "Quantity must be a positive whole number";
const ACTION = "Action must be increase or decrease";

// Not coerced: "2" is refused. JSON has real numbers, so a string here is a
// bug in the caller.
const addToCartBody = z.object({
    productId,
    quantity: z.number({ error: QUANTITY }).int(QUANTITY).min(1, QUANTITY).default(1)
});

const cartItemParams = z.object({ productId });

const updateCartBody = z.object({
    action: z.enum(["increase", "decrease"], { error: ACTION })
});

module.exports = { addToCartBody, cartItemParams, updateCartBody };
