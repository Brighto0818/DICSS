
const {
    getOrCreateCustomer,
    getCustomerByWhatsAppNumber
} = require("./services/customerService");

const pool = require("./config/database");

const testCustomerService = async () => {
    try {
        // Test 1: Register a new customer
        const customer = await getOrCreateCustomer(
            "254700123456"
        );

        console.log("\n1. CUSTOMER REGISTRATION:");
        console.table([customer]);

        // Test 2: Retrieve the same customer
        const existingCustomer = await getCustomerByWhatsAppNumber(
            "254700123456"
        );

        console.log("\n2. CUSTOMER LOOKUP:");
        console.table([existingCustomer]);

        // Test 3: Confirm both operations returned the same ID
        console.log("\n3. DUPLICATE CUSTOMER CHECK:");

        if (
            customer.id === existingCustomer.id
        ) {
            console.log(
                "SUCCESS: The customer was recognized. No duplicate record was created."
            );
        } else {
            console.log(
                "FAILED: Customer records do not match."
            );
        }

    } catch (error) {
        console.error(
            "Customer Service Test Failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testCustomerService();
