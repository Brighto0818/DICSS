
const pool = require("../config/database");

// ==================================================
// 1. RETRIEVE PRODUCT CATEGORIES
// ==================================================

const getProductCategories = async () => {
    try {
        const result = await pool.query(
            `SELECT
                id,
                category_name,
                description,
                approval_status
             FROM product_categories
             ORDER BY category_name ASC`
        );

        return result.rows;

    } catch (error) {
        console.error(
            "[CATALOGUE] Category retrieval error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 2. RETRIEVE APPROVED PRODUCTS
// ==================================================

const getProducts = async () => {
    try {
        const result = await pool.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
                products.image_url,
                products.approval_status,
                product_categories.category_name
             FROM products
             LEFT JOIN product_categories
                ON products.category_id = product_categories.id
             WHERE products.approval_status = 'approved'
             ORDER BY products.product_name ASC`
        );

        return result.rows;

    } catch (error) {
        console.error(
            "[CATALOGUE] Product retrieval error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 3. FIND APPROVED PRODUCT BY MODEL NUMBER
// ==================================================

const getProductByModel = async (modelNumber) => {
    try {
        if (
            typeof modelNumber !== "string" ||
            !modelNumber.trim()
        ) {
            return null;
        }

        const result = await pool.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
                products.image_url,
                products.approval_status,
                product_categories.category_name
             FROM products
             LEFT JOIN product_categories
                ON products.category_id = product_categories.id
             WHERE LOWER(TRIM(products.model_number)) = LOWER(TRIM($1))
             AND products.approval_status = 'approved'
             LIMIT 1`,
            [modelNumber.trim()]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error(
            "[CATALOGUE] Product model lookup error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 4. FIND APPROVED PRODUCT OR CATEGORY BY ALIAS
// ==================================================

const getProductByAlias = async (aliasName) => {
    try {
        if (
            typeof aliasName !== "string" ||
            !aliasName.trim()
        ) {
            return null;
        }

        const result = await pool.query(
            `SELECT
                product_aliases.id AS alias_id,
                product_aliases.alias_name,

                products.id AS product_id,
                products.product_name,
                products.model_number,
                products.description,
                products.image_url,

                product_categories.id AS category_id,
                product_categories.category_name

             FROM product_aliases

             LEFT JOIN products
                ON product_aliases.product_id = products.id

             LEFT JOIN product_categories
                ON product_categories.id = COALESCE(
                    product_aliases.category_id,
                    products.category_id
                )

             WHERE LOWER(TRIM(product_aliases.alias_name)) =
                   LOWER(TRIM($1))

             AND (
                product_aliases.product_id IS NULL
                OR products.approval_status = 'approved'
             )

             LIMIT 1`,
            [aliasName.trim()]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error(
            "[CATALOGUE] Product alias lookup error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 5. RETRIEVE APPROVED PRODUCT AND CATEGORY ALIASES
// ==================================================

const getApprovedAliases = async () => {
    try {
        const result = await pool.query(
            `SELECT
                product_aliases.id AS alias_id,
                product_aliases.alias_name,

                products.id AS product_id,
                products.product_name,
                products.model_number,
                products.description,
                products.image_url,

                product_categories.id AS category_id,
                product_categories.category_name

             FROM product_aliases

             LEFT JOIN products
                ON product_aliases.product_id = products.id

             LEFT JOIN product_categories
                ON product_categories.id = COALESCE(
                    product_aliases.category_id,
                    products.category_id
                )

             WHERE (
                product_aliases.product_id IS NULL
                OR products.approval_status = 'approved'
             )

             ORDER BY LENGTH(product_aliases.alias_name) DESC`
        );

        return result.rows;

    } catch (error) {
        console.error(
            "[CATALOGUE] Approved alias retrieval error:",
            error.message
        );

        throw error;
    }
};

// ==================================================
// 6. EXPORT CATALOGUE FUNCTIONS
// ==================================================

module.exports = {
    getProductCategories,
    getProducts,
    getProductByModel,
    getProductByAlias,
    getApprovedAliases
};
