import express from "express";
import pool from "../db.js";
import authenticate from "../middleware/auth.js";

const router = express.Router();

// Require authentication for all hypothesis routes
router.use(authenticate);

const ALLOWED_HYP_STATUSES = [
    "OPEN",
    "SUPPORTED",
    "REJECTED",
    "INCONCLUSIVE",
    "CONFIRMED"
];

const ALLOWED_EVIDENCE_KINDS = [
    "TEST",
    "OBSERVATION",
    "LOG"
];

const ALLOWED_EVIDENCE_OUTCOMES = [
    "SUPPORTS",
    "REFUTES",
    "NEUTRAL"
];

// Helper to verify that hypothesis exists and belongs to the authenticated user via bugs table
async function getAuthorizedHypothesis(hypothesisId, userId) {
    const result = await pool.query(
        `SELECT h.*, b.user_id, b.bug_status
         FROM hypotheses h
         JOIN bugs b ON h.bug_id = b.id
         WHERE h.id = $1 AND b.user_id = $2;`,
        [hypothesisId, userId]
    );

    return result.rows[0] || null;
}

/**
 * PATCH /api/hypotheses/:id
 * Updates status of a hypothesis (e.g. OPEN -> SUPPORTED).
 */
router.patch("/:id", async (req, res, next) => {
    try {
        const hypothesisId = parseInt(req.params.id, 10);
        if (isNaN(hypothesisId)) {
            return res.status(400).json({ message: "Invalid hypothesis ID" });
        }

        const hypothesis = await getAuthorizedHypothesis(hypothesisId, req.user.id);
        if (!hypothesis) {
            return res.status(404).json({ message: "Hypothesis not found" });
        }

        const { hyp_status } = req.body || {};
        if (!hyp_status || !ALLOWED_HYP_STATUSES.includes(hyp_status)) {
            return res.status(400).json({
                message: `hyp_status must be one of: ${ALLOWED_HYP_STATUSES.join(", ")}`
            });
        }

        // CONFIRMED is reserved exclusively for the resolve transaction endpoint (Stage 5)
        if (hyp_status === "CONFIRMED") {
            return res.status(400).json({
                message: "Hypotheses cannot be set to CONFIRMED directly. Use the resolve endpoint to confirm the root cause."
            });
        }

        const updateResult = await pool.query(
            `UPDATE hypotheses
             SET hyp_status = $1
             WHERE id = $2
             RETURNING *;`,
            [hyp_status, hypothesisId]
        );

        return res.status(200).json(updateResult.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * POST /api/hypotheses/:id/evidence
 * Adds empirical evidence (TEST, OBSERVATION, or LOG) to a hypothesis.
 */
router.post("/:id/evidence", async (req, res, next) => {
    try {
        const hypothesisId = parseInt(req.params.id, 10);
        if (isNaN(hypothesisId)) {
            return res.status(400).json({ message: "Invalid hypothesis ID" });
        }

        const hypothesis = await getAuthorizedHypothesis(hypothesisId, req.user.id);
        if (!hypothesis) {
            return res.status(404).json({ message: "Hypothesis not found" });
        }

        const { kind, description, outcome, strength } = req.body || {};

        if (!kind || !ALLOWED_EVIDENCE_KINDS.includes(kind)) {
            return res.status(400).json({
                message: `kind must be one of: ${ALLOWED_EVIDENCE_KINDS.join(", ")}`
            });
        }

        if (!description || typeof description !== "string" || !description.trim()) {
            return res.status(400).json({
                message: "description is required"
            });
        }

        if (!outcome || !ALLOWED_EVIDENCE_OUTCOMES.includes(outcome)) {
            return res.status(400).json({
                message: `outcome must be one of: ${ALLOWED_EVIDENCE_OUTCOMES.join(", ")}`
            });
        }

        const evidenceStrength = strength !== undefined ? parseInt(strength, 10) : 1;
        if (isNaN(evidenceStrength) || evidenceStrength < 1 || evidenceStrength > 3) {
            return res.status(400).json({
                message: "strength must be an integer between 1 and 3"
            });
        }

        const insertResult = await pool.query(
            `INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *;`,
            [hypothesisId, kind, description.trim(), outcome, evidenceStrength]
        );

        return res.status(201).json(insertResult.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/hypotheses/:id/evidence
 * Lists all evidence for a hypothesis along with the net score.
 */
router.get("/:id/evidence", async (req, res, next) => {
    try {
        const hypothesisId = parseInt(req.params.id, 10);
        if (isNaN(hypothesisId)) {
            return res.status(400).json({ message: "Invalid hypothesis ID" });
        }

        const hypothesis = await getAuthorizedHypothesis(hypothesisId, req.user.id);
        if (!hypothesis) {
            return res.status(404).json({ message: "Hypothesis not found" });
        }

        const evidenceList = await pool.query(
            `SELECT id, hypothesis_id, kind, description, outcome, strength, created_at
             FROM evidence
             WHERE hypothesis_id = $1
             ORDER BY created_at ASC;`,
            [hypothesisId]
        );

        // Compute net evidence score
        let score = 0;
        for (const item of evidenceList.rows) {
            if (item.outcome === "SUPPORTS") {
                score += item.strength;
            } else if (item.outcome === "REFUTES") {
                score -= item.strength;
            }
        }

        return res.status(200).json({
            evidence: evidenceList.rows,
            score
        });
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/hypotheses/:id/branching
 * When a hypothesis is SUPPORTED, returns available child templates that can be branched into.
 */
router.get("/:id/branching", async (req, res, next) => {
    try {
        const hypothesisId = parseInt(req.params.id, 10);
        if (isNaN(hypothesisId)) {
            return res.status(400).json({ message: "Invalid hypothesis ID" });
        }

        const hypothesis = await getAuthorizedHypothesis(hypothesisId, req.user.id);
        if (!hypothesis) {
            return res.status(404).json({ message: "Hypothesis not found" });
        }

        if (hypothesis.hyp_status === "REJECTED" || !hypothesis.template_id) {
            // Rejected branches close in UI (no child templates offered); custom hypotheses have no template children
            return res.status(200).json([]);
        }

        // Find child templates that have not yet been added to this bug
        const children = await pool.query(
            `SELECT t.id, t.parent_id, t.title, t.domain, t.hyp_description, t.recommendation
             FROM hypothesis_template t
             WHERE t.parent_id = $1
               AND t.id NOT IN (
                   SELECT template_id
                   FROM hypotheses
                   WHERE bug_id = $2 AND template_id IS NOT NULL
               )
             ORDER BY t.id;`,
            [hypothesis.template_id, hypothesis.bug_id]
        );

        return res.status(200).json(children.rows);
    } catch (err) {
        return next(err);
    }
});

export default router;
