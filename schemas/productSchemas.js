const { z } = require("zod");

const { productId, text } = require("./common");

const MAX_PRICE = 10_000_000;
const MAX_STOCK = 1_000_000;

const PRICE = "Price must be a number";
const STOCK = "Stock must be a whole number, 0 or more";
const IMAGE = "Image must be a full address that starts with https://";

const productParams = z.object({ id: productId });

// Pages load images only over https (middleware/security.js), and a path such
// as /lamp.jpg would point at a file that nobody can upload
const isHttpsUrl = (value) => /^https:\/\//i.test(value) && URL.canParse(value);

const name = text("Name")
    .trim()
    .min(1, "Name is required")
    .max(200, "Name is too long (200 characters at most)");

const image = text("Image")
    .trim()
    .max(2000, "Image address is too long (2000 characters at most)")
    .refine(isHttpsUrl, IMAGE);

// Numbers aren't coerced: an empty field would become 0, a free product
const price = z
    .number({ error: PRICE })
    .positive("Price must be more than 0")
    .max(MAX_PRICE, `Price is too high (${MAX_PRICE} at most)`)
    // Rupees and paise
    .refine((value) => Number(value.toFixed(2)) === value, "Price can have at most 2 decimals");

const stock = z
    .number({ error: STOCK })
    .int(STOCK)
    .min(0, STOCK)
    .max(MAX_STOCK, `Stock is too high (${MAX_STOCK} at most)`);

const description = text("Description")
    .trim()
    .max(2000, "Description is too long (2000 characters at most)");

const createProductBody = z.object({
    name,
    image,
    price,
    stock,
    description: description.default("")
});

// Only the fields to change. Without defaults: a default would be filled in
// for a missing field too, and erase the description on every edit.
const updateProductBody = z
    .object({ name, image, price, stock, description })
    .partial()
    .refine((body) => Object.keys(body).length > 0, "Nothing to change");

module.exports = { productParams, createProductBody, updateProductBody };
