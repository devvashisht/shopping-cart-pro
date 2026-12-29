// The forms on /forgot-password and /reset-password.
// Wrapped in a function so its variables don't clash with other scripts.
(function () {
    const messageBox = document.getElementById("password-message");

    function showMessage(text, type) {
        messageBox.textContent = text;
        messageBox.className = type === "success" ? "success-message" : "error-message";
    }

    // Sends the form's data when it is submitted. After a success the form is
    // hidden: there is nothing left to do in it.
    function onSubmit(form, send) {
        const button = form?.querySelector("button");

        form?.addEventListener("submit", async (event) => {
            event.preventDefault();
            button.disabled = true;

            try {
                const response = await send();
                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.message);
                }

                form.hidden = true;
                showMessage(data.message, "success");
            } catch (error) {
                showMessage(error.message || "Something went wrong. Please try again.", "error");
            } finally {
                button.disabled = false;
            }
        });
    }

    const post = (url, body) =>
        fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });

    onSubmit(document.getElementById("forgot-form"), () =>
        post("/api/auth/forgot-password", {
            email: document.getElementById("email").value.trim()
        })
    );

    onSubmit(document.getElementById("reset-form"), async () => {
        // After the #, so the browser never sent it to the server by itself
        const token = new URLSearchParams(window.location.hash.slice(1)).get("token");

        if (!token) {
            throw new Error("Please open this page with the link from our email.");
        }

        // The server ends all of the user's logins, perhaps also the one in
        // this browser. logOut: that isn't a login that ended unexpectedly.
        const response = await window.Session.logOut(() =>
            post("/api/auth/reset-password", {
                token,
                password: document.getElementById("password").value
            })
        );

        if (response.ok) {
            const { user } = await response.clone().json();

            window.Session.loginsEnded(user.id);
            // The link is used up; take it out of the address and the history
            window.history.replaceState(null, "", window.location.pathname);
        }

        return response;
    });
})();
