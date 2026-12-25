// "Send me a new link" in the notice for users who haven't confirmed their email
// address. session.js decides whether the notice is shown.
// Wrapped in a function so its variables don't clash with page scripts.
(function () {
    const button = document.getElementById("resend-verification");
    const messageBox = document.getElementById("resend-message");

    button.addEventListener("click", async () => {
        button.disabled = true;

        try {
            const response = await window.Session.fetch("/api/auth/verify-email/resend", {
                method: "POST"
            });

            if (response.status === 401) {
                window.Session.handleUnauthorized();
                return;
            }

            const data = await response.json();
            messageBox.textContent = data.message;

            // Confirmed on another device in the meantime
            if (data.user?.emailVerified) {
                window.Session.emailConfirmed(data.user.id);
            }
        } catch {
            messageBox.textContent = "Unable to send the email. Please try again.";
        } finally {
            button.disabled = false;
        }
    });
})();
