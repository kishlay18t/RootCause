/* IMPORTS */
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import pool from '../db.js';
import dotenv from 'dotenv';

dotenv.config();

/* CONSTANTS */
const router = express.Router();
const saltRounds = 12;
const secret = process.env.SECRET;

/* MIDDLEWARES */


/* FUNCTIONS */
function verifyRegistrationCreds(creds) {
    const username = creds.username;
    const email = creds.email;
    const password = creds.password;

    if (!username || !email || !password) {
        return false;
    }

    return true;
}

function verifyLoginCreds(creds) {
    const username = creds.username;
    const password = creds.password;

    if (!username || !password) {
        return false;
    }

    return true;
}

function authorizeAdmin(req, res, next) {
    if (req.user.role !== "admin") {
        return res.status(403).json({
            message: "Forbidden"
        })
    }

    next();
}

/* 1. REGISTRATION */
// Req - email(unique), username(unique), password
router.post("/register", async (req, res, next) => {
    // creds = credentials
    const creds = req.body;

    // check missing credentials
    if (!verifyRegistrationCreds(creds)) {
        return res.status(400).json({
            message: "Missing required fields"
        })
    }

    // Generate a Salt and hash
    try {
        const salt = await bcrypt.genSalt(saltRounds);
        const hash = await bcrypt.hash(creds.password, salt);

        // Insert into database
        try {
            await pool.query(`
                INSERT INTO users(username, email, password_hash, role)
                VALUES ($1,$2,$3,$4);
            `, [creds.username, creds.email, hash, creds.role]);

            // registration success
            res.status(200).json({
                message: "registration success"
            })
        }
        catch (err) {
            // email or username already exists in the database
            if (err.code === "23505") {
                return res.status(409).json({
                    message: "Conflict"
                })
            }
        }
    }
    catch (err) {
        next(err);
    }
})

/* 2. Login */
// Req - username, password
router.post("/login", async (req, res, next) => {
    const creds = req.body;

    // Check for missing credentials
    if (!verifyLoginCreds(creds)) {
        return res.status(400).json({
            message: "Missing required fields"
        })
    }

    // Find User in DB
    let user = await pool.query(`
        SELECT *
        FROM users
        WHERE users.username = $1;
    `, [creds.username]);

    // Wrong Username
    if (user.rows.length === 0) {
        return res.status(401).json({
            message: "Invalid Credentials"
        })
    }
    else {
        user = user.rows[0];
    }

    // Compare password
    const password_hash = user.password_hash;
    try {
        const result = await bcrypt.compare(creds.password, password_hash)

        // Wrong Password
        if (!result) {
            return res.status(401).json({
                message: "Invalid Credentials"
            })
        }

        // Password Verified!
        // Make a token
        const token = jwt.sign({
            sub: user.id
        }, secret, {
            expiresIn: "15 min"
        });

        console.log("token: " + token);

        // Set cookie
        res.cookie("token", token, {
            httpOnly: true,
            sameSite: "strict",
            maxAge: 15*60*1000
        });

        res.status(200).json({
            message: "Login success"
        })
    }
    catch(err) {
        next(err);
    }
})

/* Verify the cookie */
router.get("/verify-login", async (req, res, next) => {
    const data = jwt.verify(req.cookies.token, secret);
    console.log(data);

    res.send("Sent cookie data");
})

export default router;