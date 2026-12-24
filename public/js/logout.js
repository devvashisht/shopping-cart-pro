// The Logout and "Logout all devices" links in the nav.
// Wrapped in a function so its variables don't clash with page scripts.
(function () {
    // Only the server can end a login and delete its cookies. If it can't be
    // reached the user is still logged in, so don't pretend otherwise.
    function onClickLogOut(linkId, sendRequest) {
        const link = document.getElementById(linkId);

        link?.addEventListener("click", async (event) => {
            event.preventDefault();

            try {
                const response = await window.Session.logOut(sendRequest);

                // This login was over already, so the server couldn't tell
                // whose devices to log out
                if (response.status === 401) {
                    window.Session.handleUnauthorized();
                    return;
                }

                if (!response.ok) {
                    throw new Error(`Logout failed: ${response.status}`);
                }
            } catch {
                link.textContent = "Logout failed, try again";
                return;
            }

            window.Session.clear();
            window.location.href = "/login";
        });
    }

    onClickLogOut("logout-link", () => fetch("/api/auth/logout", { method: "POST" }));

    // Needs a login, so renew it first if the access token has expired
    onClickLogOut("logout-all-link", () =>
        window.Session.fetch("/api/auth/logout-all", { method: "POST" })
    );
})();
