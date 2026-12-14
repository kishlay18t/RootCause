import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import pool from "../db.js";
import authenticate from "../middleware/auth.js";

const router = express.Router();

// Helper: validate registration input
function validateRegistration(body) {
    const { username, email, password } = body || {};

    if (!username || typeof username !== "string" || !username.trim()) {
        return "Username is required";
    }
    if (!email || typeof email !== "string" || !email.includes("@")) {
        return "Valid email containing '@' is required";
    }
    if (!password || typeof password !== "string" || password.length < 8) {
        return "Password must be at least 8 characters long";
    }

    return null;
}

// Helper: validate login input
function validateLogin(body) {
    const { username, password } = body || {};

    if (!username || typeof username !== "string" || !username.trim()) {
        return "Username is required";
    }
    if (!password || typeof password !== "string") {
        return "Password is required";
    }

    return null;
}

/**
 * POST /api/auth/register
 * Registers a new user with hashed password.
 */
router.post("/register", async (req, res, next) => {
    try {
        const creds = req.body ?? {};
        const validationError = validateRegistration(creds);

        if (validationError) {
            return res.status(400).json({
                message: validationError
            });
        }

        const username = creds.username.trim();
        const email = creds.email.trim().toLowerCase();
        const passwordHash = await bcrypt.hash(creds.password, 12);

        const result = await pool.query(
            `INSERT INTO users (username, email, password_hash)
             VALUES ($1, $2, $3)
             RETURNING id, username, email;`,
            [username, email, passwordHash]
        );

        const newUser = result.rows[0];
        return res.status(201).json({
            message: "User registered successfully",
            id: newUser.id,
            username: newUser.username,
            email: newUser.email
        });
    } catch (err) {
        if (err.code === "23505") {
            return res.status(409).json({
                message: "Username or email already exists"
            });
        }
        return next(err);
    }
});

/**
 * POST /api/auth/login
 * Validates credentials and returns a signed JWT.
 */
router.post("/login", async (req, res, next) => {
    try {
        const creds = req.body ?? {};
        const validationError = validateLogin(creds);

        if (validationError) {
            return res.status(400).json({
                message: validationError
            });
        }

        const username = creds.username.trim();
        const result = await pool.query(
            `SELECT id, username, email, password_hash
             FROM users
             WHERE username = $1;`,
            [username]
        );

        // Ambiguous failure message for security: don't reveal if username exists
        const invalidCredentialsMessage = "Invalid username or password";

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: invalidCredentialsMessage
            });
        }

        const user = result.rows[0];
        const isMatch = await bcrypt.compare(creds.password, user.password_hash);

        if (!isMatch) {
            return res.status(401).json({
                message: invalidCredentialsMessage
            });
        }

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured on server");
        }

        const token = jwt.sign(
            { id: user.id },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

        return res.status(200).json({
            message: "Login successful",
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/auth/me
 * Protected route to retrieve current logged-in user profile.
 */
router.get("/me", authenticate, async (req, res, next) => {
    try {
        const result = await pool.query(
            `SELECT id, username, email
             FROM users
             WHERE id = $1;`,
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({
            user: result.rows[0]
        });
    } catch (err) {
        return next(err);
    }
});

/**
 * POST /api/auth/demo
 * Issues an authenticated session token for the 'demo' user without requiring credentials.
 * Only enabled when process.env.DEMO_ENABLED === "true"; otherwise returns 404.
 */
router.post("/demo", async (req, res, next) => {
    try {
        if (process.env.DEMO_ENABLED !== "true") {
            return res.status(404).json({
                message: "Demo access is not enabled"
            });
        }

        // Query demo user
        let userResult = await pool.query(
            `SELECT id, username, email FROM users WHERE username = 'demo';`
        );

        // If demo user has not been seeded yet, seed automatically
        if (userResult.rows.length === 0) {
            const { seedDemo } = await import("../scripts/seed_demo.js");
            await seedDemo(pool);
            userResult = await pool.query(
                `SELECT id, username, email FROM users WHERE username = 'demo';`
            );
        }

        const demoUser = userResult.rows[0];

        // Fetch sample bug ID for immediate investigation view
        const bugResult = await pool.query(
            `SELECT id FROM bugs WHERE user_id = $1 ORDER BY id ASC LIMIT 1;`,
            [demoUser.id]
        );
        const bugId = bugResult.rows.length > 0 ? bugResult.rows[0].id : null;

        if (!process.env.JWT_SECRET) {
            throw new Error("JWT_SECRET is not configured on server");
        }

        const token = jwt.sign(
            { id: demoUser.id },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

        return res.status(200).json({
            message: "Demo session initiated",
            token,
            user: {
                id: demoUser.id,
                username: demoUser.username,
                email: demoUser.email
            },
            bugId
        });
    } catch (err) {
        return next(err);
    }
});

/** Reset only the demo user's sample investigation for a presentation. */
router.post("/demo/reset", async (req, res, next) => {
    try {
        if (process.env.DEMO_ENABLED !== "true") {
            return res.status(404).json({ message: "Demo access is not enabled" });
        }

        const { seedDemo } = await import("../scripts/seed_demo.js");
        const { bugId } = await seedDemo(pool);
        return res.status(200).json({ message: "Sample investigation reset", bugId });
    } catch (err) {
        return next(err);
    }
});

export default router;
