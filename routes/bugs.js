import express from "express";
import pool from "../db.js";
import authenticate from "../middleware/auth.js";
import { matchRules } from "../services/ruleEngine.js";

const router = express.Router();

// Require authentication for all bug routes
router.use(authenticate);

const ALLOWED_CATEGORIES = [
    "Database",
    "Backend and API",
    "Frontend Rendering",
    "Logic",
    "Layout and Styling",
    "Network and Connectivity",
    "Environment and Configuration",
    "Unknown"
];

const ALLOWED_STATUSES = [
    "REPORTED",
    "INVESTIGATING",
    "RESOLVED",
    "CLOSED"
];

// Helper: validate bug creation input
function validateBugInput(body) {
    const {
        title,
        observed_behaviour,
        expected_behaviour,
        repro_steps,
        category
    } = body || {};

    if (!title || typeof title !== "string" || !title.trim()) {
        return "Bug title is required";
    }
    if (!observed_behaviour || typeof observed_behaviour !== "string" || !observed_behaviour.trim()) {
        return "Observed behaviour is required";
    }
    if (!expected_behaviour || typeof expected_behaviour !== "string" || !expected_behaviour.trim()) {
        return "Expected behaviour is required";
    }
    if (!repro_steps || typeof repro_steps !== "string" || !repro_steps.trim()) {
        return "Reproduction steps are required";
    }
    if (!category || !ALLOWED_CATEGORIES.includes(category)) {
        return `Category must be one of: ${ALLOWED_CATEGORIES.join(", ")}`;
    }

    return null;
}

// Helper: fetch bug verifying ownership
async function getAuthorizedBug(bugId, userId) {
    const result = await pool.query(
        `SELECT * FROM bugs WHERE id = $1 AND user_id = $2;`,
        [bugId, userId]
    );
    return result.rows[0] || null;
}

/**
 * POST /api/bugs
 * Creates a new bug report owned by the authenticated user.
 */
router.post("/", async (req, res, next) => {
    try {
        const validationError = validateBugInput(req.body);
        if (validationError) {
            return res.status(400).json({
                message: validationError
            });
        }

        const {
            title,
            observed_behaviour,
            expected_behaviour,
            repro_steps,
            environment,
            error_message,
            error_code,
            category
        } = req.body;

        const result = await pool.query(
            `INSERT INTO bugs (
                user_id,
                title,
                observed_behaviour,
                expected_behaviour,
                repro_steps,
                environment,
                error_message,
                error_code,
                category,
                bug_status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'REPORTED')
            RETURNING *;`,
            [
                req.user.id,
                title.trim(),
                observed_behaviour.trim(),
                expected_behaviour.trim(),
                repro_steps.trim(),
                environment ? String(environment).trim() : null,
                error_message ? String(error_message).trim() : null,
                error_code ? String(error_code).trim() : null,
                category
            ]
        );

        return res.status(201).json(result.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/bugs
 * Returns all bugs owned by the authenticated caller.
 */
router.get("/", async (req, res, next) => {
    try {
        const result = await pool.query(
            `SELECT
                b.id,
                b.user_id,
                b.title,
                b.observed_behaviour,
                b.expected_behaviour,
                b.repro_steps,
                b.environment,
                b.error_message,
                b.error_code,
                b.category,
                b.bug_status,
                b.created_at,
                COALESCE(h_counts.ideas_total, 0)::INTEGER AS ideas_total,
                COALESCE(h_counts.ideas_tested, 0)::INTEGER AS ideas_tested,
                GREATEST(
                    b.created_at,
                    h_counts.max_hyp_at,
                    e_counts.max_ev_at,
                    s_counts.max_step_at
                ) AS last_updated
             FROM bugs b
             LEFT JOIN (
                 SELECT
                     bug_id,
                     COUNT(*)::INTEGER AS ideas_total,
                     COUNT(*) FILTER (WHERE hyp_status != 'OPEN')::INTEGER AS ideas_tested,
                     MAX(created_at) AS max_hyp_at
                 FROM hypotheses
                 GROUP BY bug_id
             ) h_counts ON b.id = h_counts.bug_id
             LEFT JOIN (
                 SELECT
                     h.bug_id,
                     MAX(e.created_at) AS max_ev_at
                 FROM evidence e
                 JOIN hypotheses h ON e.hypothesis_id = h.id
                 GROUP BY h.bug_id
             ) e_counts ON b.id = e_counts.bug_id
             LEFT JOIN (
                 SELECT
                     bug_id,
                     MAX(created_at) AS max_step_at
                 FROM investigation_steps
                 GROUP BY bug_id
             ) s_counts ON b.id = s_counts.bug_id
             WHERE b.user_id = $1
             ORDER BY last_updated DESC;`,
            [req.user.id]
        );

        return res.status(200).json(result.rows);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/bugs/:id
 * Returns a single bug report owned by the user, with its hypotheses tree and evidence scores.
 */
router.get("/:id", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({
                message: "Invalid bug ID"
            });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({
                message: "Bug not found"
            });
        }

        // Retrieve hypotheses associated with this bug and their evidence score
        const hypResult = await pool.query(
            `SELECT
                h.id,
                h.bug_id,
                h.parent_id,
                h.template_id,
                h.title,
                h.hyp_status,
                h.created_at,
                t.domain,
                t.hyp_description,
                t.recommendation,
                COALESCE(
                    (SELECT SUM(CASE e.outcome WHEN 'SUPPORTS' THEN e.strength
                                               WHEN 'REFUTES'  THEN -e.strength
                                               ELSE 0 END)
                     FROM evidence e
                     WHERE e.hypothesis_id = h.id), 0
                )::INTEGER AS evidence_score
             FROM hypotheses h
             LEFT JOIN hypothesis_template t ON h.template_id = t.id
             WHERE h.bug_id = $1
             ORDER BY h.id;`,
            [bugId]
        );

        return res.status(200).json({
            ...bug,
            hypotheses: hypResult.rows
        });
    } catch (err) {
        return next(err);
    }
});

/**
 * PATCH /api/bugs/:id
 * Updates editable fields or status of a bug report owned by the user.
 */
router.patch("/:id", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({
                message: "Invalid bug ID"
            });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({
                message: "Bug not found"
            });
        }

        const updates = req.body ?? {};
        const fields = [];
        const values = [];
        let index = 1;

        if ("title" in updates) {
            if (typeof updates.title !== "string" || !updates.title.trim()) {
                return res.status(400).json({ message: "Title cannot be empty" });
            }
            fields.push(`title = $${index++}`);
            values.push(updates.title.trim());
        }

        if ("observed_behaviour" in updates) {
            if (typeof updates.observed_behaviour !== "string" || !updates.observed_behaviour.trim()) {
                return res.status(400).json({ message: "Observed behaviour cannot be empty" });
            }
            fields.push(`observed_behaviour = $${index++}`);
            values.push(updates.observed_behaviour.trim());
        }

        if ("expected_behaviour" in updates) {
            if (typeof updates.expected_behaviour !== "string" || !updates.expected_behaviour.trim()) {
                return res.status(400).json({ message: "Expected behaviour cannot be empty" });
            }
            fields.push(`expected_behaviour = $${index++}`);
            values.push(updates.expected_behaviour.trim());
        }

        if ("repro_steps" in updates) {
            if (typeof updates.repro_steps !== "string" || !updates.repro_steps.trim()) {
                return res.status(400).json({ message: "Reproduction steps cannot be empty" });
            }
            fields.push(`repro_steps = $${index++}`);
            values.push(updates.repro_steps.trim());
        }

        if ("environment" in updates) {
            fields.push(`environment = $${index++}`);
            values.push(updates.environment ? String(updates.environment).trim() : null);
        }

        if ("error_message" in updates) {
            fields.push(`error_message = $${index++}`);
            values.push(updates.error_message ? String(updates.error_message).trim() : null);
        }

        if ("error_code" in updates) {
            fields.push(`error_code = $${index++}`);
            values.push(updates.error_code ? String(updates.error_code).trim() : null);
        }

        if ("category" in updates) {
            if (!ALLOWED_CATEGORIES.includes(updates.category)) {
                return res.status(400).json({
                    message: `Category must be one of: ${ALLOWED_CATEGORIES.join(", ")}`
                });
            }
            fields.push(`category = $${index++}`);
            values.push(updates.category);
        }

        if ("bug_status" in updates) {
            if (!ALLOWED_STATUSES.includes(updates.bug_status)) {
                return res.status(400).json({
                    message: `Status must be one of: ${ALLOWED_STATUSES.join(", ")}`
                });
            }

            // Stage 5 rule: RESOLVED can only be set via the resolve transaction endpoint
            if (updates.bug_status === "RESOLVED") {
                return res.status(400).json({
                    message: "Bugs cannot be set to RESOLVED directly. Use the resolve endpoint to record root cause and resolution."
                });
            }

            // Status flow rule: CLOSED can only be set if the bug is currently RESOLVED
            if (updates.bug_status === "CLOSED" && bug.bug_status !== "RESOLVED") {
                return res.status(400).json({
                    message: "Bugs can only be CLOSED after being RESOLVED."
                });
            }

            fields.push(`bug_status = $${index++}`);
            values.push(updates.bug_status);
        }

        if (fields.length === 0) {
            return res.status(400).json({
                message: "No valid fields provided to update"
            });
        }

        values.push(bugId);
        values.push(req.user.id);

        const updateQuery = `
            UPDATE bugs
            SET ${fields.join(", ")}
            WHERE id = $${index++} AND user_id = $${index++}
            RETURNING *;
        `;

        const result = await pool.query(updateQuery, values);
        return res.status(200).json(result.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/bugs/:id/suggestions
 * Returns ranked hypothesis templates with explainable rule reasons.
 */
router.get("/:id/suggestions", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({ message: "Invalid bug ID" });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({ message: "Bug not found" });
        }

        // Fetch all rules, templates, and existing hypotheses for this bug
        const [rulesResult, templatesResult, existingHypothesesResult] = await Promise.all([
            pool.query(`SELECT id, template_id, match_field, match_value, match_type, weight FROM rules;`),
            pool.query(`SELECT id, parent_id, title, domain, hyp_description, recommendation FROM hypothesis_template;`),
            pool.query(`SELECT template_id, hyp_status FROM hypotheses WHERE bug_id = $1 AND template_id IS NOT NULL;`, [bugId])
        ]);

        const templateMap = new Map(templatesResult.rows.map(t => [t.id, t]));

        // Exclude templates already added as hypotheses for this bug
        const existingTemplateIds = new Set(existingHypothesesResult.rows.map(h => h.template_id));

        // Identify templates that have a REJECTED hypothesis on this bug
        const rejectedTemplateIds = new Set(
            existingHypothesesResult.rows
                .filter(h => h.hyp_status === "REJECTED")
                .map(h => h.template_id)
        );

        // Helper to check if any ancestor template is marked REJECTED
        function hasRejectedAncestor(templateId) {
            let current = templateMap.get(templateId);
            while (current && current.parent_id !== null) {
                if (rejectedTemplateIds.has(current.parent_id)) {
                    return true;
                }
                current = templateMap.get(current.parent_id);
            }
            return false;
        }

        const suggestions = matchRules(bug, rulesResult.rows, templatesResult.rows);

        // Filter out existing templates, rejected templates, and any template under a rejected ancestor
        const filteredSuggestions = suggestions.filter(s => {
            const tid = s.template.id;
            if (existingTemplateIds.has(tid)) return false;
            if (rejectedTemplateIds.has(tid)) return false;
            if (hasRejectedAncestor(tid)) return false;
            return true;
        });

        return res.status(200).json(filteredSuggestions);
    } catch (err) {
        return next(err);
    }
});

/**
 * POST /api/bugs/:id/hypotheses
 * Creates a hypothesis on a bug (from a template or custom title).
 */
router.post("/:id/hypotheses", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({ message: "Invalid bug ID" });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({ message: "Bug not found" });
        }

        const { template_id, title, parent_id } = req.body || {};

        let parentHypothesisId = null;
        if (parent_id !== undefined && parent_id !== null) {
            parentHypothesisId = parseInt(parent_id, 10);
            if (isNaN(parentHypothesisId)) {
                return res.status(400).json({ message: "Invalid parent_id" });
            }

            // Cross-bug parent integrity check (Section 6.3) and REJECTED branch closure (Section 8.2)
            const parentCheck = await pool.query(
                `SELECT id, hyp_status FROM hypotheses WHERE id = $1 AND bug_id = $2;`,
                [parentHypothesisId, bugId]
            );
            if (parentCheck.rows.length === 0) {
                return res.status(400).json({
                    message: "Parent hypothesis does not exist on this bug"
                });
            }
            if (parentCheck.rows[0].hyp_status === "REJECTED") {
                return res.status(400).json({
                    message: "Cannot add child hypotheses under a REJECTED hypothesis"
                });
            }
        }

        let hypothesisTitle = "";
        let templateIdToSet = null;

        if (template_id) {
            templateIdToSet = parseInt(template_id, 10);
            if (isNaN(templateIdToSet)) {
                return res.status(400).json({ message: "Invalid template_id" });
            }

            // Prevent duplicate hypothesis for the same (bug_id, template_id) (Section 8.1)
            const existingCheck = await pool.query(
                `SELECT id FROM hypotheses WHERE bug_id = $1 AND template_id = $2;`,
                [bugId, templateIdToSet]
            );
            if (existingCheck.rows.length > 0) {
                return res.status(409).json({
                    message: "This hypothesis template is already added to this bug"
                });
            }

            // Fetch template details and ancestor hierarchy
            const allTemplatesResult = await pool.query(
                `SELECT id, parent_id, title FROM hypothesis_template;`
            );
            const templateMap = new Map(allTemplatesResult.rows.map(t => [t.id, t]));
            const targetTemplate = templateMap.get(templateIdToSet);

            if (!targetTemplate) {
                return res.status(404).json({ message: "Hypothesis template not found" });
            }

            hypothesisTitle = targetTemplate.title;

            // Decision 1 & 6: When no parent_id is given, find-or-create each ancestor on this bug (root down)
            if (parentHypothesisId === null) {
                const ancestors = [];
                let currentT = targetTemplate;
                while (currentT && currentT.parent_id !== null) {
                    const parentT = templateMap.get(currentT.parent_id);
                    if (!parentT) break;
                    ancestors.push(parentT);
                    currentT = parentT;
                }
                ancestors.reverse(); // Order from root down to nearest ancestor

                // Check existing hypotheses on this bug
                const existingHypResult = await pool.query(
                    `SELECT id, template_id, parent_id, hyp_status, title
                     FROM hypotheses
                     WHERE bug_id = $1 AND template_id IS NOT NULL;`,
                    [bugId]
                );
                const existingByTemplateId = new Map(existingHypResult.rows.map(h => [h.template_id, h]));

                // If any existing ancestor on the chain is REJECTED, block creation entirely
                for (const ancestor of ancestors) {
                    const existingHyp = existingByTemplateId.get(ancestor.id);
                    if (existingHyp && existingHyp.hyp_status === "REJECTED") {
                        return res.status(400).json({
                            message: `Cannot add hypothesis under a REJECTED ancestor hypothesis: "${ancestor.title}"`
                        });
                    }
                }

                // Create missing ancestors and target hypothesis in one transaction
                const client = await pool.connect();
                try {
                    await client.query("BEGIN");

                    let currentParentId = null;

                    for (const ancestor of ancestors) {
                        let existingHyp = existingByTemplateId.get(ancestor.id);
                        if (!existingHyp) {
                            const insertAncestor = await client.query(
                                `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
                                 VALUES ($1, $2, $3, $4, 'OPEN')
                                 RETURNING *;`,
                                [bugId, currentParentId, ancestor.id, ancestor.title]
                            );
                            existingHyp = insertAncestor.rows[0];
                            existingByTemplateId.set(ancestor.id, existingHyp);
                        }
                        currentParentId = existingHyp.id;
                    }

                    // Attach new hypothesis under nearest ancestor
                    const insertTarget = await client.query(
                        `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
                         VALUES ($1, $2, $3, $4, 'OPEN')
                         RETURNING *;`,
                        [bugId, currentParentId, templateIdToSet, hypothesisTitle]
                    );

                    if (bug.bug_status === "REPORTED") {
                        await client.query(
                            `UPDATE bugs SET bug_status = 'INVESTIGATING' WHERE id = $1;`,
                            [bugId]
                        );
                    }

                    await client.query("COMMIT");
                    return res.status(201).json(insertTarget.rows[0]);
                } catch (txErr) {
                    await client.query("ROLLBACK");
                    // Unique index violation from concurrent request
                    if (txErr.code === "23505") {
                        return res.status(409).json({
                            message: "This hypothesis template is already added to this bug"
                        });
                    }
                    throw txErr;
                } finally {
                    client.release();
                }
            }
        } else if (title && typeof title === "string" && title.trim()) {
            hypothesisTitle = title.trim();
        } else {
            return res.status(400).json({
                message: "Either template_id or custom title is required"
            });
        }

        // An explicit parent_id was provided, or custom hypothesis (no template_id)
        let insertResult;
        try {
            insertResult = await pool.query(
                `INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
                 VALUES ($1, $2, $3, $4, 'OPEN')
                 RETURNING *;`,
                [bugId, parentHypothesisId, templateIdToSet, hypothesisTitle]
            );
        } catch (insertErr) {
            // Concurrent request beat us past the pre-check and hit unique_bug_template
            if (insertErr.code === "23505") {
                return res.status(409).json({
                    message: "This hypothesis template is already added to this bug"
                });
            }
            throw insertErr;
        }

        // Section 8.3: Bug status flow - set INVESTIGATING when the first hypothesis is added
        if (bug.bug_status === "REPORTED") {
            await pool.query(
                `UPDATE bugs SET bug_status = 'INVESTIGATING' WHERE id = $1;`,
                [bugId]
            );
        }

        return res.status(201).json(insertResult.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * POST /api/bugs/:id/steps
 * Records an investigation step taken during diagnosis.
 */
router.post("/:id/steps", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({ message: "Invalid bug ID" });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({ message: "Bug not found" });
        }

        const { action, hypothesis_id } = req.body || {};
        if (!action || typeof action !== "string" || !action.trim()) {
            return res.status(400).json({ message: "Action description is required" });
        }

        let hypId = null;
        if (hypothesis_id !== undefined && hypothesis_id !== null) {
            hypId = parseInt(hypothesis_id, 10);
            if (isNaN(hypId)) {
                return res.status(400).json({ message: "Invalid hypothesis_id" });
            }

            // Verify hypothesis belongs to this bug
            const hypCheck = await pool.query(
                `SELECT id FROM hypotheses WHERE id = $1 AND bug_id = $2;`,
                [hypId, bugId]
            );
            if (hypCheck.rows.length === 0) {
                return res.status(400).json({
                    message: "Specified hypothesis does not belong to this bug"
                });
            }
        }

        const stepResult = await pool.query(
            `INSERT INTO investigation_steps (bug_id, hypothesis_id, action)
             VALUES ($1, $2, $3)
             RETURNING *;`,
            [bugId, hypId, action.trim()]
        );

        return res.status(201).json(stepResult.rows[0]);
    } catch (err) {
        return next(err);
    }
});

/**
 * GET /api/bugs/:id/steps
 * Lists all investigation steps for this bug in chronological order.
 */
router.get("/:id/steps", async (req, res, next) => {
    try {
        const bugId = parseInt(req.params.id, 10);
        if (isNaN(bugId)) {
            return res.status(400).json({ message: "Invalid bug ID" });
        }

        const bug = await getAuthorizedBug(bugId, req.user.id);
        if (!bug) {
            return res.status(404).json({ message: "Bug not found" });
        }

        const steps = await pool.query(
            `SELECT s.id, s.bug_id, s.hypothesis_id, s.action, s.created_at, h.title AS hypothesis_title
             FROM investigation_steps s
             LEFT JOIN hypotheses h ON s.hypothesis_id = h.id
             WHERE s.bug_id = $1
             ORDER BY s.created_at ASC, s.id ASC;`,
            [bugId]
        );

        return res.status(200).json(steps.rows);
    } catch (err) {
        return next(err);
    }
});

export default router;
