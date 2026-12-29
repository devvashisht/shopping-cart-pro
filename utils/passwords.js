// Hashing and checking passwords with bcrypt

const bcrypt = require("bcrypt");

// How slow a password check is. One more doubles the time.
const BCRYPT_ROUNDS = 12;

// Checked when nobody has the email, so the answer takes as long as for a
// wrong password and doesn't reveal who has an account. It is the hash of a
// random value nobody knows, with the same number of rounds.
const NOBODYS_HASH = "$2b$12$j7yxh7NsDjsSGku.w.kEoOGRz/O.om7SVm4THsbfGfXlrUNKOrEj6";

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

// passwordHash is undefined when there is no such user
const checkPassword = (password, passwordHash) =>
    bcrypt.compare(password, passwordHash ?? NOBODYS_HASH);

module.exports = { hashPassword, checkPassword };
