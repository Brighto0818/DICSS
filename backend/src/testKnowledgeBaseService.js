
const {
    getProductSpecifications,
    getTroubleshootingGuides,
    searchFAQs,
    getProductKnowledge
} = require("./services/knowledgeBaseService");

const pool = require("./config/database");

const testKnowledgeBaseService = async () => {
    try {
        // 1. Check existing approved products
        const products = await pool.query(
            `SELECT id, product_name, model_number
             FROM products
             WHERE approval_status = 'approved'
             ORDER BY id ASC
             LIMIT 1`
        );

        console.log("\n1. APPROVED PRODUCTS:");
        console.table(products.rows);

        // 2. Test FAQ search
        const faqs = await searchFAQs("solar");

        console.log("\n2. APPROVED FAQ SEARCH:");
        console.table(faqs);

        // 3. Test product-specific functions if a product exists
        if (products.rows.length > 0) {
            const productId = products.rows[0].id;

            const specifications =
                await getProductSpecifications(productId);

            console.log("\n3. PRODUCT SPECIFICATIONS:");
            console.table(specifications);

            const guides =
                await getTroubleshootingGuides(productId);

            console.log("\n4. TROUBLESHOOTING GUIDES:");
            console.table(guides);

            const knowledge =
                await getProductKnowledge(productId);

            console.log("\n5. COMPLETE PRODUCT KNOWLEDGE:");
            console.dir(knowledge, { depth: null });

        } else {
            console.log(
                "\n3. No approved products found."
            );

            console.log(
                "Product-specific retrieval tests will be completed when official products are added and approved."
            );

            const knowledge = await getProductKnowledge(1);

            console.log(
                "\n4. UNAPPROVED PRODUCT SAFETY CHECK:"
            );

            console.log(
                knowledge === null
                    ? "SUCCESS: Unapproved or unavailable product knowledge was not returned."
                    : "CHECK: Product knowledge was returned."
            );
        }

        console.log(
            "\nSUCCESS: Knowledge base service tests completed."
        );

    } catch (error) {
        console.error(
            "Knowledge Base Test Failed:",
            error.message
        );

    } finally {
        await pool.end();
    }
};

testKnowledgeBaseService();
