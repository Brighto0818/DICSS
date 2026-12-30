
const pool = require("../config/database");

// ==================================================
// 1. VALIDATE PRODUCT ID
// ==================================================

const validateProductId = (productId) => {
    if (
        !Number.isInteger(productId) ||
        productId <= 0
    ) {
        throw new Error("A valid product ID is required.");
    }
};

// ==================================================
// 2. RETRIEVE APPROVED PRODUCT SPECIFICATIONS
// ==================================================

const getProductSpecifications = async (productId) => {
    try {
        validateProductId(productId);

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
            "[KNOWLEDGE BASE] Product specification retrieval error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 3. RETRIEVE APPROVED TROUBLESHOOTING GUIDES
// ==================================================

const getTroubleshootingGuides = async (productId) => {
    try {
        validateProductId(productId);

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
            "[KNOWLEDGE BASE] Troubleshooting guide retrieval error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 4. SEARCH APPROVED FREQUENTLY ASKED QUESTIONS
// ==================================================

const searchFAQs = async (searchTerm) => {
    try {
        if (
            typeof searchTerm !== "string" ||
            !searchTerm.trim()
        ) {
            throw new Error(
                "A valid FAQ search term is required."
            );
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
            "[KNOWLEDGE BASE] FAQ search error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 5. RETRIEVE COMPLETE APPROVED PRODUCT KNOWLEDGE
// ==================================================

const getProductKnowledge = async (productId) => {
    let client;

    try {
        validateProductId(productId);

        // Use one database connection for consistent retrieval.
        client = await pool.connect();

        await client.query("BEGIN TRANSACTION READ ONLY");

        // ------------------------------------------
        // 5.1 Retrieve approved product
        // ------------------------------------------

        const productResult = await client.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
                products.image_url,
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
            await client.query("COMMIT");
            return null;
        }

        // ------------------------------------------
        // 5.2 Retrieve approved specifications
        // ------------------------------------------

        const specificationsResult = await client.query(
            `SELECT
                specification_name,
                specification_value
             FROM product_specifications
             WHERE product_id = $1::INTEGER
             AND approval_status = 'approved'
             ORDER BY specification_name ASC`,
            [productId]
        );

        // ------------------------------------------
        // 5.3 Retrieve approved troubleshooting guides
        // ------------------------------------------

        const troubleshootingResult = await client.query(
            `SELECT
                id,
                issue_title,
                issue_description,
                troubleshooting_steps
             FROM troubleshooting_guides
             WHERE product_id = $1::INTEGER
             AND approval_status = 'approved'
             ORDER BY issue_title ASC`,
            [productId]
        );

        await client.query("COMMIT");

        // ------------------------------------------
        // 5.4 Return complete knowledge
        // ------------------------------------------

        return {
            product: productResult.rows[0],
            specifications: specificationsResult.rows,
            troubleshootingGuides: troubleshootingResult.rows
        };

    } catch (error) {
        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "[KNOWLEDGE BASE] Rollback failed:",
                    rollbackError.message
                );
            }
        }

        console.error(
            "[KNOWLEDGE BASE] Product knowledge retrieval error:",
            error.message
        );

        throw error;

    } finally {
        if (client) {
            client.release();
        }
    }
};

// ==================================================
// 6. EXPORT KNOWLEDGE BASE FUNCTIONS
// ==================================================

module.exports = {
    getProductSpecifications,
    getTroubleshootingGuides,
    searchFAQs,
    getProductKnowledge
};
