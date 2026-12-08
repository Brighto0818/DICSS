const {
    getProductCategories,
    getProducts,
    getProductByModel,
    getProductByAlias,
    getApprovedAliases
} = require("./services/catalogueService");

const pool = require("./config/database");

const testCatalogue = async () => {
    try {
        // Test 1: Retrieve categories
        const categories = await getProductCategories();

        console.log("\n1. PRODUCT CATEGORIES:");
        console.table(categories);

        // Test 2: Retrieve approved products
        const products = await getProducts();

        console.log("\n2. APPROVED PRODUCTS:");
        console.table(products);

        // Test 3: Search by model number
        const product = await getProductByModel("TEST-MODEL");

        console.log("\n3. PRODUCT MODEL SEARCH:");
        console.log(product || "No matching approved product found.");

        // Test 4: Search by alias
        const alias = await getProductByAlias("SHS");

        console.log("\n4. PRODUCT ALIAS SEARCH:");
        console.log(alias || "No matching approved alias found.");

        // Test 5: Retrieve all approved aliases
        const aliases = await getApprovedAliases();

        console.log("\n5. APPROVED PRODUCT ALIASES:");
        console.table(aliases);
    } catch (error) {
        console.error("Catalogue test failed:", error.message);

    } finally {
        await pool.end();
    }
};

testCatalogue();