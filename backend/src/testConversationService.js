
const {
    getOrCreateConversation,
    getOpenConversation,
    updateConversationStatus
} = require("./services/conversationService");

const {
    getOrCreateCustomer
} = require("./services/customerService");

const pool = require("./config/database");

const testConversationService = async () => {
    try {
        // Test 1: Get or register a customer
        const customer = await getOrCreateCustomer(
            "254700123456"
        );

        console.log("\n1. CUSTOMER:");
        console.table([customer]);

        // Test 2: Create or retrieve an open conversation
        const conversation1 = await getOrCreateConversation(
            customer.id
        );

        console.log("\n2. FIRST CONVERSATION:");
        console.table([conversation1]);

        // Test 3: Request another conversation for the same customer
        const conversation2 = await getOrCreateConversation(
            customer.id
        );

        console.log("\n3. SECOND CONVERSATION REQUEST:");
        console.table([conversation2]);

        // Test 4: Confirm the conversation was reused
        console.log("\n4. CONVERSATION REUSE CHECK:");

        if (conversation1.id === conversation2.id) {
            console.log(
                "SUCCESS: Existing open conversation was reused."
            );
        } else {
            console.log(
                "FAILED: A different conversation was created."
            );
        }

        // Test 5: Retrieve the open conversation
        const openConversation = await getOpenConversation(
            customer.id
        );

        console.log("\n5. OPEN CONVERSATION LOOKUP:");
        console.table([openConversation]);

        // Test 6: Close the conversation
        const closedConversation = await updateConversationStatus(
            conversation1.id,
            "closed"
        );

        console.log("\n6. CONVERSATION CLOSURE:");
        console.table([closedConversation]);

        // Test 7: Confirm a new conversation can be created
        const newConversation = await getOrCreateConversation(
            customer.id
        );

        console.log("\n7. NEW CONVERSATION AFTER CLOSURE:");
        console.table([newConversation]);

    } catch (error) {
        console.error(
            "Conversation Test Failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testConversationService();
