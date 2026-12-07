
const addButtons = document.querySelectorAll(
    ".add-to-cart-btn"
);

addButtons.forEach(button => {

    button.addEventListener("click", async () => {

        const productId = button.dataset.productId;

        const messageElement = document.getElementById(
            `message-${productId}`
        );

        // Get JWT token
        const token = localStorage.getItem("token");

        if (!token) {
            messageElement.textContent =
                "Please login before adding products.";

            return;
        }

        try {

            button.disabled = true;
            button.textContent = "Adding...";

            const response = await fetch("/api/cart/add", {

                method: "POST",

                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${token}`
                },

                body: JSON.stringify({
                    productId: productId,
                    quantity: 1
                })

            });

            // Expired or invalid token: clear it and go to login
            if (response.status === 401) {
                window.Session.handleUnauthorized();
                return;
            }

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Unable to add product"
                );
            }

            messageElement.textContent =
                data.message || "Product added successfully!";

            messageElement.style.color = "green";

        } catch (error) {

            messageElement.textContent = error.message;
            messageElement.style.color = "red";

        } finally {

            button.disabled = false;
            button.textContent = "Add to Cart";

        }

    });

});
