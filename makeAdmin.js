// Makes an existing user an admin, or a customer again:
//
//   node makeAdmin.js you@example.com
//   node makeAdmin.js you@example.com --remove
//
// No API route can do this, so a mistake in the website can't hand out the
// role. It takes someone who can run commands on the server.

require("dotenv").config({ quiet: true });

const mongoose = require("mongoose");

const connectDB = require("./config/db");
const User = require("./models/User");
const { recordEvent } = require("./utils/audit");
const logger = require("./utils/logger");

// Throws an Error with a message for the person at the keyboard
async function changeRole(typedEmail, role) {
    const email = typedEmail.trim().toLowerCase();
    const user = await User.findOne(mongoose.sanitizeFilter({ email }));

    if (!user) {
        throw new Error(`No user has the email ${email}. Register it in the shop first.`);
    }

    // Anyone can register any address, also yours before you do
    if (role === "admin" && !user.emailVerifiedAt) {
        throw new Error(
            `${email} hasn't confirmed the address yet. Open the link in the email first.`
        );
    }

    if (user.role === role) {
        return;
    }

    await User.updateOne({ _id: user._id }, { $set: { role } });

    // There is no request here, so the event has no IP address or request ID
    await recordEvent(
        { log: logger },
        role === "admin" ? "admin_granted" : "admin_removed",
        user._id
    );
}

async function main() {
    const args = process.argv.slice(2);
    const emails = args.filter((arg) => !arg.startsWith("--"));
    const options = args.filter((arg) => arg.startsWith("--"));

    if (emails.length !== 1 || options.some((option) => option !== "--remove")) {
        console.error("Usage: node makeAdmin.js <email> [--remove]");
        process.exitCode = 1;
        return;
    }

    const role = options.length > 0 ? "customer" : "admin";

    await connectDB();

    try {
        await changeRole(emails[0], role);
        console.log(`${emails[0]} is now: ${role}. Log in again to see the change in the menu.`);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

// Not when a test imports changeRole
if (require.main === module) {
    main();
}

module.exports = { changeRole };
