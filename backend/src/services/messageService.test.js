const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../config/database");
const { updateMessageProduct } = require("./messageService");

const originalQuery = pool.query;

test("updateMessageProduct persists an identified model on the customer message", async () => {
    let queryText;
    let queryValues;
    pool.query = async (text, values) => {
        queryText = text;
        queryValues = values;
        return { rows: [{ id: values[1], identified_product: values[0] }] };
    };

    try {
        const result = await updateMessageProduct(42, "D10");
        assert.match(queryText, /UPDATE messages\s+SET identified_product = \$1/i);
        assert.deepEqual(queryValues, ["D10", 42]);
        assert.equal(result.identified_product, "D10");
    } finally {
        pool.query = originalQuery;
        await pool.end();
    }
});
