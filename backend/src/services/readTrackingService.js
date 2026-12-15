const pool = require("../config/database");

let schemaPromise;

const ensureReadTrackingTable = async () => {
    if (!schemaPromise) {
        schemaPromise = pool.query(`
            CREATE TABLE IF NOT EXISTS conversation_read_states (
                user_role TEXT NOT NULL CHECK (user_role IN ('admin', 'agent')),
                user_id INTEGER NOT NULL,
                conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                read_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (user_role, user_id, conversation_id)
            )
        `).catch(error => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
};

const readStateUser = user => ({ role: user.role, id: Number(user.id) });

module.exports = { ensureReadTrackingTable, readStateUser };
