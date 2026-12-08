
const pool = require("../config/database");

// 1. Retrieve all product categories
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
        console.error("Catalogue Service Error:", error.message);
        throw error;
    }
};

// 2. Retrieve only approved products
// Product approval is checked independently of category approval.
const getProducts = async () => {
    try {
        const result = await pool.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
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
        console.error("Product Retrieval Error:", error.message);
        throw error;
    }
};

// 3. Find an approved product using its model number
const getProductByModel = async (modelNumber) => {
    try {
        if (
            typeof modelNumber !== "string" ||
            modelNumber.trim() === ""
        ) {
            return null;
        }

        const result = await pool.query(
            `SELECT
                products.id,
                products.product_name,
                products.model_number,
                products.description,
                products.approval_status,
                product_categories.category_name
             FROM products
             LEFT JOIN product_categories
                ON products.category_id = product_categories.id
             WHERE LOWER(products.model_number) = LOWER($1)
             AND products.approval_status = 'approved'
             LIMIT 1`,
            [modelNumber.trim()]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error("Product Lookup Error:", error.message);
        throw error;
    }
};

// 4. Find an approved product or category using an alias
const getProductByAlias = async (aliasName) => {
    try {
        if (
            typeof aliasName !== "string" ||
            aliasName.trim() === ""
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
                product_categories.id AS category_id,
                product_categories.category_name
             FROM product_aliases
             LEFT JOIN products
                ON product_aliases.product_id = products.id
             INNER JOIN product_categories
                ON product_categories.id = COALESCE(
                    product_aliases.category_id,
                    products.category_id
                )
             WHERE LOWER(product_aliases.alias_name) = LOWER($1)
             AND (
                product_aliases.product_id IS NULL
                OR products.approval_status = 'approved'
             )
             LIMIT 1`,
            [aliasName.trim()]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error("Product Alias Lookup Error:", error.message);
        throw error;
    }
};

// 5. Retrieve approved product and category aliases
const getApprovedAliases = async () => {
    try {
        const result = await pool.query(
            `SELECT
                product_aliases.alias_name,
                products.id AS product_id,
                products.product_name,
                products.model_number,
                product_categories.id AS category_id,
                product_categories.category_name
             FROM product_aliases
             LEFT JOIN products
                ON product_aliases.product_id = products.id
             INNER JOIN product_categories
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
        console.error("Approved Alias Retrieval Error:", error.message);
        throw error;
    }
};

// Export all catalogue functions
module.exports = {
    getProductCategories,
    getProducts,
    getProductByModel,
    getProductByAlias,
    getApprovedAliases
};
