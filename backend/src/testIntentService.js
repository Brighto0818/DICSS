
const { detectIntent } = require("./services/intentService");

const testMessages = [
    {
        message: "Does the X1000 support a D.light TV?",
        expected: "product_information"
    },
    {
        message: "How many hours does D10 Neo last on high setting?",
        expected: "product_information"
    },
    {
        message: "My D10 is not charging.",
        expected: "technical_support"
    },
    {
        message: "I want to speak to a human agent.",
        expected: "human_agent"
    },
    {
        message: "How can I check my payment?",
        expected: "payment_assistance"
    },
    {
        message: "What is the warranty for my X2000?",
        expected: "warranty_support"
    },
    {
        message: "Where is my order?",
        expected: "order_tracking"
    },
    {
        message: "Hello, good morning.",
        expected: "unknown"
    }
];

console.log("\nDICSS INTENT DETECTION TESTS\n");

let passed = 0;

for (const test of testMessages) {
    const actual = detectIntent(test.message);
    const success = actual === test.expected;

    if (success) passed++;

    console.log(
        `${success ? "PASS" : "FAIL"} | ${test.message}`
    );

    console.log(
        `Expected: ${test.expected} | Actual: ${actual}\n`
    );
}

console.log("--------------------------------");
console.log(`Results: ${passed}/${testMessages.length} passed`);
console.log("--------------------------------");
