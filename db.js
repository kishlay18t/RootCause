import pg from "pg";
import dotenv from "dotenv";

const { Pool } = pg;
dotenv.config();

const isTest = process.env.NODE_ENV === "test";
const dbName = isTest
    ? (process.env.TEST_DB_NAME || "rootcause_test")
    : (process.env.DB_NAME || "rootcause_db");

// Hard guard: test environment must only connect to rootcause_test
if (isTest && dbName !== "rootcause_test") {
    throw new Error(
        `Hard Guard: Test environment must only connect to 'rootcause_test'. Resolved: '${dbName}'`
    );
}

const pool = new Pool({
    user: process.env.DB_USER,
    database: dbName,
    host: process.env.DB_HOST,
    password: process.env.DB_PASSWORD,
    port: 5432,
    // Workaround applied ONLY when NODE_ENV === "test"
    ...(isTest ? { idleTimeoutMillis: 500 } : {})
});

export default pool;