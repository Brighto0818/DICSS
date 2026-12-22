
const pool = require("../config/database");

const {
    sendEscalationNotification
} = require("./emailService");


// 1. Create an escalation case
const createEscalationCase = async (
    conversationId,
    escalationReason,
    priority = "normal",
    aiSummary = null
) => {
    const client = await pool.connect();

    let transactionStarted = false;
    let customerDetails = {};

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
        transactionStarted = true;

        // Retrieve conversation and associated customer
        const conversation = await client.query(
            `SELECT
                co.id AS conversation_id,
                cu.id AS customer_id,
                cu.customer_name,
                cu.whatsapp_number,
                cu.preferred_language
             FROM conversations co
             LEFT JOIN customers cu
                ON co.customer_id = cu.id
             WHERE co.id = $1::INTEGER
             FOR UPDATE OF co`,
            [conversationId]
        );

        if (conversation.rows.length === 0) {
            throw new Error("Conversation not found.");
        }

        customerDetails = conversation.rows[0];

        // Create escalation case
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

        // Check whether a new escalation was created
        const isNewEscalation = Boolean(escalationCase);

        // Retrieve existing escalation if one already exists
        if (!escalationCase) {
            const existingCase = await client.query(
                `SELECT *
                 FROM escalation_cases
                 WHERE conversation_id = $1::INTEGER
                 LIMIT 1`,
                [conversationId]
            );

            escalationCase = existingCase.rows[0];

            if (!escalationCase) {
                throw new Error(
                    "Escalation case could not be retrieved."
                );
            }
        }

        // Mark conversation as escalated
        await client.query(
            `UPDATE conversations
             SET conversation_status = 'escalated'
             WHERE id = $1::INTEGER`,
            [conversationId]
        );

        // Commit transaction
        await client.query("COMMIT");
        transactionStarted = false;

        console.log("[DICSS] Escalation case saved:", {
            escalationId: escalationCase.id,
            conversationId,
            isNewEscalation
        });

        // Send email only when a new case is created
        if (isNewEscalation) {
            try {
                const emailResult =
                    await sendEscalationNotification(
                        escalationCase,
                        customerDetails
                    );

                console.log(
                    "[DICSS EMAIL] Notification result:",
                    emailResult
                );

            } catch (emailError) {
                console.error(
                    "[DICSS EMAIL] Notification failed:",
                    emailError.message
                );
            }
        }

        return escalationCase;

    } catch (error) {
        if (transactionStarted) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "[DICSS] Rollback failed:",
                    rollbackError.message
                );
            }
        }

        console.error(
            "[DICSS] Escalation Creation Error:",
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
            "[DICSS] Escalation Lookup Error:",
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
            "[DICSS] Agent Assignment Error:",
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
            "[DICSS] Escalation Status Update Error:",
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
