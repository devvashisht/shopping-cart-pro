// Without SMTP_URL the app saves each email as a file in MAIL_DIR, which
// tests/setupEnv.js points to a temporary folder

const fs = require("node:fs/promises");
const path = require("node:path");

const DIR = process.env.MAIL_DIR;

// The text of every email, oldest first
async function readMails(dir = DIR) {
    const names = await fs.readdir(dir).catch(() => []);

    return Promise.all(names.sort().map((name) => fs.readFile(path.join(dir, name), "utf8")));
}

async function clearMails() {
    await fs.rm(DIR, { recursive: true, force: true });
}

// Makes sending fail: a file is where the folder should be. Returns a
// function that repairs it.
async function breakMail() {
    await clearMails();
    await fs.mkdir(path.dirname(DIR), { recursive: true });
    await fs.writeFile(DIR, "");

    return clearMails;
}

module.exports = { readMails, clearMails, breakMail };
