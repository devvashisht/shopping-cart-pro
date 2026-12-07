
const cartItemsContainer = document.getElementById("cart-items");
const totalItemsElement = document.getElementById("total-items");
const totalPriceElement = document.getElementById("total-price");
const cartMessage = document.getElementById("cart-message");

const token = localStorage.getItem("token");

// Format Indian currency
function formatPrice(price) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2
    }).format(price);
}

// Display messages
function showMessage(message, type = "success") {
    cartMessage.textContent = message;

    cartMessage.className =
        type === "error" ? "error-message" : "success-message";
}

// Fetch cart from backend
async function loadCart() {

    if (!token) {
        cartItemsContainer.textContent =
            "Please login to view your shopping cart.";

        document.getElementById("cart-summary").style.display = "none";
        return;
    }

    try {

        const response = await fetch("/api/cart", {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${token}`
            }
        });

        // Expired or invalid token: clear it and go to login
        if (response.status === 401) {
            window.Session.handleUnauthorized();
            return;
        }

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Unable to load cart");
        }

        renderCart(result.data);

    } catch (error) {

        cartItemsContainer.textContent = error.message;
        showMessage(error.message, "error");

    }
}

// Create a cart action button (−, + or ×)
function createActionButton(action, productId, text, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.dataset.action = action;
    button.dataset.productId = productId;
    button.setAttribute("aria-label", label);
    button.title = label;
    return button;
}

// Create a table cell, optionally with a class
function createCell(tag, className) {
    const cell = document.createElement(tag);
    if (className) {
        cell.className = className;
    }
    return cell;
}

// Render cart products as a table: Item | Quantity | Price | Actions
function renderCart(cart) {

    cartItemsContainer.innerHTML = "";

    const items = (cart.items || []).filter(item => item.product);

    if (items.length === 0) {

        cartItemsContainer.textContent =
            "Your shopping cart is empty.";

    } else {

        const table = document.createElement("table");
        table.className = "cart-table";

        const headRow = document.createElement("tr");

        ["Item", "Quantity", "Price", "Actions"].forEach(heading => {
            const th = document.createElement("th");
            th.scope = "col";
            th.textContent = heading;
            headRow.appendChild(th);
        });

        const thead = document.createElement("thead");
        thead.appendChild(headRow);

        const tbody = document.createElement("tbody");

        items.forEach(item => {

            const product = item.product;

            const row = document.createElement("tr");
            row.className = "cart-item";

            // Item: thumbnail + name
            const itemCell = createCell("td");

            const itemInfo = document.createElement("div");
            itemInfo.className = "cart-item-info";

            const image = document.createElement("img");
            image.src = product.image;
            image.alt = "";
            image.className = "cart-product-image";

            const name = document.createElement("span");
            name.textContent = product.name;

            itemInfo.append(image, name);
            itemCell.appendChild(itemInfo);

            // Quantity: − n +
            const quantityCell = createCell("td");

            const quantityControls = document.createElement("div");
            quantityControls.className = "quantity-controls";

            const quantity = document.createElement("span");
            quantity.className = "quantity-value";
            quantity.textContent = item.quantity;

            quantityControls.append(
                createActionButton(
                    "decrease",
                    product._id,
                    "−",
                    `Decrease quantity of ${product.name}`
                ),
                quantity,
                createActionButton(
                    "increase",
                    product._id,
                    "+",
                    `Increase quantity of ${product.name}`
                )
            );

            quantityCell.appendChild(quantityControls);

            // Price: line subtotal, with unit price underneath
            const priceCell = createCell("td", "cart-price");

            const subtotal = document.createElement("span");
            subtotal.className = "cart-subtotal";
            subtotal.textContent = formatPrice(item.subtotal);

            const unitPrice = document.createElement("small");
            unitPrice.textContent =
                `${formatPrice(product.price)} each`;

            priceCell.append(subtotal, unitPrice);

            // Actions: × remove icon
            const actionsCell = createCell("td", "cart-actions");

            const removeButton = createActionButton(
                "remove",
                product._id,
                "×",
                `Remove ${product.name} from cart`
            );
            removeButton.className = "remove-btn";

            actionsCell.appendChild(removeButton);

            row.append(itemCell, quantityCell, priceCell, actionsCell);
            tbody.appendChild(row);

        });

        table.append(thead, tbody);
        cartItemsContainer.appendChild(table);

    }

    // Update cart summary
    totalItemsElement.textContent = cart.totalItems || 0;

    totalPriceElement.textContent =
        formatPrice(cart.totalPrice || 0);

}

// Handle all cart buttons
cartItemsContainer.addEventListener("click", async (event) => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const productId = button.dataset.productId;
    const action = button.dataset.action;

    button.disabled = true;

    try {

        let response;

        if (action === "increase" || action === "decrease") {

            response = await fetch(
                `/api/cart/items/${productId}`,
                {
                    method: "PATCH",

                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${token}`
                    },

                    body: JSON.stringify({ action })
                }
            );

        } else if (action === "remove") {

            response = await fetch(
                `/api/cart/items/${productId}`,
                {
                    method: "DELETE",

                    headers: {
                        "Authorization": `Bearer ${token}`
                    }
                }
            );

        }

        if (response.status === 401) {
            window.Session.handleUnauthorized();
            return;
        }

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.message || "Cart update failed");
        }

        showMessage(result.message || "Cart updated successfully");

        // The response carries the updated cart; other tabs get it over Socket.IO
        renderCart(result.data);

    } catch (error) {

        showMessage(error.message, "error");

        button.disabled = false;

    }

});

// Redraw when the cart changes in another tab or device (sent by cart-live.js)
window.addEventListener("cart:updated", (event) => {
    if (token) {
        renderCart(event.detail);
    }
});

// Load cart when page opens
loadCart();
