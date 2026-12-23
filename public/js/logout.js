const logoutLink = document.getElementById("logout-link");

if (logoutLink) {
    logoutLink.addEventListener("click", async (event) => {
        event.preventDefault();

        // Only the server can delete the login cookie. If it can't be
        // reached the user is still logged in, so don't pretend otherwise.
        try {
            const response = await fetch("/api/auth/logout", { method: "POST" });

            if (!response.ok) {
                throw new Error(`Logout failed: ${response.status}`);
            }
        } catch {
            logoutLink.textContent = "Logout failed, try again";
            return;
        }

        window.Session.clear();
        window.location.href = "/login";
    });
}
