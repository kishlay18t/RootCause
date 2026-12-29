import authenticate from "../middlewares/authenticate.js";
import authorizeAdmin from "../middlewares/authorizeAdmin.js";
import express from "express";
import pool from "../db.js";


const router = express.Router();

router.delete("/:id", authenticate, authorizeAdmin, async (req, res, next) => {
    await pool.query(`
        DELETE FROM bugs
        WHERE id = $1
    `, [req.params.id]);

    res.status(200).json({
        message: "Bug deleted successfully"
    });
});

export default router;