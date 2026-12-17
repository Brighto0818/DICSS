const getActiveTroubleshootingContext = (message, history = []) => {
    if (!Array.isArray(history) || history.length < 2) {
        return { isFollowUp: false, previousIssue: null, product: null };
    }

    const latestBotIndex = history.findLastIndex(item => item.sender_type === "bot");
    if (latestBotIndex < 0 || history[latestBotIndex].detected_intent !== "technical_support") {
        return { isFollowUp: false, previousIssue: null, product: null };
    }

    let previousIssueIndex = -1;
    for (let index = latestBotIndex - 1; index >= 0; index--) {
        const item = history[index];
        if (item.sender_type === "bot" && item.detected_intent !== "technical_support") {
            return { isFollowUp: false, previousIssue: null, product: null };
        }
        if (item.sender_type === "customer" && item.detected_intent === "technical_support") {
            previousIssueIndex = index;
            break;
        }
    }

    if (previousIssueIndex < 0) {
        return { isFollowUp: false, previousIssue: null, product: null };
    }

    const text = String(message || "").toLowerCase().trim();
    const unrelatedTopic = /\b(what about|different product|another product|product price|price of|how much|i want to buy|i want to purchase|order status|payment|paybill|warranty|agent|customer care)\b/i;
    if (!text || unrelatedTopic.test(text)) {
        return { isFollowUp: false, previousIssue: null, product: null };
    }

    const shortAnswer = /^(yes|yeah|yep|no|nope|okay|ok|sawa|poa|alright|still|done|tried|connected|plugged in|it is connected|it's connected|the panel is connected|the panel is in direct sunlight|direct sunlight|hakuna|ndio|hapana)\b/i;
    const troubleshootingDetail = /\b(still not|still the same|connected|plugged in|charging|charged|tried that|direct sunlight|in the sun|indicator light|no light|red light|green light|blinking|flashing)\b/i;
    const isFollowUp = shortAnswer.test(text) || troubleshootingDetail.test(text);

    if (!isFollowUp) {
        return { isFollowUp: false, previousIssue: null, product: null };
    }

    const previousIssue = history[previousIssueIndex];
    const product = [previousIssue.identified_product, history[latestBotIndex].identified_product]
        .find(value => value && value !== "unknown" && value !== "pending") || null;

    return { isFollowUp: true, previousIssue, product };
};

module.exports = { getActiveTroubleshootingContext };
