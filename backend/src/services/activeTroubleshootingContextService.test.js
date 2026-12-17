const test = require("node:test");
const assert = require("node:assert/strict");
const { getActiveTroubleshootingContext } = require("./activeTroubleshootingContextService");

const activeD10History = [
    { sender_type: "customer", message_text: "My D10 is not charging", detected_intent: "technical_support", identified_product: "D10" },
    { sender_type: "bot", message_text: "Is the solar panel connected?", detected_intent: "technical_support", identified_product: "D10" }
];

test("short troubleshooting answer keeps the active D10 issue and product", () => {
    const result = getActiveTroubleshootingContext("Yes, it is connected", activeD10History);
    assert.equal(result.isFollowUp, true);
    assert.equal(result.previousIssue.message_text, "My D10 is not charging");
    assert.equal(result.product, "D10");
});

test("next troubleshooting detail continues the active issue", () => {
    const history = [
        ...activeD10History,
        { sender_type: "customer", message_text: "Yes, it is connected", detected_intent: "acknowledgement", identified_product: "D10" },
        { sender_type: "bot", message_text: "Is the panel placed in direct sunlight?", detected_intent: "technical_support", identified_product: "D10" }
    ];
    const result = getActiveTroubleshootingContext("It is in direct sunlight", history);
    assert.equal(result.isFollowUp, true);
    assert.equal(result.previousIssue.message_text, "My D10 is not charging");
    assert.equal(result.product, "D10");
});

test("new product, sales, and payment questions do not inherit old troubleshooting context", () => {
    for (const message of ["What about D10 Neo?", "How much is the D10?", "I want to buy solar", "I have a payment issue"]) {
        const result = getActiveTroubleshootingContext(message, activeD10History);
        assert.equal(result.isFollowUp, false, message);
        assert.equal(result.product, null, message);
    }
});

test("old technical history is not active after a newer unrelated bot response", () => {
    const history = [
        ...activeD10History,
        { sender_type: "customer", message_text: "Thanks", detected_intent: "thanks", identified_product: "unknown" },
        { sender_type: "bot", message_text: "You are welcome.", detected_intent: "thanks", identified_product: "unknown" }
    ];
    const result = getActiveTroubleshootingContext("Yes, it is connected", history);
    assert.equal(result.isFollowUp, false);
    assert.equal(result.product, null);
});
