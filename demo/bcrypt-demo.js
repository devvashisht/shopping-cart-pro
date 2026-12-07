
const bcrypt = require("bcrypt");

async function passwordDemo() {
    const password = "password123";

    // Hash password
    const hashedPassword = await bcrypt.hash(
        password,
        12
    );

    console.log("Hashed Password:");
    console.log(hashedPassword);

    // Compare password
    const isMatch = await bcrypt.compare(
        password,
        hashedPassword
    );

    console.log("Password Match:", isMatch);
}

passwordDemo();
