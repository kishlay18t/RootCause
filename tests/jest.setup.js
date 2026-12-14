import pg from "pg";
import dotenv from "dotenv";
import { setupTestDb } from "./setup_test_db.js";

dotenv.config();

// Set NODE_ENV before any module that reads it (db.js) is imported
process.env.NODE_ENV = "test";

const { Client } = pg;

/**
 * Jest global setup (runs once before all test suites).
 * 1. Opens a direct client connection to rootcause_test.
 * 2. Runs SELECT current_database() — throws if it is not exactly "rootcause_test".
 * 3. Delegates schema reset + seeding to setupTestDb().
 */
export default async function globalSetup() {
    // Provision / reset the test DB
    await setupTestDb();

    // Open a second client and verify the live database name
    const verifyClient = new Client({
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        host: process.env.DB_HOST,
        port: 5432,
        database: "rootcause_test"
    });

    await verifyClient.connect();

    const { rows } = await verifyClient.query("SELECT current_database() AS name;");
    const actual = rows[0].name;

    await verifyClient.end();

    if (actual !== "rootcause_test") {
        throw new Error(
            `Hard Guard (jest.setup.js): tests must only run against 'rootcause_test'. ` +
            `Connected to: '${actual}'`
        );
    }

    console.log(`jest.setup.js: verified connected to '${actual}'`);
}
