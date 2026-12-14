-- seed_demo.sql : Repeatable sample investigation and demo user seed
-- Run via: npm run seed:demo
-- -----------------------------------------------------------------

BEGIN;

-- 1. Remove existing demo user (CASCADE removes sample bugs, hypotheses, evidence, notes)
DELETE FROM users WHERE username = 'demo';

-- 2. Create demo user
INSERT INTO users (username, email, password_hash)
VALUES ('demo', 'demo@rootcause.local', '$2a$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy');

-- 3. Create Sample Bug
INSERT INTO bugs (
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
SELECT
    id,
    'Saving a new order fails',
    'clicking Save on the new order form shows an error and no order is created.',
    'the order is saved and appears in the orders list.',
    'open the new order form, choose customer "Asha Rao", click Save.',
    'Node 20, Express 5, PostgreSQL 16',
    'insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"',
    '23503',
    'Database',
    'INVESTIGATING'
FROM users WHERE username = 'demo';

-- 4. Insert Root Hypothesis: Database issue. It is the broad, untested
-- starting point; the four specific ideas below count as tested.
INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
SELECT b.id, NULL, t.id, t.title, 'OPEN'
FROM bugs b
CROSS JOIN hypothesis_template t
WHERE b.title = 'Saving a new order fails' AND t.title = 'Database issue';

-- 5. Insert Level 2 Hypotheses: Constraint violation and Connection failure under Database issue
INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
SELECT b.id, h.id, t.id, t.title, 'SUPPORTED'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Database issue'
CROSS JOIN hypothesis_template t
WHERE b.title = 'Saving a new order fails' AND t.title = 'Constraint violation';

INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
SELECT b.id, h.id, t.id, t.title, 'REJECTED'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Database issue'
CROSS JOIN hypothesis_template t
WHERE b.title = 'Saving a new order fails' AND t.title = 'Connection failure';

-- 6. Insert Level 3 Hypotheses: Foreign key violation and Unique violation under Constraint violation
INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
SELECT b.id, h.id, t.id, t.title, 'SUPPORTED'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Constraint violation'
CROSS JOIN hypothesis_template t
WHERE b.title = 'Saving a new order fails' AND t.title = 'Foreign key violation';

INSERT INTO hypotheses (bug_id, parent_id, template_id, title, hyp_status)
SELECT b.id, h.id, t.id, t.title, 'REJECTED'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Constraint violation'
CROSS JOIN hypothesis_template t
WHERE b.title = 'Saving a new order fails' AND t.title = 'Unique violation';

-- 7. Insert Evidence
INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
SELECT h.id, 'TEST', 'The form sends customer_id 0 and no customer with id 0 exists', 'SUPPORTS', 3
FROM hypotheses h
JOIN bugs b ON h.bug_id = b.id
WHERE b.title = 'Saving a new order fails' AND h.title = 'Foreign key violation';

INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
SELECT h.id, 'OBSERVATION', 'The error text says foreign key, not unique', 'REFUTES', 3
FROM hypotheses h
JOIN bugs b ON h.bug_id = b.id
WHERE b.title = 'Saving a new order fails' AND h.title = 'Unique violation';

INSERT INTO evidence (hypothesis_id, kind, description, outcome, strength)
SELECT h.id, 'TEST', 'Other queries in the same request succeed', 'REFUTES', 3
FROM hypotheses h
JOIN bugs b ON h.bug_id = b.id
WHERE b.title = 'Saving a new order fails' AND h.title = 'Connection failure';

-- 8. Insert Activity Notes (investigation_steps) in chronological order
INSERT INTO investigation_steps (bug_id, hypothesis_id, action, created_at)
SELECT b.id, NULL, 'Started investigation: reproduced foreign key constraint error 23503 when submitting customer Asha Rao on new order form.', NOW() - INTERVAL '45 minutes'
FROM bugs b WHERE b.title = 'Saving a new order fails';

INSERT INTO investigation_steps (bug_id, hypothesis_id, action, created_at)
SELECT b.id, h.id, 'Tested PostgreSQL query execution: verified connection is active and ruled out unique constraint conflict.', NOW() - INTERVAL '30 minutes'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Database issue'
WHERE b.title = 'Saving a new order fails';

INSERT INTO investigation_steps (bug_id, hypothesis_id, action, created_at)
SELECT b.id, h.id, 'Inspected submitted payload: customer_id is passed as 0, which does not exist in customers table.', NOW() - INTERVAL '15 minutes'
FROM bugs b
JOIN hypotheses h ON h.bug_id = b.id AND h.title = 'Foreign key violation'
WHERE b.title = 'Saving a new order fails';

COMMIT;
