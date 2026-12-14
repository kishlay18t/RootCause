import request from "supertest";
import app from "../app.js";
import pool from "../db.js";

describe("Stage 2: Bug Management & Two-User Authorization Audits", () => {
    let tokenA, userA_id;
    let tokenB, userB_id;
    let bugA_id;

    beforeAll(async () => {
        // Register User A
        const userA = {
            username: `bugs_userA_${Date.now()}`,
            email: `bugs_userA_${Date.now()}@test.com`,
            password: "Password123!"
        };
        let res = await request(app).post("/api/auth/register").send(userA);
        userA_id = res.body.id;

        res = await request(app).post("/api/auth/login").send({
            username: userA.username,
            password: userA.password
        });
        tokenA = res.body.token;

        // Register User B
        const userB = {
            username: `bugs_userB_${Date.now()}`,
            email: `bugs_userB_${Date.now()}@test.com`,
            password: "Password123!"
        };
        res = await request(app).post("/api/auth/register").send(userB);
        userB_id = res.body.id;

        res = await request(app).post("/api/auth/login").send({
            username: userB.username,
            password: userB.password
        });
        tokenB = res.body.token;
    });

    afterAll(async () => {
        await pool.query("DELETE FROM users WHERE id IN ($1, $2);", [userA_id, userB_id]);
    });

    it("should reject unauthenticated request to /api/bugs (401)", async () => {
        const res = await request(app).get("/api/bugs");
        expect(res.status).toBe(401);
    });

    it("should reject bug creation with invalid category (400)", async () => {
        const res = await request(app)
            .post("/api/bugs")
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Invalid category bug",
                observed_behaviour: "Crash",
                expected_behaviour: "No crash",
                repro_steps: "Click",
                category: "FakeCategory"
            });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/category must be one of/i);
    });

    it("should allow User A to create a bug report (201)", async () => {
        const res = await request(app)
            .post("/api/bugs")
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Foreign key constraint failure on orders",
                observed_behaviour: "500 error returned by server",
                expected_behaviour: "Order saved",
                repro_steps: "1. Add item\n2. Checkout",
                category: "Database",
                error_code: "23503",
                error_message: "violates foreign key constraint"
            });

        expect(res.status).toBe(201);
        expect(res.body.id).toBeDefined();
        expect(res.body.user_id).toBe(userA_id);
        expect(res.body.bug_status).toBe("REPORTED");
        bugA_id = res.body.id;
    });

    it("should return User A's bugs with ideas_total, ideas_tested, and last_updated", async () => {
        const res = await request(app)
            .get("/api/bugs")
            .set("Authorization", `Bearer ${tokenA}`);

        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBeGreaterThan(0);
        const item = res.body.find(b => b.id === bugA_id);
        expect(item).toBeDefined();
        expect(item.title).toBe("Foreign key constraint failure on orders");
        expect(item.category).toBe("Database");
        expect(item.bug_status).toBe("REPORTED");
        expect(typeof item.ideas_total).toBe("number");
        expect(typeof item.ideas_tested).toBe("number");
        expect(item.ideas_total).toBe(0);
        expect(item.ideas_tested).toBe(0);
        expect(item.last_updated).toBeDefined();
        expect(new Date(item.last_updated).getTime()).not.toBeNaN();
    });

    it("should not return User A's bug when User B lists bugs", async () => {
        const res = await request(app)
            .get("/api/bugs")
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    // Two-user authorization checks: User B accessing User A's bug routes must return 404
    it("should return 404 when User B attempts GET /api/bugs/:id for User A's bug", async () => {
        const res = await request(app)
            .get(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    it("should return 404 when User B attempts PATCH /api/bugs/:id for User A's bug", async () => {
        const res = await request(app)
            .patch(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenB}`)
            .send({ title: "Hacked title" });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    it("should return 404 when User B attempts GET /api/bugs/:id/suggestions for User A's bug", async () => {
        const res = await request(app)
            .get(`/api/bugs/${bugA_id}/suggestions`)
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    it("should return 404 when User B attempts POST /api/bugs/:id/hypotheses for User A's bug", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/hypotheses`)
            .set("Authorization", `Bearer ${tokenB}`)
            .send({ title: "Malicious hypothesis" });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    it("should return 404 when User B attempts POST /api/bugs/:id/steps for User A's bug", async () => {
        const res = await request(app)
            .post(`/api/bugs/${bugA_id}/steps`)
            .set("Authorization", `Bearer ${tokenB}`)
            .send({ action: "Malicious action" });

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    it("should return 404 when User B attempts GET /api/bugs/:id/steps for User A's bug", async () => {
        const res = await request(app)
            .get(`/api/bugs/${bugA_id}/steps`)
            .set("Authorization", `Bearer ${tokenB}`);

        expect(res.status).toBe(404);
        expect(res.body.message).toBe("Bug not found");
    });

    // Audit Point 4: Status transition rules
    it("should reject setting RESOLVED directly via PATCH /api/bugs/:id (400)", async () => {
        const res = await request(app)
            .patch(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ bug_status: "RESOLVED" });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/cannot be set to RESOLVED directly/i);
    });

    it("should reject setting CLOSED when bug is not RESOLVED (400)", async () => {
        const res = await request(app)
            .patch(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({ bug_status: "CLOSED" });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/can only be CLOSED after being RESOLVED/i);
    });

    it("should allow User A to update valid report fields via PATCH (200)", async () => {
        const res = await request(app)
            .patch(`/api/bugs/${bugA_id}`)
            .set("Authorization", `Bearer ${tokenA}`)
            .send({
                title: "Foreign key constraint failure on orders.customer_id",
                observed_behaviour: "500 error returned by server during cart checkout"
            });

        expect(res.status).toBe(200);
        expect(res.body.title).toBe("Foreign key constraint failure on orders.customer_id");
    });
});
