
const {
    getApprovedAliases,
    getProducts,
    getProductByModel
} = require("./catalogueService");

// Words that should never independently trigger product identification.
const NON_PRODUCT_MESSAGES = new Set([
    "hello",
    "hi",
    "hey",
    "good morning",
    "good afternoon",
    "good evening",
    "how are you",
    "how are you doing",
    "thank you",
    "thanks",
    "thank you so much",
    "okay",
    "ok",
    "alright",
    "bye",
    "goodbye",
    "see you",
    "help",
    "help me",
    "yes",
    "no",
    "sure",
    "fine"
]);

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const matchesPhrase = (text, phrase) => {
    if (!phrase || typeof phrase !== "string") {
        return false;
    }

    const escaped = escapeRegex(phrase.trim());

    if (!escaped) {
        return false;
    }

    const pattern = new RegExp(
        `(^|\\W)${escaped}(?=$|\\W)`,
        "i"
    );

    return pattern.test(text);
};

// Identify a product only when explicitly mentioned.
const identifyProduct = async (message) => {
    try {
        if (!message || typeof message !== "string") {
            return "unknown";
        }

        const text = message
            .toLowerCase()
            .trim()
            .replace(/\s+/g, " ");

        if (!text || NON_PRODUCT_MESSAGES.has(text)) {
            return "unknown";
        }

        // Retrieve approved products.
        const products = await getProducts();

        if (!Array.isArray(products)) {
            throw new Error("Unable to retrieve approved products.");
        }

        // Prefer longer model numbers (e.g. D10 NEO before D10).
        const sortedProducts = [...products].sort(
            (a, b) =>
                (b.model_number || "").length -
                (a.model_number || "").length
        );

        // 1. Match complete approved model numbers.
        for (const product of sortedProducts) {
            if (!product.model_number) {
                continue;
            }

            if (matchesPhrase(text, product.model_number)) {
                const identifiedProduct = await getProductByModel(
                    product.model_number
                );

                return identifiedProduct || "unknown";
            }
        }

        // 2. Match approved aliases.
        const aliases = await getApprovedAliases();

        if (!Array.isArray(aliases)) {
            throw new Error("Unable to retrieve approved product aliases.");
        }

        // Prefer longer aliases to avoid partial matches.
        const sortedAliases = [...aliases].sort(
            (a, b) =>
                (b.alias_name || "").length -
                (a.alias_name || "").length
        );

        for (const alias of sortedAliases) {
            if (!alias.alias_name) {
                continue;
            }

            if (matchesPhrase(text, alias.alias_name)) {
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

        return "unknown";

    } catch (error) {
        console.error(
            "[DICSS Product Service] Identification error:",
            error.message
        );

        throw error;
    }
};

module.exports = {
    identifyProduct
};
