import pool from "../db.js";

/**
 * Jest Global Teardown
 * Closes the shared pool exactly once at the end of the test run.
 */
export default async function globalTeardown() {
    try {
        await pool.end();
    } catch (err) {
        // Pool already closed
    }
}
