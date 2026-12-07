
require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("./config/db");
const Product = require("./models/Product");

const products = [
    {
        name: "Wireless Mouse",
        image: "https://placehold.co/300x200?text=Mouse",
        price: 799,
        stock: 20,
        description: "Ergonomic wireless optical mouse."
    },
    {
        name: "Mechanical Keyboard",
        image: "https://placehold.co/300x200?text=Keyboard",
        price: 2499,
        stock: 15,
        description: "Mechanical keyboard for productivity."
    },
    {
        name: "Headphones",
        image: "https://placehold.co/300x200?text=Headphones",
        price: 1499,
        stock: 25,
        description: "Comfortable over-ear headphones."
    },
    {
        name: "USB Hub",
        image: "https://placehold.co/300x200?text=USB+Hub",
        price: 599,
        stock: 30,
        description: "Multi-port USB connectivity hub."
    }
];

async function seedProducts() {
    try {
        await connectDB();

        await Product.deleteMany({});

        await Product.insertMany(products);

        console.log("Products added successfully");

    } catch (error) {
        console.error("Seeding failed:", error);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

seedProducts();
