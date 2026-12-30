// Sends email. With SMTP_URL set, through that mail server. Without it (in
// development and in tests), each email is saved as a text file in MAIL_DIR,
// so no account is needed and nothing reaches a real person.

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const nodemailer = require("nodemailer");

const config = require("../config");

// The user waits for the answer meanwhile. nodemailer's own limits are up to
// 10 minutes.
const SMTP_TIMEOUT_MS = 5000;

// Both return sendMail({ to, subject, text }), which throws if it fails.
// createMailer is exported so tests can use their own settings.
function createMailer({ smtpUrl, from, dir, requireTls }) {
    return smtpUrl ? smtpMailer({ smtpUrl, from, requireTls }) : folderMailer({ from, dir });
}

function smtpMailer({ smtpUrl, from, requireTls = false }) {
    const transport = nodemailer.createTransport({
        url: smtpUrl,
        // An smtp:// connection starts unencrypted, and switches to TLS if the
        // server offers it. Without this, no offer means that the login and
        // the links in emails are sent readable. smtps:// always encrypts.
        requireTLS: requireTls,
        connectionTimeout: SMTP_TIMEOUT_MS,
        greetingTimeout: SMTP_TIMEOUT_MS,
        socketTimeout: SMTP_TIMEOUT_MS
    });

    return async ({ to, subject, text }) => {
        // As an object, because a string is read as a list: "x,victim@example.com"
        // passes our email check, and would go to victim@example.com
        await transport.sendMail({ from, to: { name: "", address: to }, subject, text });
    };
}

function folderMailer({ from, dir }) {
    return async ({ to, subject, text }) => {
        // Not named after the address: it may contain slashes
        const time = new Date().toISOString().replaceAll(":", "-");
        const file = path.join(dir, `${time}-${crypto.randomBytes(4).toString("hex")}.txt`);

        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(file, `From: ${from}\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
    };
}

module.exports = { sendMail: createMailer(config.mail), createMailer };
