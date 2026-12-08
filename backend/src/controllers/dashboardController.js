
const pool = require("../config/database");

// Helper: safely convert optional values to trimmed strings
const optionalText = (value) => {
    if (value === undefined || value === null) {
        return null;
    }

    const text = String(value).trim();
    return text || null;
};


// ======================================
// 1. DASHBOARD STATISTICS
// ======================================

const getDashboardStats = async (req, res) => {
    try {
        const admin = req.user?.role === "admin";
        const username = req.user?.username || "";
        const displayName = req.user?.display_name || username;
        const result = await pool.query(`
            SELECT
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM customers) ELSE 0 END AS total_customers,
                (SELECT COUNT(*) FROM conversations c WHERE $1::boolean OR LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($2), LOWER($3))) AS total_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'open' AND ($1::boolean OR LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($2), LOWER($3)))) AS open_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'escalated' AND ($1::boolean OR LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($2), LOWER($3)))) AS escalated_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'closed' AND ($1::boolean OR LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($2), LOWER($3)))) AS closed_conversations,
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM escalation_cases) ELSE 0 END AS total_escalations,
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM escalation_cases WHERE LOWER(case_status) IN ('pending', 'assigned', 'in_progress')) ELSE 0 END AS unresolved_escalations
        `, [admin, username, displayName]);

        res.json({
            success: true,
            stats: result.rows[0]
        });

    } catch (error) {
        console.error("Dashboard Stats Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve dashboard statistics."
        });
    }
};


// ======================================
// 2. GET ALL CONVERSATIONS
// ======================================

const getConversations = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                c.id AS conversation_id,
                c.customer_id,
                cu.customer_name,
                cu.whatsapp_number,
                cu.preferred_language,
                c.conversation_status,
                c.assigned_agent,
                c.channel,
                c.started_at,
                c.closed_at,
                latest.message_text AS latest_message,
                latest.sender_type AS latest_sender,
                latest.sent_at AS latest_message_time
            FROM conversations c

            LEFT JOIN customers cu
                ON c.customer_id = cu.id

            LEFT JOIN LATERAL (
                SELECT
                    message_text,
                    sender_type,
                    sent_at
                FROM messages
                WHERE conversation_id = c.id
                ORDER BY sent_at DESC, id DESC
                LIMIT 1
            ) latest ON TRUE

            WHERE $1::boolean OR LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($2), LOWER($3))
            ORDER BY c.started_at DESC
        `, [req.user?.role === "admin", req.user?.username || "", req.user?.display_name || req.user?.username || ""]);

        res.json({
            success: true,
            count: result.rows.length,
            conversations: result.rows
        });

    } catch (error) {
        console.error("Get Conversations Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve conversations."
        });
    }
};


// ======================================
// 3. GET MESSAGES FOR ONE CONVERSATION
// ======================================

const getConversationMessages = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);

        if (!Number.isInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid conversation ID."
            });
        }

        const result = await pool.query(`
            SELECT
                id,
                conversation_id,
                sender_type,
                message_text,
                detected_language,
                detected_intent,
                identified_product,
                sent_at
            FROM messages
            WHERE conversation_id = $1
              AND ($2::boolean OR EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND LOWER(COALESCE(c.assigned_agent, '')) IN (LOWER($3), LOWER($4))))
            ORDER BY sent_at ASC, id ASC
        `, [conversationId, req.user?.role === "admin", req.user?.username || "", req.user?.display_name || req.user?.username || ""]);

        res.json({
            success: true,
            conversationId,
            count: result.rows.length,
            messages: result.rows
        });

    } catch (error) {
        console.error("Conversation Messages Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve conversation messages."
        });
    }
};


// ======================================
// 4. GET ESCALATION CASES
// ======================================

const getEscalations = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                e.id AS escalation_id,
                e.conversation_id,
                c.customer_id,
                cu.customer_name,
                cu.whatsapp_number,
                e.escalation_reason,
                e.priority,
                e.case_status,
                e.ai_summary,
                e.assigned_agent,
                e.created_at,
                e.resolved_at
            FROM escalation_cases e

            LEFT JOIN conversations c
                ON e.conversation_id = c.id

            LEFT JOIN customers cu
                ON c.customer_id = cu.id

            WHERE $1::boolean OR LOWER(COALESCE(e.assigned_agent, c.assigned_agent, '')) IN (LOWER($2), LOWER($3))
            ORDER BY e.created_at DESC
        `, [req.user?.role === "admin", req.user?.username || "", req.user?.display_name || req.user?.username || ""]);

        res.json({
            success: true,
            count: result.rows.length,
            escalations: result.rows
        });

    } catch (error) {
        console.error("Get Escalations Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve escalation cases."
        });
    }
};


// ======================================
// 5. GET CUSTOMERS
// ======================================

const getCustomers = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                cu.id,
                cu.whatsapp_number,
                cu.customer_name,
                cu.preferred_language,
                cu.created_at,
                cu.updated_at,
                COUNT(DISTINCT c.id)::INTEGER AS total_conversations
            FROM customers cu

            LEFT JOIN conversations c
                ON cu.id = c.customer_id

            GROUP BY
                cu.id,
                cu.whatsapp_number,
                cu.customer_name,
                cu.preferred_language,
                cu.created_at,
                cu.updated_at

            ORDER BY cu.created_at DESC
        `);

        res.json({
            success: true,
            count: result.rows.length,
            customers: result.rows
        });

    } catch (error) {
        console.error("Get Customers Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve customers."
        });
    }
};


// ======================================
// PRODUCT CATEGORIES
// ======================================

const getProductCategories = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, category_name, description
            FROM product_categories
            ORDER BY category_name ASC
        `);

        return res.json({
            success: true,
            count: result.rows.length,
            categories: result.rows
        });
    } catch (error) {
        console.error("Get Product Categories Error:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to retrieve product categories."
        });
    }
};


const getProducts = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                products.id,
                products.category_id,
                product_categories.category_name,
                products.product_name,
                products.model_number,
                products.product_series,
                products.description,
                products.approval_status,
                products.created_at
            FROM products
            LEFT JOIN product_categories
                ON products.category_id = product_categories.id
            WHERE LOWER(products.approval_status) = 'approved'
            ORDER BY products.product_name ASC
        `);

        res.json({
            success: true,
            count: result.rows.length,
            products: result.rows
        });

    } catch (error) {
        console.error("Get Products Error:", error);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve products."
        });
    }
};


// ======================================
// 7. ADD NEW PRODUCT
// ======================================

const addProduct = async (req, res) => {
    try {
        const {
            category_id,
            product_name,
            model_number,
            product_series,
            description
        } = req.body;

        // Validate required fields
        if (
            category_id === undefined ||
            category_id === null ||
            String(category_id).trim() === "" ||
            !product_name ||
            !String(product_name).trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Category and product name are required."
            });
        }

        const categoryId = Number(category_id);

        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Please select a valid product category."
            });
        }

        // Confirm that the category exists
        const category = await pool.query(
            `SELECT id FROM product_categories WHERE id = $1`,
            [categoryId]
        );

        if (category.rows.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Selected product category does not exist."
            });
        }

        // Insert product and approve it immediately
        const result = await pool.query(`
            INSERT INTO products (
                category_id,
                product_name,
                model_number,
                product_series,
                description,
                approval_status
            )
            VALUES ($1, $2, $3, $4, $5, 'approved')
            RETURNING *
        `, [
            categoryId,
            String(product_name).trim(),
            optionalText(model_number),
            optionalText(product_series),
            optionalText(description)
        ]);

        return res.status(201).json({
            success: true,
            message: "Product added and approved successfully.",
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Add Product Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to add product."
        });
    }
};


// ======================================
// 8. UPDATE EXISTING PRODUCT
// ======================================

const updateProduct = async (req, res) => {
    try {
        const productId = Number(req.params.id);

        if (!Number.isInteger(productId) || productId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID."
            });
        }

        const {
            category_id,
            product_name,
            model_number,
            product_series,
            description
        } = req.body;

        // Validate required fields
        if (
            category_id === undefined ||
            category_id === null ||
            String(category_id).trim() === "" ||
            !product_name ||
            !String(product_name).trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Category and product name are required."
            });
        }

        const categoryId = Number(category_id);

        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Please select a valid product category."
            });
        }

        // Confirm that the category exists
        const category = await pool.query(
            `SELECT id FROM product_categories WHERE id = $1`,
            [categoryId]
        );

        if (category.rows.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Selected product category does not exist."
            });
        }

        // Update product details without changing approval status
        // or touching its existing product specifications.
        const result = await pool.query(`
            UPDATE products
            SET
                category_id = $1,
                product_name = $2,
                model_number = $3,
                product_series = $4,
                description = $5
            WHERE id = $6
            RETURNING *
        `, [
            categoryId,
            String(product_name).trim(),
            optionalText(model_number),
            optionalText(product_series),
            optionalText(description),
            productId
        ]);

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Product not found."
            });
        }

        return res.json({
            success: true,
            message: "Product updated successfully.",
            product: result.rows[0]
        });

    } catch (error) {
        console.error("Update Product Error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to update product."
        });
    }
};


// ======================================
// EXPORT CONTROLLERS
// ======================================

module.exports = {
    getDashboardStats,
    getConversations,
    getConversationMessages,
    getEscalations,
    getCustomers,
    getProductCategories,
    getProducts,
    addProduct,
    updateProduct
};
