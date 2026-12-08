
const {
    createEscalationCase,
    getEscalationByConversation,
    assignEscalationCase,
    updateEscalationStatus
} = require("./services/escalationService");

const {
    getOrCreateCustomer
} = require("./services/customerService");

const {
    getOrCreateConversation
} = require("./services/conversationService");

const pool = require("./config/database");

const testEscalationService = async () => {
    try {
        // 1. Get or register a customer
        const customer = await getOrCreateCustomer(
            "254700123456"
        );

        console.log("\n1. CUSTOMER:");
        console.table([customer]);

        // 2. Get or create an open conversation
        const conversation = await getOrCreateConversation(
            customer.id
        );

        console.log("\n2. CONVERSATION:");
        console.table([conversation]);

        // 3. Create an escalation case
        const escalation = await createEscalationCase(
            conversation.id,
            "Customer's solar home system is not charging after initial troubleshooting.",
            "high",
            "Customer reported a charging problem. The issue requires assistance from a human support agent."
        );

        console.log("\n3. ESCALATION CASE CREATED:");
        console.table([escalation]);

        // 4. Retrieve the escalation case
        const retrievedCase = await getEscalationByConversation(
            conversation.id
        );

        console.log("\n4. ESCALATION CASE LOOKUP:");
        console.table([retrievedCase]);

        // 5. Assign the case to an agent
        const assignedCase = await assignEscalationCase(
            escalation.id,
            "Test Support Agent"
        );

        console.log("\n5. AGENT ASSIGNMENT:");
        console.table([assignedCase]);

        // 6. Update the case status
        const updatedCase = await updateEscalationStatus(
            escalation.id,
            "in_progress"
        );

        console.log("\n6. ESCALATION STATUS UPDATE:");
        console.table([updatedCase]);

        // 7. Verify the conversation was escalated
        const conversationCheck = await pool.query(
            `SELECT id, conversation_status
             FROM conversations
             WHERE id = $1`,
            [conversation.id]
        );

        console.log("\n7. CONVERSATION ESCALATION CHECK:");
        console.table(conversationCheck.rows);

        console.log(
            "\nSUCCESS: Escalation management tests completed."
        );

    } catch (error) {
        console.error(
            "Escalation Service Test Failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testEscalationService();
