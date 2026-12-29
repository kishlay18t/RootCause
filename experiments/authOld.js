import express from "express";
import pool from "../db.js"
import bcrypt from "bcryptjs";
const router = express.Router();

const saltRounds = 10;

function validateRegistrationInput(creds){
    if (!creds.email || !creds.username || !creds.password){
        return false;
    }

    return true;
}

function validateLoginInput(creds){
    if (!creds.username || !creds.password){
        return false;
    }

    return true;
}

/* Registration request body
{
    username,
    email,
    password
}
*/

/* Users table schema
id SERIAL PRIMARY KEY,
username VARCHAR(50) NOT NULL UNIQUE,
email varchar(100) NOT NULL UNIQUE,
password_hash TEXT NOT NULL
*/

// Registration Route
router.post("/register", async (req, res, next) => {
    const creds = req.body;
    // validate input
    const isValid = validateRegistrationInput(creds);
    if (!isValid){
        return res.status(401).json({
            message: "Missing Credentials"
        });
    }

    // hash password
    const password = creds.password;
    // const passwordHash = await bcrypt.hash(password, 12); // 12 -- cost/work factor

    bcrypt.genSalt(saltRounds, (err, salt) => {
        bcrypt.hash(password, salt, async (err, hash) => {
            // Insert into database
            console.log(creds);
            console.log(hash);

            try {
                    await pool.query(`
                    INSERT INTO users(username, email, password_hash)
                    VALUES
                        ($1,$2,$3);
                `, [creds.username, creds.email, hash]);
            }
            catch (err) {
                if (err.code === "23505") {
                    return res.status(409).json({
                        message: "Username or Email already exists"
                    })
                }
            }
        })
    });

    

    res.status(201).json({
        message: "Account Registered",
        username: creds.username,
        email: creds.email
    });
});

// Login Route
router.post("/login", async (req, res, next) => {
    const creds = req.body;

    //Validate input
    const isValid = validateLoginInput(creds);
    if (!isValid){
        return res.status(401).json({
            message: "Missing Credentials"
        });
    }

    //Find User
    const user = await pool.query(`
        SELECT *
        FROM users
        WHERE users.username = $1;
    `, [creds.username]);

    if (user.rows.length === 0){
        return res.status(404).json({
            message: "User Not Found"
        });
    }

    const passwordHash = user.rows[0].password_hash;
    const validatePass = await bcrypt.compare(creds.password, passwordHash);

    if (!validatePass){
        return res.status(401).json({
            message: "Unauthorized"
        });
    }

    res.status(200).json({
        message: "Authentication successful",
        username: user.rows[0].username
    });
});

export default router;