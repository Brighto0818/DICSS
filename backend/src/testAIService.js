
const {
    generateAIResponse
} = require("./services/ai/aiService");

const testAI = async () => {
    try {
        console.log("Testing DICSS AI integration...\n");

        const response = await generateAIResponse(
            "Hello, my D.light solar system is not charging.",
            {
                language: "en",
                intent: "technical_support",
                product: "Solar Home System",
                approvedKnowledge: []
            }
        );

        console.log("DICSS AI Response:\n");
        console.log(response);

        console.log("\nAI integration test completed successfully!");

    } catch (error) {
        console.error("AI integration test failed:", error.message);
    }
};

testAI();
