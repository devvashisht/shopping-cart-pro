// Login state for every page. Loaded by the header right after the nav,
// before any page script.
//  - Shows "Hi, <name>" + Logout when logged in, Login + Register when not
//  - window.Session: start, clear, isLoggedIn, handleUnauthorized
//
// The login token is in an httpOnly cookie that scripts can't read, so the
// page can't check it. It remembers only who logged in (localStorage "user"),
// to choose what to show. That is a hint, not proof: the server checks the
// cookie on every request, and a 401 clears the hint.
// Wrapped in a function so its variables don't clash with page scripts.
(function () {
    const AUTH_PAGES = ["/login", "/register"];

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

    function clear() {
        localStorage.removeItem("user");
        renderNav();
    }

    // Called on any 401 from the API or a refused socket
    function handleUnauthorized() {
        clear();

        if (!AUTH_PAGES.includes(window.location.pathname)) {
            window.location.href = "/login?expired=1";
        }
    }

    // Earlier versions kept the token here, where any script could read it
    localStorage.removeItem("token");

    renderNav();

    window.Session = { start, clear, isLoggedIn, handleUnauthorized };
})();
