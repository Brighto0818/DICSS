
const pool = require("../config/database");

// 1. Save a new message
const saveMessage = async (
    conversationId,
    senderType,
    messageText,
    detectedLanguage = null,
    detectedIntent = null,
    identifiedProduct = null
) => {
    try {
        if (!Number.isInteger(conversationId) || conversationId <= 0) {
            throw new Error("A valid conversation ID is required.");
        }

        if (!["customer", "bot", "agent"].includes(senderType)) {
            throw new Error("Invalid sender type.");
        }

        if (typeof messageText !== "string" || !messageText.trim()) {
            throw new Error("Message text cannot be empty.");
        }

        const result = await pool.query(
            `INSERT INTO messages (
                conversation_id,
                sender_type,
                message_text,
                detected_language,
                detected_intent,
                identified_product
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [
                conversationId,
                senderType,
                messageText.trim(),
                detectedLanguage,
                detectedIntent,
                identifiedProduct
            ]
        );

        return result.rows[0];

    } catch (error) {
        console.error("[DICSS] Message saving error:", error.message);
        throw error;
    }
};


// 2. Update a customer message after Gemini classification
const updateMessageClassification = async (
    messageId,
    detectedLanguage,
    detectedIntent,
    identifiedProduct
) => {
    if (!Number.isInteger(messageId) || messageId <= 0) {
        throw new Error("A valid message ID is required.");
    }

    const result = await pool.query(
        `UPDATE messages
         SET detected_language = $1,
             detected_intent = $2,
             identified_product = $3
         WHERE id = $4
           AND sender_type = 'customer'
         RETURNING *`,
        [
            detectedLanguage,
            detectedIntent,
            identifiedProduct,
            messageId
        ]
    );

    if (!result.rows.length) {
        throw new Error("Customer message classification update failed.");
    }

    return result.rows[0];
};


const updateMessageProduct = async (messageId, identifiedProduct) => {
    if (!Number.isInteger(messageId) || messageId <= 0) throw new Error("A valid message ID is required.");
    const result = await pool.query(`UPDATE messages SET identified_product = $1 WHERE id = $2 AND sender_type = 'customer' RETURNING *`, [identifiedProduct, messageId]);
    if (!result.rows.length) throw new Error("Customer product update failed.");
    return result.rows[0];
};

// 3. Retrieve all conversation messages
const getConversationMessages = async (conversationId) => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
        throw new Error("A valid conversation ID is required.");
    }

    const result = await pool.query(
        `SELECT *
         FROM messages
         WHERE conversation_id = $1
         ORDER BY sent_at ASC, id ASC`,
        [conversationId]
    );

    return result.rows;
};


// 4. Retrieve recent messages
const getRecentMessages = async (conversationId, limit = 10) => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
        throw new Error("A valid conversation ID is required.");
    }

    if (!Number.isInteger(limit) || limit <= 0) {
        throw new Error("A valid message limit is required.");
    }

    const result = await pool.query(
        `SELECT *
         FROM messages
         WHERE conversation_id = $1
         ORDER BY sent_at DESC, id DESC
         LIMIT $2`,
        [conversationId, limit]
    );

    return result.rows.reverse();
};


// 5. Retrieve troubleshooting history
const getTroubleshootingHistory = async (conversationId, limit = 20) => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
        throw new Error("A valid conversation ID is required.");
    }

    const result = await pool.query(
        `SELECT
            id,
            sender_type,
            message_text,
            detected_intent,
            identified_product,
            sent_at
         FROM messages
         WHERE conversation_id = $1
         ORDER BY sent_at DESC, id DESC
         LIMIT $2`,
        [conversationId, limit]
    );

    return result.rows.reverse();
};


module.exports = {
    saveMessage,
    updateMessageClassification,
    updateMessageProduct,
    getConversationMessages,
    getRecentMessages,
    getTroubleshootingHistory
};
