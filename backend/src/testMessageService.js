
const {
    saveMessage,
    getConversationMessages,
    getRecentMessages
} = require("./services/messageService");

const {
    getOrCreateCustomer
} = require("./services/customerService");

const {
    getOrCreateConversation
} = require("./services/conversationService");

const pool = require("./config/database");

const testMessageService = async () => {
    try {
        // 1. Get an existing customer or register a new one
        const customer = await getOrCreateCustomer(
            "254700123456"
        );

        console.log("\n1. CUSTOMER:");
        console.table([customer]);

        // 2. Get an open conversation or create one
        const conversation = await getOrCreateConversation(
            customer.id
        );

        console.log("\n2. CONVERSATION:");
        console.table([conversation]);

        // 3. Save a customer message
        const customerMessage = await saveMessage(
            conversation.id,
            "customer",
            "My solar home system is not charging.",
            "en",
            "technical_support",
            "unknown"
        );

        console.log("\n3. CUSTOMER MESSAGE SAVED:");
        console.table([customerMessage]);

        // 4. Save a bot response
        const botMessage = await saveMessage(
            conversation.id,
            "bot",
            "I'm sorry you're experiencing this issue. Let me help you.",
            "en",
            "technical_support",
            "unknown"
        );

        console.log("\n4. BOT RESPONSE SAVED:");
        console.table([botMessage]);

        // 5. Retrieve all conversation messages
        const allMessages = await getConversationMessages(
            conversation.id
        );

        console.log("\n5. COMPLETE CONVERSATION HISTORY:");
        console.table(allMessages);

        // 6. Retrieve the most recent messages
        const recentMessages = await getRecentMessages(
            conversation.id,
            2
        );

        console.log("\n6. RECENT MESSAGES:");
        console.table(recentMessages);

        console.log("\nSUCCESS: Message management tests completed.");

    } catch (error) {
        console.error(
            "Message Service Test Failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testMessageService();
