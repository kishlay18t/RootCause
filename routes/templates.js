import express from "express";
import pool from "../db.js";

const router = express.Router();

/**
 * GET /api/templates
 * Returns all hypothesis templates with parent info and descriptions.
 * Includes id and parent_id for Cytoscape.js hierarchy.
 */
router.get("/", async (req, res, next) => {
    try {
        const result = await pool.query(`
            SELECT
                c.id,
                c.parent_id,
                p.title AS parent_title,
                c.title,
                c.domain,
                c.hyp_description,
                c.recommendation
            FROM hypothesis_template c
            LEFT JOIN hypothesis_template p
                ON c.parent_id = p.id
            ORDER BY c.domain, c.parent_id NULLS FIRST, c.id;
        `);

        return res.status(200).json(result.rows);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/templates/:id/children
 * Returns direct children of a given hypothesis template.
 */
router.get("/:id/children", async (req, res, next) => {
    try {
        const templateId = parseInt(req.params.id, 10);
        if (isNaN(templateId)) {
            return res.status(400).json({
                message: "Invalid template ID"
            });
        }

        const result = await pool.query(
            `SELECT id, parent_id, title, domain, hyp_description, recommendation
             FROM hypothesis_template
             WHERE parent_id = $1
             ORDER BY id;`,
            [templateId]
        );

        return res.status(200).json(result.rows);
    } catch (err) {
        return next(err);
    }
});

export default router;
