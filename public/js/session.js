
// Login state for every page. Loaded by the header right after the nav,
// before any page script, so it can clear an expired token first.
//  - Shows "Hi, <name>" + Logout when logged in, Login + Register when not
//  - window.Session.handleUnauthorized(): clear the session and go to login
// Wrapped in a function so its variables don't clash with page scripts.
(function () {

    const AUTH_PAGES = ["/login", "/register"];

    function clearSession() {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
    }

    // Called on any 401 from the API or a rejected socket token
    function handleUnauthorized() {
        clearSession();

        if (!AUTH_PAGES.includes(window.location.pathname)) {
            window.location.href = "/login?expired=1";
        }
    }

    // Read the exp claim without verifying (the server still verifies)
    function isTokenExpired(token) {
        try {
            const payload = token.split(".")[1]
                .replace(/-/g, "+")
                .replace(/_/g, "/");

            const { exp } = JSON.parse(atob(payload));

            return typeof exp === "number" && exp * 1000 <= Date.now();
        } catch {
            // Malformed token: treat it as expired
            return true;
        }
    }

    function readUser() {
        try {
            return JSON.parse(localStorage.getItem("user"));
        } catch {
            return null;
        }
    }

    let token = localStorage.getItem("token");

    if (token && isTokenExpired(token)) {
        token = null;
        handleUnauthorized();
    }

    // Toggle nav links for the current login state
    const loggedIn = Boolean(token);

    document.querySelectorAll("[data-auth='guest']").forEach(element => {
        element.hidden = loggedIn;
    });

    document.querySelectorAll("[data-auth='user']").forEach(element => {
        element.hidden = !loggedIn;
    });

    const userName = document.getElementById("nav-user-name");
    const user = loggedIn ? readUser() : null;

    if (userName) {
        userName.textContent = (user && user.name) || "there";
    }

    window.Session = {
        handleUnauthorized
    };

})();
