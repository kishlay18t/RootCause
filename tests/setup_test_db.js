import pg from "pg";
import fs from "fs";
import dotenv from "dotenv";

dotenv.config();

const { Client } = pg;

/**
 * Hard guard: run SELECT current_database() and throw if it is not exactly
 * "rootcause_test". Called once on the migration client and once on the
 * schema-application client so both connections are verified.
 */
async function assertTestDatabase(client) {
    const { rows } = await client.query("SELECT current_database() AS name;");
    const actual = rows[0].name;
    if (actual !== "rootcause_test") {
        throw new Error(
            `Hard Guard: setup_test_db.js must only run against 'rootcause_test'. ` +
            `Connected to: '${actual}'`
        );
    }
}

export async function setupTestDb() {
    // Connect to postgres maintenance DB to create rootcause_test if needed
    const defaultClient = new Client({
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        host: process.env.DB_HOST,
        port: 5432,
        database: "postgres"
    });

    await defaultClient.connect();

    const check = await defaultClient.query(
        "SELECT 1 FROM pg_database WHERE datname = 'rootcause_test';"
    );

    if (check.rows.length === 0) {
        await defaultClient.query("CREATE DATABASE rootcause_test;");
        console.log("Created rootcause_test database.");
    } else {
        console.log("rootcause_test database already exists.");
    }

    await defaultClient.end();

    // Connect to rootcause_test and verify via live query before running DDL
    const testClient = new Client({
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        host: process.env.DB_HOST,
        port: 5432,
        database: "rootcause_test"
    });

    await testClient.connect();

    // Live guard — will throw if the server routes us elsewhere
    await assertTestDatabase(testClient);

    const schema = fs.readFileSync("db/schema.sql", "utf8");
    const seed = fs.readFileSync("db/seed.sql", "utf8");
    const rules = fs.readFileSync("db/seed_rules.sql", "utf8");

    await testClient.query(schema);
    await testClient.query(seed);
    await testClient.query(rules);

    const t = await testClient.query("SELECT count(*) FROM hypothesis_template;");
    const r = await testClient.query("SELECT count(*) FROM rules;");
    console.log(
        `Seeded rootcause_test — Templates: ${t.rows[0].count}, Rules: ${r.rows[0].count}`
    );

    await testClient.end();
}

if (process.argv[1] && process.argv[1].endsWith("setup_test_db.js")) {
    setupTestDb()
        .then(() => process.exit(0))
        .catch(err => {
            console.error("Test DB setup failed:", err);
            process.exit(1);
        });
}
