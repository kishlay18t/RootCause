import request from "supertest";
import app from "../app.js";
import pool from "../db.js";

describe("Stage 1: Authentication & User Profile", () => {
    const testUser = {
        username: `auth_user_${Date.now()}`,
        email: `auth_${Date.now()}@test.com`,
        password: "Password123!"
    };

    let authToken = "";
    let userId = null;

    afterAll(async () => {
        if (userId) {
            await pool.query("DELETE FROM users WHERE id = $1;", [userId]);
        }
    });

    it("should reject registration with missing password (400)", async () => {
        const res = await request(app)
            .post("/api/auth/register")
            .send({ username: testUser.username, email: testUser.email });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/password/i);
    });

    it("should reject registration with short password (400)", async () => {
        const res = await request(app)
            .post("/api/auth/register")
            .send({ ...testUser, password: "short" });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/at least 8 characters/i);
    });

    it("should register a valid user (201)", async () => {
        const res = await request(app)
            .post("/api/auth/register")
            .send(testUser);

        expect(res.status).toBe(201);
        expect(res.body.username).toBe(testUser.username);
        expect(res.body.email).toBe(testUser.email.toLowerCase());
        expect(res.body.id).toBeDefined();
        userId = res.body.id;
    });

    it("should reject duplicate registration with 409", async () => {
        const res = await request(app)
            .post("/api/auth/register")
            .send(testUser);

        expect(res.status).toBe(409);
        expect(res.body.message).toMatch(/already exists/i);
    });

    it("should reject login for unknown user with uniform 401", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: "completely_unknown_user", password: "Password123!" });

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Invalid username or password");
    });

    it("should reject login for wrong password with identical 401 message", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: testUser.username, password: "WrongPassword999!" });

        expect(res.status).toBe(401);
        expect(res.body.message).toBe("Invalid username or password");
    });

    it("should successfully log in and return JWT token (200)", async () => {
        const res = await request(app)
            .post("/api/auth/login")
            .send({ username: testUser.username, password: testUser.password });

        expect(res.status).toBe(200);
        expect(res.body.token).toBeDefined();
        expect(res.body.user).toBeDefined();
        expect(res.body.user.username).toBe(testUser.username);
        authToken = res.body.token;
    });

    it("should reject /api/auth/me without token (401)", async () => {
        const res = await request(app).get("/api/auth/me");
        expect(res.status).toBe(401);
    });

    it("should reject /api/auth/me with invalid token (401)", async () => {
        const res = await request(app)
            .get("/api/auth/me")
            .set("Authorization", "Bearer invalid.token.value");
        expect(res.status).toBe(401);
    });

    it("should return user profile for /api/auth/me with valid token (200)", async () => {
        const res = await request(app)
            .get("/api/auth/me")
            .set("Authorization", `Bearer ${authToken}`);

        expect(res.status).toBe(200);
        expect(res.body.user.username).toBe(testUser.username);
        expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    });

    it("should return all templates with id and parent_id", async () => {
        const res = await request(app).get("/api/templates");
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
        expect(res.body.length).toBe(46);
        expect(res.body[0]).toHaveProperty("id");
        expect(res.body[0]).toHaveProperty("parent_id");
    });

    it("should return 404 for /api/auth/demo when DEMO_ENABLED is not true", async () => {
        const origEnv = process.env.DEMO_ENABLED;
        delete process.env.DEMO_ENABLED;

        const res = await request(app).post("/api/auth/demo");
        expect(res.status).toBe(404);
        expect(res.body.message).toMatch(/not enabled/i);

        process.env.DEMO_ENABLED = "false";
        const resFalse = await request(app).post("/api/auth/demo");
        expect(resFalse.status).toBe(404);

        if (origEnv !== undefined) {
            process.env.DEMO_ENABLED = origEnv;
        } else {
            delete process.env.DEMO_ENABLED;
        }
    });

    it("should return 200 with JWT token, user info and sample bugId when DEMO_ENABLED=true", async () => {
        const origEnv = process.env.DEMO_ENABLED;
        process.env.DEMO_ENABLED = "true";

        const res = await request(app).post("/api/auth/demo");
        expect(res.status).toBe(200);
        expect(res.body.token).toBeDefined();
        expect(res.body.user).toBeDefined();
        expect(res.body.user.username).toBe("demo");
        expect(res.body.user.email).toBe("demo@rootcause.local");
        expect(res.body.bugId).toBeDefined();

        // Regression check: the seeded sample has five ideas, four of which
        // have moved beyond OPEN. This drives the dashboard and checklist.
        const bugsRes = await request(app)
            .get("/api/bugs")
            .set("Authorization", `Bearer ${res.body.token}`);

        expect(bugsRes.status).toBe(200);
        const sampleBug = bugsRes.body.find(b => b.id === res.body.bugId);
        expect(sampleBug).toBeDefined();
        expect(sampleBug.ideas_total).toBe(5);
        expect(sampleBug.ideas_tested).toBe(4);

        if (origEnv !== undefined) {
            process.env.DEMO_ENABLED = origEnv;
        } else {
            delete process.env.DEMO_ENABLED;
        }
    });

    it("should reset the sample investigation when DEMO_ENABLED=true", async () => {
        const original = process.env.DEMO_ENABLED;
        process.env.DEMO_ENABLED = "true";

        const res = await request(app).post("/api/auth/demo/reset");
        expect(res.status).toBe(200);
        expect(res.body.bugId).toBeDefined();

        if (original === undefined) delete process.env.DEMO_ENABLED;
        else process.env.DEMO_ENABLED = original;
    });
});
