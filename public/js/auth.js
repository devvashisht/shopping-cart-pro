
const registerForm = document.getElementById("register-form");
const loginForm = document.getElementById("login-form");

const authMessage = document.getElementById("auth-message");

// Display success/error messages
function showAuthMessage(message, type) {

    authMessage.textContent = message;

    authMessage.className =
        type === "success"
            ? "success-message"
            : "error-message";

}

// REGISTRATION
if (registerForm) {

    registerForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const name = document.getElementById("name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        const registerButton =
            document.getElementById("register-btn");

        try {

            registerButton.disabled = true;
            registerButton.textContent = "Registering...";

            const response = await fetch("/api/auth/register", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    name,
                    email,
                    password
                })

            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Registration failed"
                );
            }

            showAuthMessage(
                "Registration successful! Redirecting to login...",
                "success"
            );

            registerForm.reset();

            setTimeout(() => {
                window.location.href = "/login";
            }, 1500);

        } catch (error) {

            showAuthMessage(error.message, "error");

        } finally {

            registerButton.disabled = false;
            registerButton.textContent = "Register";

        }

    });

}


// LOGIN
if (loginForm) {

    // Sent here by session.js after a 401
    if (new URLSearchParams(window.location.search).has("expired")) {
        showAuthMessage(
            "Your session has expired. Please log in again.",
            "error"
        );
    }

    loginForm.addEventListener("submit", async (event) => {

        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        const loginButton =
            document.getElementById("login-btn");

        try {

            loginButton.disabled = true;
            loginButton.textContent = "Logging in...";

            const response = await fetch("/api/auth/login", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({
                    email,
                    password
                })

            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Login failed"
                );
            }

            // Save JWT token
            localStorage.setItem("token", data.token);

            // Save user information
            localStorage.setItem(
                "user",
                JSON.stringify(data.user)
            );

            showAuthMessage(
                "Login successful! Redirecting...",
                "success"
            );

            setTimeout(() => {
                window.location.href = "/products";
            }, 1000);

        } catch (error) {

            showAuthMessage(error.message, "error");

        } finally {

            loginButton.disabled = false;
            loginButton.textContent = "Login";

        }

    });

}
