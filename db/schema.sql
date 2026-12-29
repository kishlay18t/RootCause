DROP TABLE IF EXISTS evidence;
DROP TABLE IF EXISTS rules;
DROP TABLE IF EXISTS hypotheses;
DROP TABLE IF EXISTS bugs;
DROP TABLE IF EXISTS project_membership;
DROP TABLE IF EXISTS hypothesis_template;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS users;

-- create table users
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'USER' 
        CHECK (role IN ('USER', 'ADMIN')) 
);

-- create table projects 
CREATE TABLE projects (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT
);

-- create table project_membership
CREATE TABLE project_membership(
    project_id INTEGER REFERENCES projects(id)
        ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id)
        ON DELETE CASCADE,
    PRIMARY KEY (project_id, user_id) 
);

-- create table bugs
CREATE TABLE bugs (
    id SERIAL PRIMARY KEY,
    user_id INTEGER
        REFERENCES users(id)
        ON DELETE SET NULL,
    project_id INTEGER 
        REFERENCES projects(id)
        ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    category TEXT,
    error_code TEXT,
    error_message TEXT,
    documentation_note TEXT,
    status TEXT NOT NULL DEFAULT 'INVESTIGATING' 
        CHECK (status IN ('INVESTIGATING', 'RESOLVED', 'INCONCLUSIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id, user_id) 
        REFERENCES project_membership(project_id, user_id)
        ON DELETE SET NULL
);

--create table hypothesis_template
CREATE TABLE hypothesis_template (
    id SERIAL PRIMARY KEY,
    parent_id INTEGER 
        REFERENCES hypothesis_template(id)
        ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    investigation_strategy TEXT NOT NULL
);

--  create table rules
CREATE TABLE rules (
    id SERIAL PRIMARY KEY,
    template_id INTEGER NOT NULL 
    REFERENCES hypothesis_template(id)
    ON DELETE CASCADE,
    match_field TEXT NOT NULL 
        CHECK (match_field IN ('CATEGORY', 'ERROR_CODE', 'ERROR_MESSAGE')),
    match_type TEXT NOT NULL 
        CHECK (match_type IN ('EQUALS', 'CONTAINS', 'STARTS_WITH')),
    match_value TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score > 0),
    UNIQUE ( template_id, match_field, match_type, match_value )
);

-- create table hypotheses
CREATE TABLE hypotheses (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    bug_id INTEGER NOT NULL 
        REFERENCES bugs(id)
        ON DELETE CASCADE,
    template_id INTEGER 
        REFERENCES hypothesis_template(id)
        ON DELETE SET NULL,
    parent_id INTEGER 
        REFERENCES hypotheses(id)
        ON DELETE SET NULL,
    status TEXT NOT NULL 
        CHECK (status IN ('INVESTIGATING', 'SUPPORTED', 'REJECTED', 'INCONCLUSIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- create table evidence 
CREATE TABLE evidence (
    id SERIAL PRIMARY KEY,
    hypothesis_id INTEGER NOT NULL 
        REFERENCES hypotheses(id)
        ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'LOG' 
        CHECK (kind IN ('TEST', 'LOG', 'OBSERVATION')),
    title TEXT NOT NULL,
    description TEXT,
    outcome TEXT NOT NULL DEFAULT 'NEUTRAL' 
        CHECK (outcome IN ('SUPPORTS', 'REFUTES', 'NEUTRAL')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- all hypotheses related to a bug
CREATE INDEX idx_hypotheses_bug_id
ON hypotheses(bug_id);

-- all child hypotheses related to their parent hypothesis
CREATE INDEX idx_hypotheses_parent_id
ON hypotheses(parent_id);

-- all evidence related to a particular hypothesis
CREATE idx_evidence_hypothesis_id
ON evidence(hypothesis_id);

