const mongoose = require("mongoose");

const User = require("../models/User");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const config = require("../config");

// REGISTER USER
async function registerUser(req, res, next) {
    try {
        const { name, email, password } = req.valid.body;

        // Check if user already exists. sanitizeFilter is a backstop: if the
        // route's schema were ever removed, an operator object would become
        // a plain value ({ $eq: ... }) instead of matching other users.
        const existingUser = await User.findOne(mongoose.sanitizeFilter({ email }));

        if (existingUser) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 12);

        // Create user
        const user = await User.create({
            name,
            email,
            password: hashedPassword
        });

        res.status(201).json({
            success: true,
            message: "Registration successful",
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: "Email already registered"
            });
        }

        next(error);
    }
}

async function loginUser(req, res, next) {
    try {
        const { email, password } = req.valid.body;

        // Find user and explicitly include password. The schema makes email a
        // string; sanitizeFilter is the backstop (see registerUser)
        const user = await User.findOne(mongoose.sanitizeFilter({ email })).select("+password");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        // Compare password
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        // Generate JWT
        const token = jwt.sign({}, config.jwt.secret, {
            subject: user._id.toString(),
            expiresIn: config.jwt.expiresIn,
            algorithm: "HS256"
        });

        res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });
    } catch (error) {
        next(error);
    }
}

module.exports = {
    registerUser,
    loginUser
};
