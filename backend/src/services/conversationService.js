
const pool = require("../config/database");

// 1. Create a new conversation for a customer
const createConversation = async (customerId, channel = "whatsapp") => {
    try {
        if (!Number.isInteger(customerId) || customerId <= 0) {
            throw new Error("A valid customer ID is required.");
        }

        const result = await pool.query(
            `INSERT INTO conversations
                (customer_id, channel, conversation_status)
             VALUES ($1::INTEGER, $2::VARCHAR, 'open')
             RETURNING *`,
            [customerId, channel]
        );

        return result.rows[0];

    } catch (error) {
        console.error("Conversation Creation Error:", error.message);
        throw error;
    }
};

// 2. Find the latest open conversation for a customer
const getOpenConversation = async (customerId, channel = "whatsapp") => {
    try {
        if (!Number.isInteger(customerId) || customerId <= 0) {
            throw new Error("A valid customer ID is required.");
        }

        const result = await pool.query(
            `SELECT *
             FROM conversations
             WHERE customer_id = $1::INTEGER
             AND channel = $2::VARCHAR
             AND conversation_status = 'open'
             ORDER BY started_at DESC
             LIMIT 1`,
            [customerId, channel]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error("Conversation Lookup Error:", error.message);
        throw error;
    }
};

// 3. Get an existing open conversation or create one
const getOrCreateConversation = async (customerId, channel = "whatsapp") => {
    try {
        const existingConversation = await getOpenConversation(
            customerId,
            channel
        );

        if (existingConversation) {
            return existingConversation;
        }

        return await createConversation(customerId, channel);

    } catch (error) {
        console.error("Conversation Service Error:", error.message);
        throw error;
    }
};

// 4. Update conversation status
const updateConversationStatus = async (conversationId, status) => {
    try {
        const allowedStatuses = [
            "open",
            "closed",
            "escalated"
        ];

        if (!Number.isInteger(conversationId) || conversationId <= 0) {
            throw new Error("A valid conversation ID is required.");
        }

        if (!allowedStatuses.includes(status)) {
            throw new Error("Invalid conversation status.");
        }

        // Determine the closing timestamp separately
        const closedAt = status === "closed" ? new Date() : null;

        const result = await pool.query(
            `UPDATE conversations
             SET conversation_status = $1::VARCHAR(30),
                 closed_at = $2::TIMESTAMP
             WHERE id = $3::INTEGER
             RETURNING *`,
            [status, closedAt, conversationId]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error("Conversation Update Error:", error.message);
        throw error;
    }
};

// Export conversation functions
module.exports = {
    createConversation,
    getOpenConversation,
    getOrCreateConversation,
    updateConversationStatus
};
