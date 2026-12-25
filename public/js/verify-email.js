// The button on /verify-email.
// Wrapped in a function so its variables don't clash with other scripts.
(function () {
    const form = document.getElementById("verify-form");
    const button = document.getElementById("verify-btn");
    const messageBox = document.getElementById("verify-message");

    function showMessage(text, type) {
        messageBox.textContent = text;
        messageBox.className = type === "success" ? "success-message" : "error-message";
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        // After the #, so the browser never sent it to the server by itself
        const token = new URLSearchParams(window.location.hash.slice(1)).get("token");

        if (!token) {
            showMessage("Please open this page with the link from our email.", "error");
            return;
        }

        button.disabled = true;

        try {
            const response = await fetch("/api/auth/verify-email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token })
            });
            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message);
            }

            window.Session.emailConfirmed(data.user.id);
            // The link is used up; take it out of the address and the history
            window.history.replaceState(null, "", window.location.pathname);
            form.hidden = true;
            showMessage("Thank you! Your email address is confirmed.", "success");
        } catch (error) {
            showMessage(error.message || "Something went wrong. Please try again.", "error");
            button.disabled = false;
        }
    });
})();
