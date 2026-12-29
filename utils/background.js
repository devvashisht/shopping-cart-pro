// Work that goes on after the response was sent, because the user shouldn't
// wait for it, or because the waiting time would tell them something. A
// shutdown waits for it (utils/shutdown.js).
//
// It lives in this process's memory: a crash loses it. Phase 5 moves such
// work to a job queue, which survives that and tries again.

const running = new Set();

// Starts the async function `task`. Nobody waits for the result, so an error
// goes to the log; unhandled, it would end the whole process.
function runInBackground(log, name, task) {
    const work = Promise.resolve()
        .then(task)
        .catch((err) => log.error({ err }, `Background work failed: ${name}`))
        .finally(() => running.delete(work));

    running.add(work);
}

// Resolves when nothing is running any more, including work that was started
// in the meantime
async function backgroundWorkDone() {
    while (running.size > 0) {
        await Promise.all(running);
    }
}

module.exports = { runInBackground, backgroundWorkDone };
