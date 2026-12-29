// Work that continues after the response was sent

const { runInBackground, backgroundWorkDone } = require("../utils/background");

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

test("waits for everything that is running, also work started meanwhile", async () => {
    const log = { error: jest.fn() };
    const events = [];

    runInBackground(log, "first", async () => {
        await nextTurn();
        runInBackground(log, "second", async () => {
            await nextTurn();
            events.push("second");
        });
        events.push("first");
    });
    events.push("caller goes on");
    await backgroundWorkDone();

    expect(events).toEqual(["caller goes on", "first", "second"]);
    expect(log.error).not.toHaveBeenCalled();
});

// An unhandled rejection would end the server's process
test("work that fails is logged and doesn't stop anything", async () => {
    const log = { error: jest.fn() };

    runInBackground(log, "sending", () => {
        throw new Error("no mail server");
    });
    await backgroundWorkDone();

    expect(log.error).toHaveBeenCalledTimes(1);
    expect(log.error.mock.calls[0][0].err.message).toBe("no mail server");
});
