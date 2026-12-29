// /admin/products: the list of products, and one form to add or edit them.
// Wrapped in a function so its variables don't clash with other scripts.
(function () {
    const messageBox = document.getElementById("admin-message");
    const content = document.getElementById("admin-content");
    const rows = document.getElementById("product-rows");
    const form = document.getElementById("product-form");
    const formTitle = document.getElementById("form-title");
    const saveButton = document.getElementById("save-btn");
    const cancelButton = document.getElementById("cancel-btn");

    // The product in the form as it was when the form was opened, or null
    // while adding one
    let editing = null;

    const formatPrice = (price) =>
        new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(price);

    function showMessage(text, type) {
        messageBox.textContent = text;
        messageBox.className = type === "success" ? "success-message" : "error-message";
        // On a phone the buttons are far below it
        messageBox.scrollIntoView({ block: "nearest" });
    }

    // Returns the answer's body, or throws an Error with a message to show
    async function send(method, url, body) {
        const response = await window.Session.fetch(url, {
            method,
            headers: body && { "Content-Type": "application/json" },
            body: body && JSON.stringify(body)
        });

        if (response.status === 401) {
            window.Session.handleUnauthorized();
        }

        const data = await response.json();

        if (!response.ok) {
            // Every bad field, when the server lists them
            throw new Error(data.errors?.map((e) => e.message).join(". ") || data.message);
        }

        return data;
    }

    // An empty number field is NaN, which JSON turns into null: refused by
    // the server. Number("") would be 0.
    function readForm() {
        return {
            name: form.elements.name.value.trim(),
            image: form.elements.image.value.trim(),
            price: form.elements.price.valueAsNumber,
            stock: form.elements.stock.valueAsNumber,
            description: form.elements.description.value.trim()
        };
    }

    // Without a product: an empty form to add one
    function openForm(product = null) {
        editing = product;
        form.reset();
        formTitle.textContent = product ? `Edit ${product.name}` : "Add a product";
        saveButton.textContent = product ? "Save changes" : "Add product";
        cancelButton.hidden = !product;

        if (product) {
            for (const field of ["name", "image", "price", "stock", "description"]) {
                form.elements[field].value = product[field] ?? "";
            }

            form.elements.name.focus();
        }
    }

    function createButton(text, label, onClick) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "secondary-btn";
        button.textContent = text;
        button.setAttribute("aria-label", label);
        button.addEventListener("click", () => onClick(button));
        return button;
    }

    function createRow(product) {
        const row = document.createElement("tr");
        row.dataset.productId = product._id;

        const image = document.createElement("img");
        image.src = product.image;
        image.alt = "";
        image.className = "cart-product-image";

        const name = document.createElement("span");
        name.textContent = product.name;

        const info = document.createElement("div");
        info.className = "cart-item-info";
        info.append(image, name);

        const actions = document.createElement("div");
        actions.className = "admin-actions";
        actions.append(
            createButton("Edit", `Edit ${product.name}`, () => openForm(product)),
            createButton("Delete", `Delete ${product.name}`, (button) =>
                deleteProduct(product, button)
            )
        );

        for (const cellContent of [info, formatPrice(product.price), product.stock, actions]) {
            const cell = document.createElement("td");
            // append adds text as text, never as HTML
            cell.append(cellContent);
            row.append(cell);
        }

        return row;
    }

    async function loadProducts() {
        const { data } = await send("GET", "/api/products");

        rows.replaceChildren(...data.map(createRow));
    }

    // Runs a change with its button disabled, says what happened, and shows
    // the list as it is now, also after an error: another admin may have
    // deleted the product.
    async function change(button, action) {
        button.disabled = true;

        try {
            const { message } = await action();
            showMessage(message, "success");
        } catch (error) {
            showMessage(error.message || "Something went wrong. Please try again.", "error");
        }

        try {
            await loadProducts();
        } catch {
            // The message above matters more than an old list
        }

        button.disabled = false;
    }

    function deleteProduct(product, button) {
        const question = `Delete ${product.name}? It also disappears from every cart.`;

        if (!window.confirm(question)) {
            return;
        }

        change(button, async () => {
            const result = await send("DELETE", `/api/products/${product._id}`);

            if (editing?._id === product._id) {
                openForm();
            }

            return result;
        });
    }

    form.addEventListener("submit", (event) => {
        event.preventDefault();

        change(saveButton, async () => {
            const product = editing;
            let result;

            if (product) {
                // Only what was changed here. The form may have been open for
                // a while, and must not undo what another admin saved since.
                const changes = Object.entries(readForm()).filter(
                    ([field, value]) => value !== (product[field] ?? "")
                );

                result = await send(
                    "PATCH",
                    `/api/products/${product._id}`,
                    Object.fromEntries(changes)
                );
            } else {
                result = await send("POST", "/api/products", readForm());
            }

            openForm();
            return result;
        });
    });

    cancelButton.addEventListener("click", () => openForm());

    async function start() {
        if (!window.Session.isLoggedIn()) {
            showMessage("Please login as an admin to manage products.", "error");
            return;
        }

        try {
            await send("GET", "/api/users/admin");
            await loadProducts();
            content.hidden = false;
        } catch (error) {
            showMessage(error.message || "Unable to load the products.", "error");
        }
    }

    start();
})();
