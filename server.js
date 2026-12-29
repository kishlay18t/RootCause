import pool from "./db.js";
import authRoutes from "./routes/auth.js";
import bugsRoutes from "./routes/bugs.js"
import express from "express";
import cookieParser from "cookie-parser";

const app = express();

app.use(cookieParser());
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/bugs", bugsRoutes);

app.get("/api/templates", async (req, res, next) => {
    const templates = await pool.query(`
        SELECT
            p.title AS parent_title,
            c.title,
            c.hyp_description
        FROM hypothesis_template c
        LEFT JOIN hypothesis_template p
            ON c.parent_id = p.id
        ORDER BY c.domain, c.parent_id NULLS FIRST, c.id;
    `);

    res.status(200).json(templates.rows);
});

app.listen(3000, () => {
    console.log("Server is listening on port: 3000");
});

// app.use -- middlewares