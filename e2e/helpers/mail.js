// Reads the emails that the server saves as files. So the server must run in
// this folder and without SMTP_URL.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MAIL_DIR = process.env.MAIL_DIR || "mail";

// The link to `page` in the newest email to this address. Waits for one that
// isn't `previous`, because some emails are sent after the page has its answer.
// Returns the path only: APP_URL may differ from BASE_URL.
async function linkSentTo(email, page, previous) {
    for (let i = 0; i < 50; i++) {
        const names = fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).sort().reverse() : [];
        const link = names
            .map((name) => fs.readFileSync(path.join(MAIL_DIR, name), "utf8"))
            .filter((text) => text.includes(`To: ${email}\n`))
            .map((text) => text.match(/(\/[\w-]+)#token=[\w-]+/))
            .find((match) => match?.[1] === page)?.[0];

        if (link && link !== previous) {
            return link;
        }

        await new Promise((resolve) => setTimeout(resolve, 100));
    }

    assert.fail(`No email in "${MAIL_DIR}". Is SMTP_URL set, or does the server run elsewhere?`);
}

module.exports = { linkSentTo };
