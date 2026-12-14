
const {
    getApprovedAliases,
    getProducts,
    getProductByModel
} = require("./catalogueService");

// Identify a product from a customer's message
const identifyProduct = async (message) => {
    try {
        // 1. Validate the customer message
        if (!message || typeof message !== "string") {
            return "unknown";
        }

        const text = message.toLowerCase().trim();

        // 2. Retrieve approved products from PostgreSQL
        const products = await getProducts();
        // Prefer longer model names so D10 Neo is matched before D10.
        products.sort((left, right) => (right.model_number || "").length - (left.model_number || "").length);

        // 3. Check for an approved product model number
        for (const product of products) {

            if (!product.model_number) {
                continue;
            }

            const modelNumber = product.model_number.toLowerCase();

            // Escape special characters in model numbers
            const escapedModel = modelNumber.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            // Match the complete model number
            const modelPattern = new RegExp(
                `(^|\\W)${escapedModel}(?=$|\\W)`,
                "i"
            );

            if (modelPattern.test(text)) {
                return await getProductByModel(
                    product.model_number
                );
            }
        }

        // 4. Retrieve approved product and category aliases
        const aliases = await getApprovedAliases();

        // 5. Search for an alias inside the customer message
        for (const alias of aliases) {

            const aliasName = alias.alias_name.toLowerCase();

            // Escape special characters in aliases
            const escapedAlias = aliasName.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            // Match complete words or phrases
            const aliasPattern = new RegExp(
                `(^|\\W)${escapedAlias}(?=$|\\W)`,
                "i"
            );

            if (aliasPattern.test(text)) {

                return {
                    type: alias.product_id ? "product" : "category",
                    productId: alias.product_id,
                    productName: alias.product_name,
                    modelNumber: alias.model_number,
                    categoryId: alias.category_id,
                    categoryName: alias.category_name,
                    matchedAlias: alias.alias_name
                };
            }
        }

        // 6. No approved product or alias was identified
        return "unknown";

    } catch (error) {
        console.error(
            "Product Identification Error:",
            error.message
        );

        throw error;
    }
};

// Export the identification function
module.exports = {
    identifyProduct
};
