const { z } = require("zod");

const { productId } = require("./common");

const productParams = z.object({ id: productId });

module.exports = { productParams };
