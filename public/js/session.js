// Login state for every page. Loaded by the header right after the nav,
// before any page script.
//  - Shows "Hi, <name>" + Logout when logged in, Login + Register when not
//  - Shows admins the link to manage products
//  - Asks users to confirm their email address until they have
//  - window.Session: start, clear, isLoggedIn, emailConfirmed, loginsEnded,
//    fetch, refresh, logOut, isLoggingOut, handleUnauthorized
//
// The login tokens are in httpOnly cookies that scripts can't read, so the
// page can't check them. It remembers only who logged in (localStorage
// "user"), to choose what to show. That is a hint, not proof: the server
// checks the cookie on every request, and a 401 clears the hint.
//
// The access token lasts minutes. When it runs out the server answers 401,
// and Session.fetch gets a new one and repeats the request.
// Wrapped in a function so its variables don't clash with page scripts.
(function () {
    // Pages that work without a login. When a login turns out to be over, the
    // user stays here: going to /login would lose the link from an email.
    const GUEST_PAGES = [
        "/login",
        "/register",
        "/verify-email",
        "/forgot-password",
        "/reset-password"
    ];

    function readUser() {
        try {
            return JSON.parse(localStorage.getItem("user"));
        } catch {
            return null;
        }
    }

    function isLoggedIn() {
        return readUser() !== null;
    }

    // Toggle nav links for the current login state
    function renderNav() {
        const user = readUser();

        document.querySelectorAll("[data-auth='guest']").forEach((element) => {
            element.hidden = user !== null;
        });

        document.querySelectorAll("[data-auth='user']").forEach((element) => {
            element.hidden = user === null;
        });

        // Hides a link that would be useless to others; it protects nothing.
        // The server reads the role from the database on every request.
        document.querySelectorAll("[data-auth='admin']").forEach((element) => {
            element.hidden = user?.role !== "admin";
        });

        // Logins from before this existed don't say, so it stays hidden
        document.querySelectorAll("[data-auth='unverified']").forEach((element) => {
            element.hidden = user?.emailVerified !== false;
        });

        const userName = document.getElementById("nav-user-name");

        if (userName) {
            userName.textContent = (user && user.name) || "there";
        }
    }

    // After a successful login
    function start(user) {
        localStorage.setItem("user", JSON.stringify(user));
        renderNav();
    }

    // The link may belong to another user than the one logged in here
    function emailConfirmed(userId) {
        const user = readUser();

        if (user?.id === userId) {
            start({ ...user, emailVerified: true });
        }
    }

    function clear() {
        localStorage.removeItem("user");
        renderNav();
    }

    // A new password ended all logins of this user, who may be another one
    // than the user logged in here
    function loginsEnded(userId) {
        if (readUser()?.id === userId) {
            clear();
        }
    }

    let refreshing = null;

    async function requestRefresh() {
        const response = await fetch("/api/auth/refresh", {
            method: "POST",
            // Finish even if the user leaves the page: the old refresh token
            // is used up, so the answer with the new one must not get lost
            keepalive: true
        });

        // Only a 401 means the login is over. A server error or a rate limit
        // passes, and must not log anyone out.
        if (!response.ok && response.status !== 401) {
            throw new Error("Unable to renew your login. Please try again.");
        }

        return response.ok;
    }

    // Gets a new access token. True if that worked, false if the user has to
    // log in again. Callers on the same page share one request.
    function refresh() {
        refreshing ??= requestRefresh().finally(() => {
            refreshing = null;
        });

        return refreshing;
    }

    // fetch for requests that need a login. A 401 from it is final. Repeating
    // is safe: a request answered with 401 has changed nothing.
    async function fetchWithLogin(url, options) {
        const response = await fetch(url, options);

        if (response.status === 401 && (await refresh())) {
            return fetch(url, options);
        }

        return response;
    }

    // While this page logs out, the server closes its live connection. That
    // must not count as a login that ended unexpectedly.
    let loggingOut = false;

    // Runs the request that logs out. Returns its response, or throws; then
    // the user is still logged in.
    async function logOut(sendRequest) {
        loggingOut = true;

        try {
            const response = await sendRequest();
            loggingOut = response.ok;
            return response;
        } catch (error) {
            loggingOut = false;
            throw error;
        }
    }

    // Called when a login is over: a 401 from Session.fetch, or a socket that
    // is refused even after a refresh
    function handleUnauthorized() {
        clear();

        if (!GUEST_PAGES.includes(window.location.pathname)) {
            window.location.href = "/login?expired=1";
        }
    }

    // Earlier versions kept the token here, where any script could read it
    localStorage.removeItem("token");

    renderNav();

    window.Session = {
        start,
        clear,
        isLoggedIn,
        emailConfirmed,
        loginsEnded,
        fetch: fetchWithLogin,
        refresh,
        logOut,
        isLoggingOut: () => loggingOut,
        handleUnauthorized
    };
})();
