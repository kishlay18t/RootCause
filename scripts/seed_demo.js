import bcrypt from "bcryptjs";
import pool from "../db.js";

/**
 * Seed script for the Demo user and sample investigation.
 * Run via: npm run seed:demo
 * Repeatable: resets the demo user and sample bug completely.
 */
export async function seedDemo(clientOrPool = pool) {
    const client = typeof clientOrPool.connect === "function" ? await clientOrPool.connect() : clientOrPool;
    const shouldRelease = typeof clientOrPool.connect === "function";

    try {
        await client.query("BEGIN");

        // 1. Delete existing demo user (CASCADE removes bugs, hypotheses, evidence, steps)
        await client.query("DELETE FROM users WHERE username = 'demo';");

        // 2. Create demo user (bcrypt hash generated dynamically)
        const passwordHash = await bcrypt.hash("demo_session_pass_secret", 12);
        const userRes = await client.query(
            `INSERT INTO users (username, email, password_hash)
             VALUES ('demo', 'demo@rootcause.local', $1)
             RETURNING id, username, email;`,
            [passwordHash]
        );
        const demoUser = userRes.rows[0];

        // 3. Create Sample Bug per design brief section 6
        const bugRes = await client.query(
            `INSERT INTO bugs (
                user_id,
                title,
                observed_behaviour,
                expected_behaviour,
                repro_steps,
                environment,
                error_message,
                error_code,
                category,
                bug_status
             ) VALUES (
                $1,
                'Saving a new order fails',
                'clicking Save on the new order form shows an error and no order is created.',
                'the order is saved and appears in the orders list.',
                'open the new order form, choose customer "Asha Rao", click Save.',
                'Node 20, Express 5, PostgreSQL 16',
                'insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"',
                '23503',
                'Database',
                'INVESTIGATING'
             ) RETURNING id;`,
            [demoUser.id]
        );
        const bugId = bugRes.rows[0].id;

        // 4. Look up templates to respect ancestor-chain rule
        const templatesRes = await client.query(
            `SELECT id, title, parent_id FROM hypothesis_template
             WHERE title IN (
                 'Database issue',
                 'Constraint violation',
                 'Foreign key violation',
                 'Unique violation',
                 'Connection failure'
             );`
        );
        const tMap = new Map(templatesRes.rows.map(t => [t.title, t]));

        const tDb = tMap.get('Database issue');
        const tConstraint = tMap.get('Constraint violation');
        const tFk = tMap.get('Foreign key violation');
        const tUniq = tMap.get('Unique violation');
        const tConn = tMap.get('Connection failure');

        if (!tDb || !tConstraint || !tFk || !tUniq || !tConn) {
            throw new Error("Required hypothesis templates not found in database. Run schema and seed first.");
        }

        // 5. Insert sample tree hypotheses with ancestor hierarchy
        // Node 1: Database issue remains the broad, untested starting idea.
        // The four more specific ideas are evaluated, so the dashboard reads
        // "4 of 5 tested" for the sample investigation.
        const hDbRes = await client.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, NULL, $2, $3, 'OPEN')
             RETURNING id;`,
            [bugId, tDb.id, tDb.title]
        );
        const hDbId = hDbRes.rows[0].id;

        // Node 2: Constraint violation (Child of Database issue, looks likely / SUPPORTED)
        const hConstraintRes = await client.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, $2, $3, $4, 'SUPPORTED')
             RETURNING id;`,
            [bugId, hDbId, tConstraint.id, tConstraint.title]
        );
        const hConstraintId = hConstraintRes.rows[0].id;

        // Node 3: Connection failure (Child of Database issue, ruled out / REJECTED)
        const hConnRes = await client.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, $2, $3, $4, 'REJECTED')
             RETURNING id;`,
            [bugId, hDbId, tConn.id, tConn.title]
        );
        const hConnId = hConnRes.rows[0].id;

        // Node 4: Foreign key violation (Child of Constraint violation, looks likely / SUPPORTED)
        const hFkRes = await client.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, $2, $3, $4, 'SUPPORTED')
             RETURNING id;`,
            [bugId, hConstraintId, tFk.id, tFk.title]
        );
        const hFkId = hFkRes.rows[0].id;

        // Node 5: Unique violation (Child of Constraint violation, ruled out / REJECTED)
        const hUniqRes = await client.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, $2, $3, $4, 'REJECTED')
             RETURNING id;`,
            [bugId, hConstraintId, tUniq.id, tUniq.title]
        );
        const hUniqId = hUniqRes.rows[0].id;

        // 6. Insert Evidence items per design brief section 6
        // Evidence for Foreign key violation
        await client.query(
            `INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
             VALUES ($1, 'TEST', 'The form sends customer_id 0 and no customer with id 0 exists', 'SUPPORTS', 3);`,
            [hFkId]
        );

        // Evidence for Unique violation
        await client.query(
            `INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
             VALUES ($1, 'OBSERVATION', 'The error text says foreign key, not unique', 'REFUTES', 3);`,
            [hUniqId]
        );

        // Evidence for Connection failure
        await client.query(
            `INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
             VALUES ($1, 'TEST', 'Other queries in the same request succeed', 'REFUTES', 3);`,
            [hConnId]
        );

        // 7. Insert 3 Activity Notes (investigation_steps) in time order
        await client.query(
            `INSERT INTO investigation_steps (bug_id, hypothesis_id, action, created_at)
             VALUES
             ($1, NULL, 'Started investigation: reproduced foreign key constraint error 23503 when submitting customer Asha Rao on new order form.', NOW() - INTERVAL '45 minutes'),
             ($1, $2, 'Tested PostgreSQL query execution: verified connection is active and ruled out unique constraint conflict.', NOW() - INTERVAL '30 minutes'),
             ($1, $3, 'Inspected submitted payload: customer_id is passed as 0, which does not exist in customers table.', NOW() - INTERVAL '15 minutes');`,
            [bugId, hDbId, hFkId]
        );

        await client.query("COMMIT");
        return { userId: demoUser.id, bugId };
    } catch (err) {
        await client.query("ROLLBACK");
        throw err;
    } finally {
        if (shouldRelease) {
            client.release();
        }
    }
}

// Direct execution CLI runner
if (process.argv[1] && process.argv[1].endsWith('seed_demo.js')) {
    seedDemo()
        .then(({ userId, bugId }) => {
            console.log(`Demo seed complete: user demo (id: ${userId}), sample bug id: ${bugId}`);
            process.exit(0);
        })
        .catch(err => {
            console.error("Demo seed failed:", err);
            process.exit(1);
        });
}
