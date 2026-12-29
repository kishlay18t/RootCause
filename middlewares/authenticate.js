import pool from "../db.js"
import jwt from "jsonwebtoken"

async function authenticate(req, res, next) {
    // Extract token 
    const token = req.cookies.token;
    const secret = process.env.SECRET;

    // Check whether token exists
    if (!token) {
        // Authentication error - Missing token
        console.log("Missing token");
        return res.status(401).json({
            message: "Unauthorized"
        })
    }

    // Verify the token - JWT
    // Check Token Expiration - Do not need to check -- jwt.verify() does it
    let data;
    try {
        data = jwt.verify(token, secret);
        // throws an error if verify fails -- not false
    }
    catch (err) {
        console.log("JWT verification fail")
        return res.status(401).json({
            message: "Unauthorized"
        })
    }

    // Validate user id
    let user;
    try {
        user = await pool.query(`
            SELECT * 
            FROM users
            WHERE users.id = $1
            `, [data.sub]);
    }
    catch(err) {
        return next(err);
    }

    if (user.rows.length === 0) {
        // Invalid token
        console.log("Token does not contain the correct user ID");
        return res.status(401).json({
            message: "Unauthorized"
        })
    }

    // Attach the verified user identity to request
    req.user = user.rows[0];
    next();
}

export default authenticate;