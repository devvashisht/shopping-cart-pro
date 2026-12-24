// Live cart updates over Socket.IO, loaded on every page by the footer.
// Updates the nav badge and re-broadcasts each cart as a window
// "cart:updated" event, which cart.js uses to redraw the cart.
// Wrapped in a function so its variables don't clash with page scripts.
(function () {
    const badge = document.getElementById("cart-count");

    if (!window.Session.isLoggedIn() || typeof io !== "function") {
        return;
    }

    // The browser sends the login cookie with the connection request
    const socket = io();

    socket.on("cart:updated", (cart) => {
        if (badge) {
            badge.textContent = cart.totalItems;
            badge.hidden = cart.totalItems === 0;
        }

        window.dispatchEvent(new CustomEvent("cart:updated", { detail: cart }));
    });

    // Stops a loop if the server refuses even a new token
    let justRefreshed = false;

    socket.on("connect", () => {
        justRefreshed = false;
    });

    // Socket.IO doesn't retry after a refusal, so reconnecting is up to us
    async function renewAndReconnect() {
        try {
            if (justRefreshed || !(await window.Session.refresh())) {
                window.Session.handleUnauthorized();
                return;
            }

            justRefreshed = true;
            socket.connect();
        } catch {
            // The server can't renew the login right now
            setTimeout(renewAndReconnect, 5000);
        }
    }

    // The server closed the connection: the token expired, or the login ended,
    // perhaps on another device. Renewing finds out which. (After a network
    // problem or a restart the reason differs, and Socket.IO reconnects.)
    socket.on("disconnect", (reason) => {
        if (reason === "io server disconnect" && !window.Session.isLoggingOut()) {
            renewAndReconnect();
        }
    });

    socket.on("connect_error", (error) => {
        // The server rejected the token (see socket.js): same as an HTTP 401
        if (
            error.message === "Invalid or expired token" ||
            error.message === "Authentication token missing"
        ) {
            renewAndReconnect();
            return;
        }

        // Anything else (server restarting, network) retries automatically
        console.warn("Live cart updates unavailable:", error.message);
    });
})();
