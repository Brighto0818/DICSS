
const { identifyProduct } = require("./services/productService");
const pool = require("./config/database");

const testProductIdentification = async () => {
    try {
        // Test 1: Identify a product mentioned in a sentence
        const result1 = await identifyProduct(
            "My SHS is not charging."
        );

        console.log("\n1. SHS IDENTIFICATION:");
        console.log(result1);

        // Test 2: Identify a product using Kiswahili
        const result2 = await identifyProduct(
            "Nisaidie na simu yangu."
        );

        console.log("\n2. KISWAHILI PRODUCT IDENTIFICATION:");
        console.log(result2);

        // Test 3: Unknown product
        const result3 = await identifyProduct(
            "I need some assistance."
        );

        console.log("\n3. UNKNOWN PRODUCT:");
        console.log(result3);

        // Test 4: Invalid message
        const result4 = await identifyProduct("");

        console.log("\n4. EMPTY MESSAGE:");
        console.log(result4);

    } catch (error) {
        console.error(
            "Product identification test failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testProductIdentification();
