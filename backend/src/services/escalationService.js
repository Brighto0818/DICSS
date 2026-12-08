
const pool = require("../config/database");

// 1. Create an escalation case
const createEscalationCase = async (
    conversationId,
    escalationReason,
    priority = "normal",
    aiSummary = null
) => {
    const client = await pool.connect();

    try {
        // Validate conversation ID
        if (
            !Number.isInteger(conversationId) ||
            conversationId <= 0
        ) {
            throw new Error("A valid conversation ID is required.");
        }

        // Validate escalation reason
        if (
            typeof escalationReason !== "string" ||
            escalationReason.trim() === ""
        ) {
            throw new Error("An escalation reason is required.");
        }

        // Validate priority
        const allowedPriorities = [
            "low",
            "normal",
            "high",
            "urgent"
        ];

        if (!allowedPriorities.includes(priority)) {
            throw new Error("Invalid escalation priority.");
        }

        // Validate AI summary
        if (
            aiSummary !== null &&
            typeof aiSummary !== "string"
        ) {
            throw new Error("AI summary must be text or null.");
        }

        // Start database transaction
        await client.query("BEGIN");

        // Confirm that the conversation exists
        const conversation = await client.query(
            `SELECT id
             FROM conversations
             WHERE id = $1::INTEGER
             FOR UPDATE`,
            [conversationId]
        );

        if (conversation.rows.length === 0) {
            throw new Error("Conversation not found.");
        }

        // Create the escalation case
        const result = await client.query(
            `INSERT INTO escalation_cases (
                conversation_id,
                escalation_reason,
                priority,
                ai_summary
            )
            VALUES ($1::INTEGER, $2::TEXT, $3::VARCHAR(20), $4::TEXT)
            ON CONFLICT (conversation_id) DO NOTHING
            RETURNING *`,
            [
                conversationId,
                escalationReason.trim(),
                priority,
                aiSummary
            ]
        );

        let escalationCase = result.rows[0];

        // If a case already exists, retrieve it
        if (!escalationCase) {
            const existingCase = await client.query(
                `SELECT *
                 FROM escalation_cases
                 WHERE conversation_id = $1::INTEGER`,
                [conversationId]
            );

            escalationCase = existingCase.rows[0];
        }

        // Mark the conversation as escalated
        await client.query(
            `UPDATE conversations
             SET conversation_status = 'escalated'
             WHERE id = $1::INTEGER`,
            [conversationId]
        );

        // Complete the transaction
        await client.query("COMMIT");

        return escalationCase;

    } catch (error) {
        await client.query("ROLLBACK");

        console.error(
            "Escalation Creation Error:",
            error.message
        );

        throw error;

    } finally {
        client.release();
    }
};

// 2. Retrieve an escalation case using conversation ID
const getEscalationByConversation = async (conversationId) => {
    try {
        if (
            !Number.isInteger(conversationId) ||
            conversationId <= 0
        ) {
            throw new Error("A valid conversation ID is required.");
        }

        const result = await pool.query(
            `SELECT *
             FROM escalation_cases
             WHERE conversation_id = $1::INTEGER
             LIMIT 1`,
            [conversationId]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error(
            "Escalation Lookup Error:",
            error.message
        );

        throw error;
    }
};

// 3. Assign an escalation case to an agent
const assignEscalationCase = async (
    escalationId,
    agentName
) => {
    try {
        if (
            !Number.isInteger(escalationId) ||
            escalationId <= 0
        ) {
            throw new Error("A valid escalation ID is required.");
        }

        if (
            typeof agentName !== "string" ||
            agentName.trim() === ""
        ) {
            throw new Error("A valid agent name is required.");
        }

        const result = await pool.query(
            `UPDATE escalation_cases
             SET assigned_agent = $1::VARCHAR(150),
                 case_status = 'assigned'
             WHERE id = $2::INTEGER
             RETURNING *`,
            [agentName.trim(), escalationId]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error(
            "Agent Assignment Error:",
            error.message
        );

        throw error;
    }
};

// 4. Update an escalation case status
const updateEscalationStatus = async (
    escalationId,
    status
) => {
    try {
        const allowedStatuses = [
            "pending",
            "assigned",
            "in_progress",
            "resolved",
            "closed"
        ];

        if (
            !Number.isInteger(escalationId) ||
            escalationId <= 0
        ) {
            throw new Error("A valid escalation ID is required.");
        }

        if (!allowedStatuses.includes(status)) {
            throw new Error("Invalid escalation status.");
        }

        // Determine resolution timestamp separately
        const resolvedAt =
            ["resolved", "closed"].includes(status)
                ? new Date()
                : null;

        const result = await pool.query(
            `UPDATE escalation_cases
             SET case_status = $1::VARCHAR(30),
                 resolved_at = $2::TIMESTAMP
             WHERE id = $3::INTEGER
             RETURNING *`,
            [status, resolvedAt, escalationId]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error(
            "Escalation Status Update Error:",
            error.message
        );

        throw error;
    }
};

// Export escalation functions
module.exports = {
    createEscalationCase,
    getEscalationByConversation,
    assignEscalationCase,
    updateEscalationStatus
};
