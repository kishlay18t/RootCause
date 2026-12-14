/**
 * Rule Engine Service
 * Pure functions for rule matching and hypothesis template suggestions.
 * Fully explainable: every suggestion includes the exact rule(s) that matched.
 */

/**
 * Matches a bug report against rule definitions and ranks suggested hypothesis templates.
 *
 * @param {Object} bug - The bug record { category, error_code, error_message, ... }
 * @param {Array<Object>} rules - Rule records from the rules table
 * @param {Array<Object>} templates - Template records from hypothesis_template table
 * @returns {Array<Object>} Ranked suggestions: [{ template, score, reasons }]
 */
export function matchRules(bug, rules = [], templates = []) {
    const scores = {};
    const matchedReasons = {};

    for (const rule of rules) {
        const rawValue = bug[rule.match_field];
        if (rawValue === null || rawValue === undefined || String(rawValue).trim() === "") {
            // Optional/missing fields simply do not match
            continue;
        }

        const bugValue = String(rawValue).trim().toLowerCase();
        const ruleValue = String(rule.match_value).trim().toLowerCase();

        let isMatch = false;
        if (rule.match_type === "EQUALS") {
            isMatch = bugValue === ruleValue;
        } else if (rule.match_type === "CONTAINS") {
            isMatch = bugValue.includes(ruleValue);
        }

        if (isMatch) {
            const tid = rule.template_id;
            scores[tid] = (scores[tid] || 0) + rule.weight;
            if (!matchedReasons[tid]) {
                matchedReasons[tid] = [];
            }
            matchedReasons[tid].push({
                rule_id: rule.id,
                match_field: rule.match_field,
                match_value: rule.match_value,
                match_type: rule.match_type,
                weight: rule.weight
            });
        }
    }

    const templateMap = new Map(templates.map(t => [t.id, t]));
    const matchedTemplateIds = Object.keys(scores);

    // If no rules matched, return the 7 root templates unranked as starting points
    if (matchedTemplateIds.length === 0) {
        const rootTemplates = templates.filter(t => t.parent_id === null);
        return rootTemplates.map(t => ({
            template: t,
            score: 0,
            reasons: [{
                match_field: "category",
                match_value: "Default root fallback",
                match_type: "FALLBACK",
                weight: 0
            }]
        }));
    }

    // Sort template IDs descending by cumulative score
    matchedTemplateIds.sort((a, b) => scores[b] - scores[a]);

    return matchedTemplateIds.map(id => {
        const templateId = parseInt(id, 10);
        return {
            template: templateMap.get(templateId) || { id: templateId },
            score: scores[id],
            reasons: matchedReasons[id]
        };
    });
}
