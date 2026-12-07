
const mongoose = require("mongoose");

const productSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        image: {
            type: String,
            required: true
        },

        price: {
            type: Number,
            required: true,
            min: 0
        },

        stock: {
            type: Number,
            required: true,
            min: 0,
            default: 100,
            validate: {
                validator: Number.isInteger,
                message: "Stock must be a whole number"
            }
        },

        description: {
            type: String,
            default: ""
        }
    },
    {
        timestamps: true
    }
);

const Product = mongoose.model(
    "Product",
    productSchema
);

module.exports = Product;
