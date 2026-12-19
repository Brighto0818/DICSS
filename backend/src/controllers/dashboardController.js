const pool = require("../config/database");
const { ensureReadTrackingTable } = require("../services/readTrackingService");

const optionalText = value => {
    if (value === undefined || value === null) return null;
    const text = String(value).trim();
    return text || null;
};

const getDashboardStats = async (req, res) => {
    try {
        const isAdmin = req.user?.role === "admin";
        const username = req.user?.username || "";
        const displayName = req.user?.display_name || username;
        const lastLoginAt = req.user?.last_login_at || new Date(0);
        const result = await pool.query(`
            SELECT
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM customers) ELSE 0 END AS total_customers,
                (SELECT COUNT(*) FROM conversations c WHERE $1::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3))) AS total_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'open' AND ($1::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3)))) AS open_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'escalated' AND ($1::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3)))) AS escalated_conversations,
                (SELECT COUNT(*) FROM conversations c WHERE LOWER(c.conversation_status) = 'closed' AND ($1::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3)))) AS closed_conversations,
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM escalation_cases) ELSE (SELECT COUNT(*) FROM escalation_cases e LEFT JOIN conversations ec ON ec.id=e.conversation_id WHERE (e.assigned_agent IS NULL AND ec.assigned_agent IS NULL) OR LOWER(COALESCE(e.assigned_agent,ec.assigned_agent,'')) IN (LOWER($2),LOWER($3))) END AS total_escalations,
                CASE WHEN $1::boolean THEN (SELECT COUNT(*) FROM escalation_cases WHERE LOWER(case_status) IN ('pending','assigned','in_progress')) ELSE (SELECT COUNT(*) FROM escalation_cases e LEFT JOIN conversations ec ON ec.id=e.conversation_id WHERE LOWER(e.case_status) IN ('pending','assigned','in_progress') AND ((e.assigned_agent IS NULL AND ec.assigned_agent IS NULL) OR LOWER(COALESCE(e.assigned_agent,ec.assigned_agent,'')) IN (LOWER($2),LOWER($3)))) END AS unresolved_escalations,
                (SELECT COUNT(*) FROM conversations c WHERE NOT $1::boolean AND $5::text = 'online' AND c.started_at > $4::timestamp AND (c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2),LOWER($3)))) AS new_conversations,
                (SELECT COUNT(*) FROM escalation_cases e LEFT JOIN conversations ec ON ec.id=e.conversation_id WHERE NOT $1::boolean AND $5::text = 'online' AND e.created_at > $4::timestamp AND ((e.assigned_agent IS NULL AND ec.assigned_agent IS NULL) OR LOWER(COALESCE(e.assigned_agent,ec.assigned_agent,'')) IN (LOWER($2),LOWER($3)))) AS new_escalations
        `, [isAdmin, username, displayName, lastLoginAt, req.user?.availability_status || "offline"]);

        return res.json({ success: true, stats: result.rows[0] });
    } catch (error) {
        console.error("Dashboard Stats Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve dashboard statistics." });
    }
};

const getConversations = async (req, res) => {
    try {
        const isAdmin = req.user?.role === "admin";
        await ensureReadTrackingTable();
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
                latest.sent_at AS latest_message_time,
                (read_state.conversation_id IS NOT NULL AND read_state.read_at >= COALESCE(latest_customer.sent_at, c.started_at)) AS is_read,
                (NOT $1::boolean AND $5::text = 'online' AND c.started_at > $4::timestamp AND (c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3)))) AS is_new
            FROM conversations c
            LEFT JOIN customers cu ON c.customer_id = cu.id
            LEFT JOIN LATERAL (
                SELECT message_text, sender_type, sent_at
                FROM messages
                WHERE conversation_id = c.id
                ORDER BY sent_at DESC, id DESC
                LIMIT 1
            ) latest ON TRUE
            LEFT JOIN LATERAL (
                SELECT sent_at FROM messages
                WHERE conversation_id = c.id AND sender_type IN ('customer', 'user')
                ORDER BY sent_at DESC, id DESC LIMIT 1
            ) latest_customer ON TRUE
            LEFT JOIN conversation_read_states read_state
                ON read_state.conversation_id = c.id
                AND read_state.user_role = $6
                AND read_state.user_id = $7
            WHERE $1::boolean
                OR c.assigned_agent IS NULL
                OR LOWER(c.assigned_agent) IN (LOWER($2), LOWER($3))
            ORDER BY c.started_at DESC
        `, [isAdmin, req.user?.username || "", req.user?.display_name || req.user?.username || "", req.user?.last_login_at || new Date(0), req.user?.availability_status || "offline", req.user?.role, req.user?.id]);

        return res.json({ success: true, count: result.rows.length, conversations: result.rows });
    } catch (error) {
        console.error("Get Conversations Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve conversations." });
    }
};

const markConversationAsRead = async (req, res) => {
    const conversationId = Number(req.params.id);
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
        return res.status(400).json({ success: false, message: "Invalid conversation ID." });
    }
    try {
        await ensureReadTrackingTable();
        const user = req.user;
        const result = await pool.query(`
            INSERT INTO conversation_read_states (user_role, user_id, conversation_id, read_at)
            SELECT $1, $2, c.id, CURRENT_TIMESTAMP
            FROM conversations c
            WHERE c.id = $3
              AND ($4::boolean OR c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($5), LOWER($6)))
            ON CONFLICT (user_role, user_id, conversation_id)
            DO UPDATE SET read_at = CURRENT_TIMESTAMP
            RETURNING conversation_id
        `, [user.role, user.id, conversationId, user.role === "admin", user.username || "", user.display_name || user.username || ""]);
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Conversation not found or not assigned to you." });
        return res.json({ success: true, conversationId, is_read: true });
    } catch (error) {
        console.error("Mark Conversation Read Error:", error);
        return res.status(500).json({ success: false, message: "Unable to mark the conversation as read." });
    }
};

const getConversationMessages = async (req, res) => {
    try {
        const conversationId = Number(req.params.id);
        if (!Number.isInteger(conversationId) || conversationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid conversation ID." });
        }

        const isAdmin = req.user?.role === "admin";
        const result = await pool.query(`
            SELECT id, conversation_id, sender_type, message_text, detected_language,
                   detected_intent, identified_product, sent_at
            FROM messages
            WHERE conversation_id = $1
              AND (
                $2::boolean OR EXISTS (
                    SELECT 1 FROM conversations c
                    WHERE c.id = messages.conversation_id
                      AND (c.assigned_agent IS NULL OR LOWER(c.assigned_agent) IN (LOWER($3), LOWER($4)))
                )
              )
            ORDER BY sent_at ASC, id ASC
        `, [conversationId, isAdmin, req.user?.username || "", req.user?.display_name || req.user?.username || ""]);

        return res.json({ success: true, conversationId, count: result.rows.length, messages: result.rows });
    } catch (error) {
        console.error("Conversation Messages Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve conversation messages." });
    }
};

const getEscalations = async (req, res) => {
    try {
        const isAdmin = req.user?.role === "admin";
        await ensureReadTrackingTable();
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
                e.resolved_at,
                (read_state.conversation_id IS NOT NULL AND read_state.read_at >= COALESCE(latest_customer.sent_at, c.started_at)) AS is_read,
                (NOT $1::boolean AND $5::text = 'online' AND e.created_at > $4::timestamp AND ((e.assigned_agent IS NULL AND c.assigned_agent IS NULL) OR LOWER(COALESCE(e.assigned_agent,c.assigned_agent,'')) IN (LOWER($2),LOWER($3)))) AS is_new
            FROM escalation_cases e
            LEFT JOIN conversations c ON e.conversation_id = c.id
            LEFT JOIN customers cu ON c.customer_id = cu.id
            LEFT JOIN LATERAL (
                SELECT sent_at FROM messages
                WHERE conversation_id = c.id AND sender_type IN ('customer', 'user')
                ORDER BY sent_at DESC, id DESC LIMIT 1
            ) latest_customer ON TRUE
            LEFT JOIN conversation_read_states read_state
                ON read_state.conversation_id = c.id
                AND read_state.user_role = $6
                AND read_state.user_id = $7
            WHERE $1::boolean
                OR (e.assigned_agent IS NULL AND c.assigned_agent IS NULL)
                OR LOWER(COALESCE(e.assigned_agent, c.assigned_agent, '')) IN (LOWER($2), LOWER($3))
            ORDER BY e.created_at DESC
        `, [isAdmin, req.user?.username || "", req.user?.display_name || req.user?.username || "", req.user?.last_login_at || new Date(0), req.user?.availability_status || "offline", req.user?.role, req.user?.id]);

        return res.json({ success: true, count: result.rows.length, escalations: result.rows });
    } catch (error) {
        console.error("Get Escalations Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve escalation cases." });
    }
};

const getAssignedTickets = async (req, res) => {
    try {
        if (!['admin', 'agent'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: "Administrator or agent access is required." });
        }
        const isAdmin = req.user.role === "admin";
        const result = await pool.query(`
            SELECT e.id AS escalation_id, e.conversation_id, c.customer_id,
                   cu.customer_name, cu.whatsapp_number, e.escalation_reason,
                   e.priority, e.case_status, e.created_at, e.resolved_at,
                   e.assigned_agent, c.conversation_status, c.channel, c.started_at
            FROM escalation_cases e
            JOIN conversations c ON c.id = e.conversation_id
            JOIN customers cu ON cu.id = c.customer_id
            WHERE $1::boolean OR LOWER(e.assigned_agent) = LOWER($2)
            ORDER BY e.created_at DESC, e.id DESC
        `, [isAdmin, req.user.username || ""]);
        return res.json({ success: true, count: result.rowCount, assignments: result.rows });
    } catch (error) {
        console.error("Get Assigned Tickets Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve assigned tickets." });
    }
};

const getAllAssignments = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT e.id AS escalation_id, e.conversation_id, c.customer_id,
                   cu.customer_name, cu.whatsapp_number, e.escalation_reason,
                   e.priority, e.case_status, e.created_at, e.resolved_at,
                   e.assigned_agent, c.conversation_status, c.channel, c.started_at
            FROM escalation_cases e
            JOIN conversations c ON c.id = e.conversation_id
            JOIN customers cu ON cu.id = c.customer_id
            WHERE e.assigned_agent IS NOT NULL
            ORDER BY e.created_at DESC, e.id DESC
        `);
        return res.json({ success: true, count: result.rowCount, assignments: result.rows });
    } catch (error) {
        console.error("Get All Assignments Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve assignments." });
    }
};

const assignEscalation = async (req, res) => {
    try {
        const escalationId = Number(req.params.id);
        const agentId = Number(req.body.agent_id);
        if (!Number.isInteger(escalationId) || escalationId < 1 || !Number.isInteger(agentId) || agentId < 1) {
            return res.status(400).json({ success: false, message: "Choose a valid escalation and agent." });
        }
        const agent = await pool.query(
            "SELECT id, username, first_name, last_name, is_active FROM agent_users WHERE id = $1",
            [agentId]
        );
        if (!agent.rowCount || !agent.rows[0].is_active) {
            return res.status(400).json({ success: false, message: "Selected agent does not exist or is disabled." });
        }
        const result = await pool.query(`
            UPDATE escalation_cases
            SET assigned_agent = $1, case_status = 'assigned'
            WHERE id = $2
            RETURNING id AS escalation_id, conversation_id, assigned_agent, case_status
        `, [agent.rows[0].username, escalationId]);
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Escalation ticket not found." });
        await pool.query(
            "UPDATE conversations SET assigned_agent = $1 WHERE id = $2",
            [agent.rows[0].username, result.rows[0].conversation_id]
        );
        await pool.query(
            `INSERT INTO admin_audit_logs (actor_username, action, details)
             VALUES ($1, 'escalation.assigned', $2::jsonb)`,
            [req.user.username, JSON.stringify({ escalation_id: escalationId, conversation_id: result.rows[0].conversation_id, agent_id: agentId, assigned_agent: agent.rows[0].username })]
        );
        return res.json({ success: true, message: "Escalation assigned.", assignment: result.rows[0], agent: agent.rows[0] });
    } catch (error) {
        console.error("Assign Escalation Error:", error);
        return res.status(500).json({ success: false, message: "Unable to assign escalation." });
    }
};

const getCustomers = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT cu.id, cu.whatsapp_number, cu.customer_name, cu.preferred_language,
                   cu.created_at, cu.updated_at, COUNT(DISTINCT c.id)::INTEGER AS total_conversations
            FROM customers cu
            LEFT JOIN conversations c ON cu.id = c.customer_id
            GROUP BY cu.id, cu.whatsapp_number, cu.customer_name, cu.preferred_language,
                     cu.created_at, cu.updated_at
            ORDER BY cu.created_at DESC
        `);
        return res.json({ success: true, count: result.rows.length, customers: result.rows });
    } catch (error) {
        console.error("Get Customers Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve customers." });
    }
};

const getProductCategories = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, category_name, description
            FROM product_categories
            ORDER BY category_name ASC
        `);
        return res.json({ success: true, count: result.rows.length, categories: result.rows });
    } catch (error) {
        console.error("Get Product Categories Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve product categories." });
    }
};

const getProducts = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT products.id, products.category_id, product_categories.category_name,
                   products.product_name, products.model_number, products.product_series,
                   products.description, products.approval_status, products.created_at
            FROM products
            LEFT JOIN product_categories ON products.category_id = product_categories.id
            WHERE LOWER(products.approval_status) = 'approved'
            ORDER BY products.product_name ASC
        `);
        return res.json({ success: true, count: result.rows.length, products: result.rows });
    } catch (error) {
        console.error("Get Products Error:", error);
        return res.status(500).json({ success: false, message: "Unable to retrieve products." });
    }
};

const addProduct = async (req, res) => {
    try {
        const { category_id, product_name, model_number, product_series, description } = req.body;
        if (category_id === undefined || category_id === null || String(category_id).trim() === "" || !product_name || !String(product_name).trim()) {
            return res.status(400).json({ success: false, message: "Category and product name are required." });
        }
        const categoryId = Number(category_id);
        if (!Number.isInteger(categoryId) || categoryId <= 0) {
            return res.status(400).json({ success: false, message: "Please select a valid product category." });
        }
        const category = await pool.query("SELECT id FROM product_categories WHERE id = $1", [categoryId]);
        if (!category.rowCount) return res.status(400).json({ success: false, message: "Selected product category does not exist." });

        const result = await pool.query(`
            INSERT INTO products (category_id, product_name, model_number, product_series, description, approval_status)
            VALUES ($1, $2, $3, $4, $5, 'approved')
            RETURNING *
        `, [categoryId, String(product_name).trim(), optionalText(model_number), optionalText(product_series), optionalText(description)]);
        return res.status(201).json({ success: true, message: "Product added and approved successfully.", product: result.rows[0] });
    } catch (error) {
        console.error("Add Product Error:", error);
        return res.status(500).json({ success: false, message: "Unable to add product." });
    }
};

const updateProduct = async (req, res) => {
    try {
        const productId = Number(req.params.id);
        if (!Number.isInteger(productId) || productId <= 0) return res.status(400).json({ success: false, message: "Invalid product ID." });
        const { category_id, product_name, model_number, product_series, description } = req.body;
        if (category_id === undefined || category_id === null || String(category_id).trim() === "" || !product_name || !String(product_name).trim()) {
            return res.status(400).json({ success: false, message: "Category and product name are required." });
        }
        const categoryId = Number(category_id);
        if (!Number.isInteger(categoryId) || categoryId <= 0) return res.status(400).json({ success: false, message: "Please select a valid product category." });
        const category = await pool.query("SELECT id FROM product_categories WHERE id = $1", [categoryId]);
        if (!category.rowCount) return res.status(400).json({ success: false, message: "Selected product category does not exist." });

        const result = await pool.query(`
            UPDATE products SET category_id=$1, product_name=$2, model_number=$3, product_series=$4, description=$5, approval_status='approved'
            WHERE id=$6 RETURNING *
        `, [categoryId, String(product_name).trim(), optionalText(model_number), optionalText(product_series), optionalText(description), productId]);
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Product not found." });
        return res.json({ success: true, message: "Product updated and approved for AI responses.", product: result.rows[0] });
    } catch (error) {
        console.error("Update Product Error:", error);
        return res.status(500).json({ success: false, message: "Unable to update product." });
    }
};

module.exports = {
    getDashboardStats,
    getConversations,
    getConversationMessages,
    markConversationAsRead,
    getEscalations,
    getAssignedTickets,
    getAllAssignments,
    assignEscalation,
    getCustomers,
    getProductCategories,
    getProducts,
    addProduct,
    updateProduct
};
