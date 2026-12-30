// Sending email: over SMTP when SMTP_URL is set, otherwise into a folder.
// The SMTP tests talk to a small real server, so nothing here is mocked and
// nothing leaves this computer.

const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");

const { createMailer } = require("../utils/mailer");
const { readMails } = require("./helpers/mail");

const FROM = "My Shopping Store <shop@example.com>";
const MESSAGE = { to: "asha@example.com", subject: "Hello", text: "First line\n\nLast line" };

describe("without SMTP_URL", () => {
    let dir;

    beforeEach(async () => {
        dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "shop-mailer-")), "mail");
    });
    afterEach(() => fs.rm(path.dirname(dir), { recursive: true, force: true }));

    test("saves the email as a readable file, and creates the folder", async () => {
        await createMailer({ from: FROM, dir })(MESSAGE);

        expect(await readMails(dir)).toEqual([
            `From: ${FROM}\nTo: asha@example.com\nSubject: Hello\n\nFirst line\n\nLast line\n`
        ]);
    });

    // The rules for addresses allow slashes and dots
    test("an address can't choose where the file goes", async () => {
        await createMailer({ from: FROM, dir })({ ...MESSAGE, to: "../../x@example.com" });

        expect(await readMails(dir)).toHaveLength(1);
        expect(await fs.readdir(path.dirname(dir))).toEqual(["mail"]);
    });
});

describe("with SMTP_URL", () => {
    let server;
    let received;
    let sockets;

    // Says yes to everything, and remembers what it was told
    beforeEach(async () => {
        received = "";
        sockets = new Set();
        server = net.createServer((socket) => {
            let inMessage = false;
            sockets.add(socket);
            socket.on("error", () => {});
            socket.write("220 test\r\n");
            socket.setEncoding("utf8").on("data", (data) => {
                received += data;

                for (const line of data.split("\r\n").slice(0, -1)) {
                    if (inMessage) {
                        if (line === ".") {
                            inMessage = false;
                            socket.write("250 saved\r\n");
                        }
                    } else if (line === "DATA") {
                        inMessage = true;
                        socket.write("354 go ahead\r\n");
                    } else {
                        socket.write(line === "QUIT" ? "221 bye\r\n" : "250 ok\r\n");
                    }
                }
            });
        });
        await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    });
    afterEach(async () => {
        sockets.forEach((socket) => socket.destroy());
        await new Promise((resolve) => server.close(resolve));
    });

    const mailer = () =>
        createMailer({ smtpUrl: `smtp://127.0.0.1:${server.address().port}`, from: FROM });

    test("sends the email to the server", async () => {
        await mailer()(MESSAGE);

        expect(received).toMatch(/^MAIL FROM:<shop@example\.com>/m);
        expect(received).toMatch(/^RCPT TO:<asha@example\.com>/m);
        expect(received).toMatch(/^Subject: Hello\r$/m);
        expect(received).toContain("First line\r\n\r\nLast line");
    });

    // In a To header, a comma separates two people
    test("an address with a comma never becomes a second recipient", async () => {
        await mailer()({ ...MESSAGE, to: "x,victim@example.com" }).catch(() => {});

        expect(received).not.toContain("RCPT TO:<victim@example.com>");
    });

    // This server offers no encryption. Someone between us and a real one can
    // make it look the same, by removing its offer.
    test("with requireTls, sends neither login nor email unencrypted", async () => {
        const smtpUrl = `smtp://user:secret@127.0.0.1:${server.address().port}`;
        const send = createMailer({ smtpUrl, from: FROM, requireTls: true });

        await expect(send(MESSAGE)).rejects.toThrow();
        expect(received).toContain("EHLO");
        expect(received).not.toMatch(/AUTH|MAIL FROM/);
    });

    test("fails when the server can't be reached", async () => {
        const send = createMailer({ smtpUrl: "smtp://127.0.0.1:1", from: FROM });

        await expect(send(MESSAGE)).rejects.toThrow();
    });
});
