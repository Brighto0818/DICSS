
const pool = require("../config/database");

// 1. Register a new customer or retrieve an existing customer
const getOrCreateCustomer = async (whatsappNumber) => {
    try {
        if (
            typeof whatsappNumber !== "string" ||
            whatsappNumber.trim() === ""
        ) {
            throw new Error("A valid WhatsApp number is required.");
        }

        const number = whatsappNumber.trim();

        const result = await pool.query(
            `INSERT INTO customers (whatsapp_number)
             VALUES ($1)
             ON CONFLICT (whatsapp_number)
             DO UPDATE SET updated_at = CURRENT_TIMESTAMP
             RETURNING
                id,
                whatsapp_number,
                customer_name,
                preferred_language,
                created_at,
                updated_at`,
            [number]
        );

        return result.rows[0];

    } catch (error) {
        console.error("Customer Service Error:", error.message);
        throw error;
    }
};

// 2. Find an existing customer using their WhatsApp number
const getCustomerByWhatsAppNumber = async (whatsappNumber) => {
    try {
        if (
            typeof whatsappNumber !== "string" ||
            whatsappNumber.trim() === ""
        ) {
            return null;
        }

        const result = await pool.query(
            `SELECT
                id,
                whatsapp_number,
                customer_name,
                preferred_language,
                created_at,
                updated_at
             FROM customers
             WHERE whatsapp_number = $1
             LIMIT 1`,
            [whatsappNumber.trim()]
        );

        return result.rows[0] || null;

    } catch (error) {
        console.error("Customer Lookup Error:", error.message);
        throw error;
    }
};

// 3. Export customer functions
module.exports = {
    getOrCreateCustomer,
    getCustomerByWhatsAppNumber
};
