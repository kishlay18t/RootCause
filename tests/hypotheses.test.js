import request from "supertest";
import app from "../app.js";
import pool from "../db.js";

describe("Stage 3: Hypothesis Engine, Evidence, and Branching Audits", () => {
    let tokenA, userA_id;
    let tokenB, userB_id;
    let bugA_id, bugOther_id;
    let hyp1_id, hypOther_id;

    beforeAll(async () => {
        // Register & Login User A
        const userA = {
            username: `hyp_userA_${Date.now()}`,
            email: `hyp_userA_${Date.now()}@test.com`,
            password: "Password123!"
        };
        let res = await request(app).post("/api/auth/register").send(userA);
        userA_id = res.body.id;

        res = await request(app).post("/api/auth/login").send({
            username: userA.username,
            password: userA.password
        });
        tokenA = res.body.token;

        // Register & Login User B
        const userB = {
            username: `hyp_userB_${Date.now()}`,
            email: `hyp_userB_${Date.now()}@test.com`,
            password: "Password123!"
        };
        res = await request(app).post("/api/auth/register").send(userB);
        userB_id = res.body.id;

        res = await request(app).post("/api/auth/login").send({
            username: userB.username,
            password: userB.password
        });
        tokenB = res.body.token;

        // Create Bug 1 for User A
        res = await request(app)
            .post("/api/bugs")
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Cannot insert order due to missing customer",
                observed_behaviour: "HTTP 500 error on place order",
                expected_behaviour: "Order saved in database",
                repro_steps: "1. Cart checkout with deleted customer ID\n2. Submit order",
                category: "Database",
                error_code: "23503",
                error_message: "insert or update on table \"orders\" violates foreign key constraint \"orders_customer_id_fkey\""
            });
        bugA_id = res.body.id;

        // Create Bug 2 for User A (to test cross-bug hypothesis mismatch)
        res = await request(app)
            .post("/api/bugs")
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Syntax error in SQL query",
                observed_behaviour: "Query fails",
                expected_behaviour: "Query succeeds",
                repro_steps: "Run report",
                category: "Database",
                error_code: "42601",
                error_message: "syntax error at or near SELECT"
            });
        bugOther_id = res.body.id;

        // Add hypothesis to Bug 2
        res = await request(app)
            .post(`/api/bugs/${bugOther_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ title: "Custom SQL syntax mistake" });
        hypOther_id = res.body.id;
    });

    let topTemplateId = null;

    afterAll(async () => {
        await pool.query("DELETE FROM users WHERE id IN ($1, $2);", [userA_id, userB_id]);
    });

    it("should provide ranked suggestions with explainable rule reasons", async () => {
        const res = await request(app)
            .get(`/api/bugs/${bugA_id}/suggestions`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);

        const top = res.body[0];
        expect(top.template.title).toBe("Foreign key violation");
        expect(top.score).toBe(17); // 9 (error_code 23503) + 8 (error_message violates foreign key constraint)
        expect(top.reasons.length).toBe(2);
        topTemplateId = top.template.id;
    });

    it("should create hypothesis from template and transition bug to INVESTIGATING", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ template_id: topTemplateId });

        expect(res.status).toBe(201);
        expect(res.body.title).toBe("Foreign key violation");
        expect(res.body.hyp_status).toBe("OPEN");
        hyp1_id = res.body.id;

        // Verify bug status transitioned to INVESTIGATING
        const bugRes = await request(app)
            .get(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(bugRes.body.bug_status).toBe("INVESTIGATING");
    });

    // Audit Point 7: Partial unique index test (pre-check path)
    it("should reject adding the same template twice on the same bug (409 — pre-check path)", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ template_id: topTemplateId });

        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(/already added to this bug/i);
    });

    // Concurrent-request path: bypass pre-check by inserting directly then hitting the route
    it("should return 409 (not 500) when unique_bug_template index fires on concurrent insert", async () => {
        // Use bugOther_id (syntax-error bug) — its template space is not saturated
        const suggRes = await request(app)
            .get(`/api/bugs/${bugOther_id}/suggestions`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(suggRes.body.length).toBeGreaterThan(0);
        const altTemplateId = suggRes.body[0].template.id;

        // Simulate the "first concurrent request" winning by inserting directly into the DB
        // (bypasses the application-level pre-check, exercises the 23505 catch block)
        await pool.query(
            `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
             VALUES ($1, NULL, $2, 'Concurrent winner', 'OPEN');`,
            [bugOther_id, altTemplateId]
        );

        // Route must now return 409 with the correct message
        const res = await request(app)
            .post(`/api/bugs/${bugOther_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ template_id: altTemplateId });

        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(/already added to this bug/i);
    });

    // Cross-bug parent check
    it("should reject adding child hypothesis with parent_id from another bug (400)", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Cross-bug child hypothesis",
                parent_id: hypOther_id // belongs to bugOther_id, not bugA_id
            });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/does not exist on this bug/i);
    });

    // Audit Point 5: Reject adding child under REJECTED hypothesis
    it("should reject adding a child hypothesis under a REJECTED parent hypothesis (400)", async () => {
        // Create an intermediate hypothesis to mark as REJECTED
        const createRes = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ title: "Bad hypothesis to reject" });

        const rejectedHypId = createRes.body.id;

        // Mark it as REJECTED
        const patchRes = await request(app)
            .patch(`/api/hypotheses/${rejectedHypId}`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ hyp_status: "REJECTED" });

        expect(patchRes.status).toBe(200);
        expect(patchRes.body.hyp_status).toBe("REJECTED");

        // Attempt to create a child under this rejected hypothesis
        const childRes = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Child under rejected parent",
                parent_id: rejectedHypId
            });

        expect(childRes.status).toBe(400);
        expect(childRes.body.message).toMatch(/cannot add child hypotheses under a REJECTED hypothesis/i);

        // Also verify branching returns [] for REJECTED hypothesis
        const branchRes = await request(app)
            .get(`/api/hypotheses/${rejectedHypId}/branching`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(branchRes.status).toBe(200);
        expect(branchRes.body).toEqual([]);
    });

    // Audit Point 1: Two-user authorization checks for /api/hypotheses/:id/*
    it("should return 404 when User B tries to PATCH User A's hypothesis", async () => {
        const res = await request(app)
            .patch(`/api/hypotheses/${hyp1_id}`)
            .set("Authorization", `Bearer ${tokenB}`)
            .send({ hyp_status: "SUPPORTED" });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Hypothesis not found");
    });

    it("should return 404 when User B tries to add evidence to User A's hypothesis", async () => {
        const res = await request(app)
            .post(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenB}`)
            .send({
                kind: "TEST",
                description: "Unauthorized test",
                outcome: "SUPPORTS",
                strength: 2
            });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Hypothesis not found");
    });

    it("should return 404 when User B tries to get evidence for User A's hypothesis", async () => {
        const res = await request(app)
            .get(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Hypothesis not found");
    });

    it("should return 404 when User B tries to get branching for User A's hypothesis", async () => {
        const res = await request(app)
            .get(`/api/hypotheses/${hyp1_id}/branching`)
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Hypothesis not found");
    });

    // Audit Point 2: Steps validation - hypothesis_id must belong to the same bug
    it("should reject step if hypothesis_id belongs to a different bug (400)", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/steps`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                action: "Investigated wrong bug hypothesis",
                hypothesis_id: hypOther_id // belongs to bugOther_id
            });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/does not belong to this bug/i);
    });

    it("should add a valid step with matching hypothesis_id (201)", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/steps`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                action: "Checked orders table schema and customer_id foreign key constraint",
                hypothesis_id: hyp1_id
            });

        expect(res.status).toBe(201);
        expect(res.body.action).toBe("Checked orders table schema and customer_id foreign key constraint");
        expect(res.body.hypothesis_id).toBe(hyp1_id);
    });

    // Audit Point 3: Evidence score weighted by strength
    it("should compute net evidence score: SUPPORTS adds strength, REFUTES subtracts, NEUTRAL adds 0", async () => {
        // 1. Add SUPPORTS with strength 3 (+3)
        let evRes = await request(app)
            .post(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                kind: "TEST",
                description: "Queried customers table: ID does not exist",
                outcome: "SUPPORTS",
                strength: 3
            });
        expect(evRes.status).toBe(201);

        // 2. Add REFUTES with strength 1 (-1)
        evRes = await request(app)
            .post(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                kind: "OBSERVATION",
                description: "Customer audit log is empty",
                outcome: "REFUTES",
                strength: 1
            });
        expect(evRes.status).toBe(201);

        // 3. Add NEUTRAL with strength 2 (+0)
        evRes = await request(app)
            .post(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                kind: "LOG",
                description: "Server timestamp logged",
                outcome: "NEUTRAL",
                strength: 2
            });
        expect(evRes.status).toBe(201);

        // Verify score via GET /api/hypotheses/:id/evidence (expected 3 - 1 + 0 = 2)
        const getEv = await request(app)
            .get(`/api/hypotheses/${hyp1_id}/evidence`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(getEv.status).toBe(200);
        expect(getEv.body.evidence.length).toBe(3);
        expect(getEv.body.score).toBe(2);

        // Verify score via GET /api/bugs/:id in hypotheses array
        const getBug = await request(app)
            .get(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenA}`);

        expect(getBug.status).toBe(200);
        const matchedHyp = getBug.body.hypotheses.find(h => h.id === hyp1_id);
        expect(matchedHyp).toBeDefined();
        expect(matchedHyp.evidence_score).toBe(2);
    });

    // Session 3: Item 2 - Reject CONFIRMED via PATCH
    it("should reject setting CONFIRMED directly via PATCH /api/hypotheses/:id (400)", async () => {
        const res = await request(app)
            .patch(`/api/hypotheses/${hyp1_id}`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ hyp_status: "CONFIRMED" });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/cannot be set to CONFIRMED directly/i);
    });

    // Session 3: Item 1 - Ancestor chain tests
    describe("Ancestor Chain (Decision 6)", () => {
        let chainBugId;
        let dbIssueTemplateId, constraintTemplateId, fkeyTemplateId, uniqueTemplateId, notNullTemplateId;

        beforeAll(async () => {
            // Lookup template IDs for the Database issue hierarchy
            const tRes = await pool.query(
                `SELECT id, title FROM hypothesis_template
                 WHERE title IN ('Database issue', 'Constraint violation', 'Foreign key violation', 'Unique violation', 'Not-null violation');`
            );
            const byTitle = Object.fromEntries(tRes.rows.map(r => [r.title, r.id]));
            dbIssueTemplateId = byTitle["Database issue"];
            constraintTemplateId = byTitle["Constraint violation"];
            fkeyTemplateId = byTitle["Foreign key violation"];
            uniqueTemplateId = byTitle["Unique violation"];
            notNullTemplateId = byTitle["Not-null violation"];

            // Create a clean bug for ancestor chain testing
            const bugRes = await request(app)
                .post("/api/bugs")
                .set("Authorization", `Bearer ${tokenA}`)
                .send({
                    title: "Ancestor chain verification bug",
                    observed_behaviour: "DB error",
                    expected_behaviour: "Success",
                    repro_steps: "Insert",
                    category: "Database",
                    error_code: "23503"
                });
            chainBugId = bugRes.body.id;
        });

        it("deep leaf creates the ancestor chain root down (OPEN status, template_id set)", async () => {
            // Add deep leaf "Foreign key violation" with NO parent_id
            const res = await request(app)
                .post(`/api/bugs/${chainBugId}/hypotheses`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({ template_id: fkeyTemplateId });

            expect(res.status).toBe(201);
            expect(res.body.template_id).toBe(fkeyTemplateId);
            expect(res.body.title).toBe("Foreign key violation");

            // Inspect the full hypothesis tree for chainBugId
            const treeRes = await request(app)
                .get(`/api/bugs/${chainBugId}`)
                .set("Authorization", `Bearer ${tokenA}`);

            expect(treeRes.status).toBe(200);
            const hyps = treeRes.body.hypotheses;
            expect(hyps.length).toBe(3); // Database issue -> Constraint violation -> Foreign key violation

            const rootHyp = hyps.find(h => h.template_id === dbIssueTemplateId);
            const midHyp = hyps.find(h => h.template_id === constraintTemplateId);
            const leafHyp = hyps.find(h => h.template_id === fkeyTemplateId);

            expect(rootHyp).toBeDefined();
            expect(rootHyp.parent_id).toBeNull();
            expect(rootHyp.hyp_status).toBe("OPEN");

            expect(midHyp).toBeDefined();
            expect(midHyp.parent_id).toBe(rootHyp.id);
            expect(midHyp.hyp_status).toBe("OPEN");

            expect(leafHyp).toBeDefined();
            expect(leafHyp.parent_id).toBe(midHyp.id);
            expect(leafHyp.hyp_status).toBe("OPEN");
        });

        it("a second leaf under the same parent reuses the existing ancestor chain", async () => {
            // Add sibling leaf "Unique violation" with NO parent_id
            const res = await request(app)
                .post(`/api/bugs/${chainBugId}/hypotheses`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({ template_id: uniqueTemplateId });

            expect(res.status).toBe(201);

            const treeRes = await request(app)
                .get(`/api/bugs/${chainBugId}`)
                .set("Authorization", `Bearer ${tokenA}`);

            const hyps = treeRes.body.hypotheses;
            expect(hyps.length).toBe(4); // 1 root + 1 mid + 2 leaves

            const midHyp = hyps.find(h => h.template_id === constraintTemplateId);
            const uniqueHyp = hyps.find(h => h.template_id === uniqueTemplateId);

            // Reused existing parent
            expect(uniqueHyp.parent_id).toBe(midHyp.id);
        });

        it("a REJECTED ancestor blocks creation of descendant leaves and leaves them out of suggestions", async () => {
            // Mark intermediate ancestor "Constraint violation" as REJECTED
            const treeBefore = await request(app)
                .get(`/api/bugs/${chainBugId}`)
                .set("Authorization", `Bearer ${tokenA}`);

            const midHyp = treeBefore.body.hypotheses.find(h => h.template_id === constraintTemplateId);

            const patchRes = await request(app)
                .patch(`/api/hypotheses/${midHyp.id}`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({ hyp_status: "REJECTED" });
            expect(patchRes.status).toBe(200);

            // 1. GET suggestions must leave out templates under the REJECTED ancestor (e.g. Not-null violation)
            const suggRes = await request(app)
                .get(`/api/bugs/${chainBugId}/suggestions`)
                .set("Authorization", `Bearer ${tokenA}`);

            expect(suggRes.status).toBe(200);
            const suggestedTemplateIds = suggRes.body.map(s => s.template.id);
            expect(suggestedTemplateIds).not.toContain(notNullTemplateId);

            // 2. Attempting to add descendant "Not-null violation" must return 400 and create nothing
            const addRes = await request(app)
                .post(`/api/bugs/${chainBugId}/hypotheses`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({ template_id: notNullTemplateId });

            expect(addRes.status).toBe(400);
            expect(addRes.body.message).toMatch(/cannot add hypothesis under a REJECTED ancestor/i);

            // Verify count remains 4 (nothing created)
            const treeAfter = await request(app)
                .get(`/api/bugs/${chainBugId}`)
                .set("Authorization", `Bearer ${tokenA}`);

            expect(treeAfter.body.hypotheses.length).toBe(4);
        });

        it("an explicit parent_id is respected without auto-creating ancestor chain", async () => {
            // Create a custom hypothesis
            const customRes = await request(app)
                .post(`/api/bugs/${chainBugId}/hypotheses`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({ title: "Custom root investigation node" });

            expect(customRes.status).toBe(201);
            const customHypId = customRes.body.id;

            // Attach a template under this custom hypothesis explicitly
            // (Using Query error leaf: "Syntax error in SQL")
            const syntaxTemplate = await pool.query(
                `SELECT id FROM hypothesis_template WHERE title = 'Syntax error in SQL';`
            );
            const syntaxId = syntaxTemplate.rows[0].id;

            const childRes = await request(app)
                .post(`/api/bugs/${chainBugId}/hypotheses`)
                .set("Authorization", `Bearer ${tokenA}`)
                .send({
                    template_id: syntaxId,
                    parent_id: customHypId
                });

            expect(childRes.status).toBe(201);
            expect(childRes.body.parent_id).toBe(customHypId); // Explicit parent respected
            expect(childRes.body.template_id).toBe(syntaxId);
        });
    });
});
