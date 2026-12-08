
const pool = require("../config/database");

// 1. Retrieve approved product specifications
const getProductSpecifications = async (productId) => {
    try {
        if (!Number.isInteger(productId) || productId <= 0) {
            throw new Error("A valid product ID is required.");
        }

        const result = await pool.query(
            `SELECT
                specification_name,
                specification_value
             FROM product_specifications
             INNER JOIN products
                ON product_specifications.product_id = products.id
             WHERE product_specifications.product_id = $1::INTEGER
             AND product_specifications.approval_status = 'approved'
             AND products.approval_status = 'approved'
             ORDER BY specification_name ASC`,
            [productId]
        );

        return result.rows;

    } catch (error) {
        console.error(
            "Product Specification Retrieval Error:",
            error.message
        );

        throw error;
    }
};


// 2. Retrieve approved troubleshooting guides
const getTroubleshootingGuides = async (productId) => {
    try {
        if (!Number.isInteger(productId) || productId <= 0) {
            throw new Error("A valid product ID is required.");
        }

        const result = await pool.query(
            `SELECT
                troubleshooting_guides.id,
                troubleshooting_guides.issue_title,
                troubleshooting_guides.issue_description,
                troubleshooting_guides.troubleshooting_steps,
                products.product_name,
                products.model_number
             FROM troubleshooting_guides
             INNER JOIN products
                ON troubleshooting_guides.product_id = products.id
             WHERE troubleshooting_guides.product_id = $1::INTEGER
             AND troubleshooting_guides.approval_status = 'approved'
             AND products.approval_status = 'approved'
             ORDER BY troubleshooting_guides.issue_title ASC`,
            [productId]
        );

        return result.rows;

    } catch (error) {
        console.error(
            "Troubleshooting Guide Retrieval Error:",
            error.message
        );

        throw error;
    }
};


// 3. Search approved frequently asked questions
const searchFAQs = async (searchTerm) => {
    try {
        if (
            typeof searchTerm !== "string" ||
            searchTerm.trim() === ""
        ) {
            throw new Error("A valid FAQ search term is required.");
        }

        const searchPattern = `%${searchTerm.trim()}%`;

        const result = await pool.query(
            `SELECT
                product_faqs.id,
                product_faqs.question,
                product_faqs.answer,
                products.product_name,
                products.model_number,
                product_categories.category_name
             FROM product_faqs
             LEFT JOIN products
                ON product_faqs.product_id = products.id
             LEFT JOIN product_categories
                ON product_categories.id = COALESCE(
                    product_faqs.category_id,
                    products.category_id
                )
             WHERE product_faqs.approval_status = 'approved'
             AND (
                product_faqs.product_id IS NULL
                OR products.approval_status = 'approved'
             )
             AND (
                product_faqs.question ILIKE $1::TEXT
                OR product_faqs.answer ILIKE $1::TEXT
             )
             ORDER BY product_faqs.id DESC`,
            [searchPattern]
        );

        return result.rows;

    } catch (error) {
        console.error(
            "FAQ Search Error:",
            error.message
        );

        throw error;
    }
};


// 4. Retrieve all approved knowledge for a product
const getProductKnowledge = async (productId) => {
    try {
        if (!Number.isInteger(productId) || productId <= 0) {
            throw new Error("A valid product ID is required.");
        }

        // Confirm that the product itself is approved
        const productResult = await pool.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
                product_categories.category_name
             FROM products
             LEFT JOIN product_categories
                ON products.category_id = product_categories.id
             WHERE products.id = $1::INTEGER
             AND products.approval_status = 'approved'
             LIMIT 1`,
            [productId]
        );

        if (productResult.rows.length === 0) {
            return null;
        }

        // Retrieve approved specifications
        const specifications = await getProductSpecifications(
            productId
        );

        // Retrieve approved troubleshooting guides
        const troubleshootingGuides =
            await getTroubleshootingGuides(productId);

        return {
            product: productResult.rows[0],
            specifications,
            troubleshootingGuides
        };

    } catch (error) {
        console.error(
            "Product Knowledge Retrieval Error:",
            error.message
        );

        throw error;
    }
};


// Export knowledge base functions
module.exports = {
    getProductSpecifications,
    getTroubleshootingGuides,
    searchFAQs,
    getProductKnowledge
};
