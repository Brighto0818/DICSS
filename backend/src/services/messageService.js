
const pool = require("../config/database");

// 1. Save a new message to a conversation
const saveMessage = async (
    conversationId,
    senderType,
    messageText,
    detectedLanguage = null,
    detectedIntent = null,
    identifiedProduct = null
) => {
    try {
        // Validate required information
        if (
            !Number.isInteger(conversationId) ||
            conversationId <= 0
        ) {
            throw new Error("A valid conversation ID is required.");
        }

        const allowedSenders = [
            "customer",
            "bot",
            "agent"
        ];

        if (!allowedSenders.includes(senderType)) {
            throw new Error("Invalid sender type.");
        }

        if (
            typeof messageText !== "string" ||
            messageText.trim() === ""
        ) {
            throw new Error("Message text cannot be empty.");
        }

        // Insert the message into PostgreSQL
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
        console.error("Message Saving Error:", error.message);
        throw error;
    }
};

// 2. Retrieve all messages in a conversation
const getConversationMessages = async (conversationId) => {
    try {
        if (
            !Number.isInteger(conversationId) ||
            conversationId <= 0
        ) {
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

    } catch (error) {
        console.error("Message Retrieval Error:", error.message);
        throw error;
    }
};

// 3. Retrieve the most recent messages in a conversation
const getRecentMessages = async (
    conversationId,
    limit = 10
) => {
    try {
        if (
            !Number.isInteger(conversationId) ||
            conversationId <= 0
        ) {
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

        // Return messages in chronological order
        return result.rows.reverse();

    } catch (error) {
        console.error("Recent Message Retrieval Error:", error.message);
        throw error;
    }
};

const getTroubleshootingHistory = async (conversationId, limit = 20) => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
        throw new Error("A valid conversation ID is required.");
    }
    const result = await pool.query(
        `SELECT sender_type, message_text, detected_intent, identified_product, sent_at
         FROM messages
         WHERE conversation_id = $1
         ORDER BY sent_at DESC, id DESC
         LIMIT $2`,
        [conversationId, limit]
    );
    return result.rows.reverse();
};
// Export message management functions
module.exports = {
    saveMessage,
    getConversationMessages,
    getRecentMessages,
    getTroubleshootingHistory
};
