const test = require("node:test");
const assert = require("node:assert/strict");
const { generateMockResponse, getGuideSteps } = require("./aiService");

const productContext = {
    language: "en",
    intent: "technical_support",
    product: "D10",
    approvedKnowledge: [{
        type: "product_knowledge",
        data: {
            product: { product_name: "D10", model_number: "D10" },
            specifications: [],
            troubleshootingGuides: [{
                issue_title: "not charging",
                issue_description: "The product is not charging",
                troubleshooting_steps: ["Check that the charging cable is firmly connected.", "Inspect the charging port for visible debris."]
            }]
        }
    }]
};

test("technical support gives only one approved troubleshooting step per turn", () => {
    const first = generateMockResponse("My D10 is not charging", productContext);
    assert.equal(first, "Check that the charging cable is firmly connected. What happens after you try that?");
    assert.equal((first.match(/\?/g) || []).length, 1);
});

test("history advances to the next step and does not repeat the first", () => {
    const history = [
        { sender_type: "customer", message_text: "My D10 is not charging", detected_intent: "technical_support" },
        { sender_type: "bot", message_text: "Check that the charging cable is firmly connected. Please try this step and tell me what happens.", detected_intent: "technical_support" },
        { sender_type: "customer", message_text: "It is connected", detected_intent: "unknown" },
        { sender_type: "bot", message_text: "Inspect the charging port for visible debris. What happens after you try that?", detected_intent: "technical_support" },
        { sender_type: "customer", message_text: "Still not charging", detected_intent: "technical_support" }
    ];
    const next = generateMockResponse("Still not charging", { ...productContext, conversationHistory: history });
    assert.match(next, /what indicator light do you currently see/i);
    assert.equal((next.match(/\?/g) || []).length, 1);
});

test("product-name follow-up resumes the original charging issue and uses the approved guide", () => {
    const history = [
        { sender_type: "customer", message_text: "My solar is not charging", detected_intent: "technical_support", identified_product: "unknown" },
        { sender_type: "bot", message_text: "Which D.light product are you using?", detected_intent: "unknown" },
        { sender_type: "customer", message_text: "D10 solar", detected_intent: "unknown", identified_product: "unknown" }
    ];
    const reply = generateMockResponse("D10 solar", {
        ...productContext,
        product: "D10",
        intent: "unknown",
        conversationHistory: history
    });
    assert.match(reply, /charging cable is firmly connected/i);
    assert.match(reply, /what happens after you try that/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("unknown answer continues troubleshooting from previous technical turn", () => {
    const history = [
        { sender_type: "customer", message_text: "My D10 is not charging", detected_intent: "technical_support", identified_product: "D10" },
        { sender_type: "bot", message_text: "Which D.light product are you using?", detected_intent: "unknown" },
        { sender_type: "customer", message_text: "D10 solar", detected_intent: "unknown", identified_product: "D10" }
    ];
    const reply = generateMockResponse("Yes", { language: "en", intent: "unknown", product: "unknown", conversationHistory: history });
    assert.match(reply, /indicator light/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("troubleshooting text is split into individual approved steps", () => {
    assert.deepEqual(getGuideSteps({ troubleshooting_steps: "1. Check the cable.\n2. Inspect the port." }), ["Check the cable.", "Inspect the port."]);
});

test("technical support with no approved guide asks one question and invents no steps", () => {
    const reply = generateMockResponse("My solar system has a problem", { intent: "technical_support", product: "Solar Home System", language: "en", approvedKnowledge: [] });
    assert.match(reply, /indicator light/i);
    assert.equal((reply.match(/\?/g) || []).length, 1);
});

test("human-agent intent remains an escalation handoff response", () => {
    const reply = generateMockResponse("I want a human agent", { intent: "human_agent" });
    assert.match(reply, /support agent|human assistance/i);
});
