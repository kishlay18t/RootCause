# Coding Sessions Changelog

This document tracks all changes, architecture updates, and verification results across each coding session on the RootCause project.

---

## Session 1: Backend Foundation, Authentication, Bug Management, and Hypothesis Engine
**Date**: October 24–25, 2026  
**Status**: Stages 1, 2, and 3 Complete & Verified  

### 1. Configuration & Dependency Management
- **Environment (`.env`)**: Standardized environment variables from YAML-style `KEY: "value"` to canonical `KEY=value` format; added `JWT_SECRET` and `PORT`.
- **Package Configuration (`package.json`)**:
  - Updated `"main"` entry from `index.js` to `server.js`.
  - Added npm scripts: `"start": "node server.js"` and `"dev": "node --watch server.js"`.
  - Installed `jsonwebtoken` for stateless auth token generation and verification.

### 2. Application Architecture Refactor
- **`app.js` vs `server.js` Split**:
  - Created [app.js](file:///e:/rootcause%20-%20vibecoded/app.js) to configure the Express 5 application, register JSON parsing, mount API routes, and attach the central error handler without calling `app.listen()`. This enables automated testing via Supertest and custom test runners.
  - Refactored [server.js](file:///e:/rootcause%20-%20vibecoded/server.js) to import `app.js`, read `PORT` from environment, and handle network listening.
- **Centralized Error Handling ([middleware/errorHandler.js](file:///e:/rootcause%20-%20vibecoded/middleware/errorHandler.js))**:
  - Catches unhandled errors or rejected async promises from Express 5 handlers.
  - Standardizes error responses as `{ "message": "..." }` and hides internal stack traces in client responses.

### 3. Stage 1: Authentication & User Profile
- **Fixed Defects in [routes/auth.js](file:///e:/rootcause%20-%20vibecoded/routes/auth.js)**:
  - Removed `JSON.parse(req.body)` calls which caused 500 crashes with `express.json()`.
  - Added `await` to `bcrypt.hash(password, 12)` to store real bcrypt hashes rather than unresolved Promise objects.
  - Added `await` to `bcrypt.compare` to prevent unauthorized logins.
  - Added explicit `return` statements on all early response branches.
  - Replaced buggy `result.rows === null` with `result.rows.length === 0`.
  - Separated registration validation from login validation (login no longer requires email).
  - Standardized failed login response message (`"Invalid username or password"`) for both unknown users and incorrect passwords to prevent user enumeration attacks.
  - Handled PostgreSQL error code `23505` to return HTTP `409` on duplicate username/email.
  - Configured JWT generation (`jwt.sign`) on successful login with a 1-hour expiration and HTTP `200` response.
- **Authentication Middleware ([middleware/auth.js](file:///e:/rootcause%20-%20vibecoded/middleware/auth.js))**:
  - Reads `Authorization: Bearer <token>`, verifies signature via `jwt.verify`, and populates `req.user = { id }`.
- **Profile Route**: Added `GET /api/auth/me` to fetch the authenticated user profile.
- **Template Route Enhancement ([routes/templates.js](file:///e:/rootcause%20-%20vibecoded/routes/templates.js))**:
  - Extracted `/api/templates` into its own modular router.
  - Included `id` and `parent_id` in response payloads to support Cytoscape.js tree rendering.
  - Added `GET /api/templates/:id/children` endpoint.
- **Verification**: Created [tests/verify_auth.js](file:///e:/rootcause%20-%20vibecoded/tests/verify_auth.js) covering registration validation, 201 creation, 409 duplicates, 401 login rejections, JWT token issuance, and protected `/me` access. All tests passed.

### 4. Stage 2: Bug Management
- **Routes Implemented in [routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js)**:
  - Enforced authentication on all bug endpoints via `router.use(authenticate)`.
  - `POST /api/bugs`: Creates a bug report tied strictly to `req.user.id` with default status `REPORTED`. Enforces non-empty strings and validates `category` against the 8 allowed domain categories.
  - `GET /api/bugs`: Lists only the caller's bugs ordered by creation date descending.
  - `GET /api/bugs/:id`: Returns bug details along with its associated hypothesis tree. Returns `404` if the bug is not owned by the caller (data isolation).
  - `PATCH /api/bugs/:id`: Updates allowed report fields and status (`REPORTED`, `INVESTIGATING`, `RESOLVED`, `CLOSED`) with parameterized queries.
- **Verification**: Created [tests/verify_bugs.js](file:///e:/rootcause%20-%20vibecoded/tests/verify_bugs.js) testing data isolation between User A and User B, validation rules, and patch flows. All tests passed.

### 5. Stage 3: Hypothesis Engine & Evidence
- **Database Schema Expansion ([db/schema.sql](file:///e:/rootcause%20-%20vibecoded/db/schema.sql))**:
  - Added `evidence` table (`id`, `hypothesis_id`, `kind`, `description`, `outcome`, `strength`, `created_at`).
  - Added `investigation_steps` table (`id`, `bug_id`, `hypothesis_id`, `action`, `created_at`).
  - Added `cases` table (`id`, `bug_id`, `root_cause_hypothesis_id`, `domain`, `closed_at`).
  - Added `resolutions` table (`id`, `case_id`, `fix_description`, `fix_code`, `faulty_component`).
  - Created `hypothesis_outcomes` view calculating proposal, supported, rejected, and confirmed statistics.
  - Applied schema rebuild and confirmed 46 templates and 37 rules remain intact.
- **Rule Engine ([services/ruleEngine.js](file:///e:/rootcause%20-%20vibecoded/services/ruleEngine.js))**:
  - Implemented pure function `matchRules(bug, rules, templates)`.
  - Evaluates `EQUALS` and `CONTAINS` rules against `error_code`, `category`, and `error_message`.
  - Accumulates rule weights and returns ranked templates with explainable reasons.
  - Returns 7 unranked root categories as default fallbacks when no rules match.
- **Suggestions & Hypotheses Routes**:
  - Added `GET /api/bugs/:id/suggestions` in [routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js) to return explainable recommendations, filtering out templates already added to the bug.
  - Added `POST /api/bugs/:id/hypotheses`: Accepts template or custom hypotheses, validates that `parent_id` belongs to the same bug (cross-bug integrity), prevents duplicate `(bug_id, template_id)` pairs, and auto-transitions bug status from `REPORTED` to `INVESTIGATING`.
  - Added `POST /api/bugs/:id/steps` and `GET /api/bugs/:id/steps` for logging diagnostic actions.
- **Evidence Management ([routes/hypotheses.js](file:///e:/rootcause%20-%20vibecoded/routes/hypotheses.js))**:
  - `POST /api/hypotheses/:id/evidence`: Adds evidence items (`TEST`, `OBSERVATION`, `LOG`) with outcome (`SUPPORTS`, `REFUTES`, `NEUTRAL`) and strength (1–3).
  - `GET /api/hypotheses/:id/evidence`: Retrieves evidence items and computes net score (`SUM(SUPPORTS - REFUTES)`).
  - `PATCH /api/hypotheses/:id`: Updates status (`OPEN`, `SUPPORTED`, `REJECTED`, `INCONCLUSIVE`, `CONFIRMED`).
  - `GET /api/hypotheses/:id/branching`: Retrieves child templates under a supported hypothesis not yet added to the bug.
- **Verification**: Created [tests/verify_hypotheses.js](file:///e:/rootcause%20-%20vibecoded/tests/verify_hypotheses.js) verifying rule suggestion ranking, hypothesis creation, bug status transition, evidence score calculation, and status updates. All tests passed.

---

## Session 2: Audit Remediation, State Guardrails, and Jest + Supertest Migration
**Date**: October 27, 2026  
**Status**: All 8 Audit Points Resolved & 36/36 Tests Passing  

### 1. Database Schema Hardening
- **Partial Unique Index ([db/schema.sql](file:///e:/rootcause%20-%20vibecoded/db/schema.sql))**:
  - Added `CREATE UNIQUE INDEX unique_bug_template ON hypotheses (bug_id, template_id) WHERE template_id IS NOT NULL;`.
  - Applied the index to both active and test databases to guarantee at the database level that no template can be attached to the same bug multiple times, while allowing unlimited custom hypotheses (`template_id IS NULL`).

### 2. Status & Branching Guardrails
- **Bug Status Transitions ([routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js))**:
  - Blocked setting `bug_status: "RESOLVED"` directly via `PATCH /api/bugs/:id` (returns 400); reserved strictly for the atomic resolution transaction endpoint in Stage 5.
  - Enforced that `bug_status: "CLOSED"` can only be set if the bug is currently in `RESOLVED` status (returns 400 otherwise).
- **Rejected Branch Closure ([routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js), [routes/hypotheses.js](file:///e:/rootcause%20-%20vibecoded/routes/hypotheses.js))**:
  - Updated parent check in `POST /api/bugs/:id/hypotheses` to verify parent's `hyp_status`. If `REJECTED`, the request is rejected with HTTP 400 (`"Cannot add child hypotheses under a REJECTED hypothesis"`).
  - Updated `GET /api/hypotheses/:id/branching` to return empty array `[]` when the hypothesis is `REJECTED`.

### 3. Step & Evidence Integrity
- **Step Hypothesis Integrity**: Tested and verified that providing a `hypothesis_id` belonging to a different bug in `POST /api/bugs/:id/steps` is rejected with HTTP 400 (`"Specified hypothesis does not belong to this bug"`).
- **Strength-Weighted Evidence Score**: Verified that `GET /api/hypotheses/:id/evidence` and `GET /api/bugs/:id` properly sum `SUPPORTS` as `+strength`, `REFUTES` as `-strength`, and `NEUTRAL` as `0`.

### 4. Separate Test Database & Jest Migration
- **Test Database Setup ([tests/setup_test_db.js](file:///e:/rootcause%20-%20vibecoded/tests/setup_test_db.js))**:
  - Provisioned a dedicated `rootcause_test` PostgreSQL database initialized with `schema.sql`, `seed.sql`, and `seed_rules.sql`.
  - Updated [db.js](file:///e:/rootcause%20-%20vibecoded/db.js) to automatically select `rootcause_test` when `NODE_ENV === "test"`, preventing test runs from touching development data.
- **Jest + Supertest Suite**:
  - Installed `jest` and `supertest` as devDependencies.
  - Configured [jest.config.js](file:///e:/rootcause%20-%20vibecoded/jest.config.js) and [package.json](file:///e:/rootcause%20-%20vibecoded/package.json) with `--experimental-vm-modules` for ES module compatibility.
  - Converted all tests into 3 comprehensive test suites:
    - [tests/auth.test.js](file:///e:/rootcause%20-%20vibecoded/tests/auth.test.js): 11 tests covering registration, login, error messaging, JWT verification, and template endpoints.
    - [tests/bugs.test.js](file:///e:/rootcause%20-%20vibecoded/tests/bugs.test.js): 12 tests covering data isolation, status transition rules, and two-user authorization audits on every bug endpoint (`GET`, `PATCH`, `suggestions`, `hypotheses`, `steps`).
    - [tests/hypotheses.test.js](file:///e:/rootcause%20-%20vibecoded/tests/hypotheses.test.js): 13 tests covering rule suggestions, partial unique index, cross-bug parent rejection, REJECTED branch closure, cross-user authorization audits on all hypothesis endpoints, step validation, and evidence scoring.
- **Database Pool Lifecycle & Test Reliability**:
  - Identified root cause of cross-suite test failures (where `auth.test.js` calling `pool.end()` in `afterAll` closed the shared pool singleton prematurely, causing subsequent suites to fail with `Cannot use a pool after calling end on the pool` and hit socket timeouts of ~21s).
  - Configured `idleTimeoutMillis: 1000` in [db.js](file:///e:/rootcause%20-%20vibecoded/db.js) so idle connections recycle cleanly.
  - Removed per-file `pool.end()` calls so test suites running sequentially in-band share the pool gracefully.
  - Updated [package.json](file:///e:/rootcause%20-%20vibecoded/package.json) to use `--runInBand --forceExit` ensuring tests execute in under 4 seconds without socket hangs.
  - Replaced hardcoded `template_id: 30` in [tests/hypotheses.test.js](file:///e:/rootcause%20-%20vibecoded/tests/hypotheses.test.js) with dynamic `top.template.id` from the suggestions endpoint.
  - Result: 36 of 36 tests passing cleanly in ~3.8 seconds.

---

## Verification Test Summary
Run all test suites via:
```powershell
npm test
```
- `tests/auth.test.js`: 11 / 11 tests passed.
- `tests/bugs.test.js`: 12 / 12 tests passed.
- `tests/hypotheses.test.js`: 13 / 13 tests passed.
- Total: 36 passed, 0 failed.

---

## Session 3: Ancestor Chain, State Guards, and Test Hardening
**Date**: October 28, 2026
**Status**: All Session 3 Items Complete — 41/41 Tests Passing

### 1. Ancestor Chain Auto-Creation (Decision 6)
- **Behaviour ([routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js))**:
  - When `POST /api/bugs/:id/hypotheses` receives a `template_id` with no `parent_id`, the route walks the template's ancestor chain root-down and calls `find-or-create` for each ancestor on that bug in a single transaction.
  - Each auto-created ancestor gets `hyp_status = 'OPEN'`, `template_id` set, and `title` copied from the template row.
  - The target hypothesis is attached under the nearest created/found ancestor.
  - If any existing ancestor hypothesis on the chain is `REJECTED`, the entire operation returns `400` and creates nothing.
  - An explicit `parent_id` skips the ancestor chain entirely and attaches directly to the given parent (validated for same-bug membership and non-REJECTED status).
- **Suggestions Filtering ([routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js))**:
  - `GET /api/bugs/:id/suggestions` already filters out templates whose ancestor on the bug's hypothesis tree is `REJECTED` via `hasRejectedAncestor()`.
- **Tests ([tests/hypotheses.test.js](file:///e:/rootcause%20-%20vibecoded/tests/hypotheses.test.js))** — `describe("Ancestor Chain (Decision 6)")`:
  - `deep leaf creates the ancestor chain root down`: adding `Foreign key violation` (depth 3) with no `parent_id` results in 3 hypotheses — `Database issue → Constraint violation → Foreign key violation` — all `OPEN`.
  - `a second leaf under the same parent reuses the existing ancestor chain`: adding `Unique violation` reuses both existing ancestors; tree grows to 4 nodes, not 5.
  - `a REJECTED ancestor blocks creation`: patching `Constraint violation` to `REJECTED`, then attempting to add `Not-null violation`, returns `400` and leaves the tree unchanged at 4 nodes; the template is absent from suggestions.
  - `an explicit parent_id is respected without auto-creating ancestor chain`: adding a template with `parent_id` pointing to a custom hypothesis skips ancestor logic and attaches directly.

### 2. CONFIRMED Guard on PATCH /api/hypotheses/:id
- **Guard ([routes/hypotheses.js](file:///e:/rootcause%20-%20vibecoded/routes/hypotheses.js))**: `PATCH /api/hypotheses/:id` rejects `hyp_status: "CONFIRMED"` with `400` and message `"Hypotheses cannot be set to CONFIRMED directly. Use the resolve endpoint to confirm the root cause."`. `CONFIRMED` is reserved exclusively for the Stage 5 atomic resolve transaction.
- **Test**: `"should reject setting CONFIRMED directly via PATCH /api/hypotheses/:id (400)"` passes.

### 3. Hard Database Guard
- **`setup_test_db.js` ([tests/setup_test_db.js](file:///e:/rootcause%20-%20vibecoded/tests/setup_test_db.js))**: Throws `Error` at startup if `process.env.TEST_DB_NAME` resolves to anything other than `"rootcause_test"`.
- **`jest.setup.js` ([tests/jest.setup.js](file:///e:/rootcause%20-%20vibecoded/tests/jest.setup.js))**: Identical guard runs as a `setupFiles` entry before any test suite, ensuring the entire Jest run is blocked if the wrong DB name is configured.
- **`db.js` selects database**: When `NODE_ENV === "test"`, `db.js` connects to `rootcause_test`; otherwise to `rootcause_db` from `.env`.

### 4. Removed `--forceExit`
- `package.json` test script runs `--runInBand` without `--forceExit`.
- A global Jest teardown in [`tests/jest.teardown.js`](file:///e:/rootcause%20-%20vibecoded/tests/jest.teardown.js) calls `pool.end()` exactly once after all suites complete, allowing Jest to exit cleanly.
- Individual test files do not call `pool.end()`.

### Verification Test Summary
- `tests/auth.test.js`: 11 / 11 tests passed.
- `tests/bugs.test.js`: 12 / 12 tests passed.
- `tests/hypotheses.test.js`: 18 / 18 tests passed (5 new ancestor chain + CONFIRMED guard tests added).
- **Total: 41 passed, 0 failed in ~4.2 s.**

---

## Session 6: Phase 3 Investigation Workspace
**Date**: October 28, 2026  
**Status**: Implemented — 46/46 tests passing

### Workspace and tree
- Rebuilt [public/investigate.html](file:///e:/rootcause%20-%20vibecoded/public/investigate.html) as a light, laptop-oriented investigation workspace with the shared header, case strip, four-segment stage line, per-bug next-step banner, and two-column tree/detail layout.
- Added [public/css/investigate.css](file:///e:/rootcause%20-%20vibecoded/public/css/investigate.css) for the workspace shell, light status tints, compact legend, labelled Cytoscape controls, and laptop-safe internal scrolling.
- Restyled Cytoscape nodes with readable dark text, status text, light tints, gold only for confirmed root causes, selected-node outline, and arrow-free orthogonal edges.
- Added an accessible Tree / Outline switcher. The nested outline supports keyboard selection and Arrow Up/Down navigation; the selection is remembered in `localStorage`.

### Guidance and feedback
- Added a five-step first-visit workspace tour with Back, Next, Skip, Escape handling, and a restart button in the case strip.
- Added an auto-dismissing, screen-reader announced workspace toast for evidence saves.
- Added per-idea evidence-description drafts in `localStorage`, restored when the evidence dialog reopens and cleared after a successful save.
- Updated Evidence and Suggestions copy to use plain-language vocabulary and explain rule matches instead of exposing object text.
- Updated the shared help drawer to return focus to its opener and trap Tab/Shift+Tab focus while open.

### Demo and regression coverage
- Corrected the demo sample so its broad root remains `OPEN`; dashboard counts now show the required **4 of 5 tested**.
- Added `POST /api/auth/demo/reset`, gated by `DEMO_ENABLED=true`, to recreate only the demo sample from the browser.
- Added the sample-mode banner with Reset sample and Create your own account actions.
- Added tests for demo dashboard counts and the reset endpoint.

### Verification
- `npm test`: **46 passed, 0 failed**.

---

## Planned for Next Session
- **Stage 4: Tree UI**:
  - Frontend static assets in `public/` (vanilla HTML/CSS/JS).
  - Cytoscape.js interactive hypothesis tree with status color-coding and evidence progress indicators.
  - Side panel for evidence entry, suggested templates, and investigation steps.
- **Stage 5: CaseVault & Resolution**:
  - Atomic case resolution transaction (`POST /api/bugs/:id/resolve`): sets bug to `RESOLVED`, marks the chosen hypothesis as `CONFIRMED`, and writes a `cases` + `resolutions` row.
  - CaseVault search and similar-case matching (`services/similarity.js`).
  - Hypothesis promotion from custom title to reusable template.

---

## Session 4: Pre-Flight Hardening Before Stage 4
**Date**: October 28, 2026
**Status**: Complete — 42/42 Tests Passing

### 1. Live Database Guard (`SELECT current_database()`)
- **[tests/setup_test_db.js](file:///e:/rootcause%20-%20vibecoded/tests/setup_test_db.js)**: Replaced the name-based string check (`process.env.TEST_DB_NAME`) with a live `SELECT current_database()` query on the `testClient` connection before any DDL is executed. Throws if the result is not exactly `"rootcause_test"`.
- **[tests/jest.setup.js](file:///e:/rootcause%20-%20vibecoded/tests/jest.setup.js)**: Converted from a `setupFiles` script to a proper Jest `globalSetup` module. Opens an independent client to `rootcause_test`, runs `SELECT current_database()`, and throws if the result differs. Also calls `setupTestDb()` to reset schema before each test run.
- **[jest.config.js](file:///e:/rootcause%20-%20vibecoded/jest.config.js)**: Added `globalSetup: "./tests/jest.setup.js"`. Kept `setupFiles: ["./tests/jest.env.js"]` (a separate tiny file that sets `NODE_ENV=test` in each Jest worker process, since `globalSetup` runs in its own context and cannot write into worker env vars).

### 2. `.env` Confirmed Correct
- `DB_NAME=rootcause_vibe`, `PORT=3001` — already correct; no changes needed.
- `db.js` connects to `rootcause_vibe` in dev and `rootcause_test` in test via `NODE_ENV` check.

### 3. `idleTimeoutMillis` Already Test-Only
- `db.js` line 26: `...(isTest ? { idleTimeoutMillis: 500 } : {})` — already scoped to test env; confirmed, no change required.

### 4. Concurrent-Request 409 Guard (error code 23505)
- **[routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js)**: Added `catch (txErr)` branch in the ancestor-chain transaction and a `try/catch` around the non-transaction INSERT. Both catch PG error code `23505` (unique_violation from `unique_bug_template` index) and return `409` with `"This hypothesis template is already added to this bug"` instead of letting it propagate as a 500.
- **Test added** (`hypotheses.test.js`): `"should return 409 (not 500) when unique_bug_template index fires on concurrent insert"` — inserts a duplicate directly via `pool.query` (bypassing the application pre-check), then fires the route and asserts 409. Uses `bugOther_id` which has an unsaturated template space.

### Verification Test Summary
- `tests/auth.test.js`: 11 / 11 passed.
- `tests/bugs.test.js`: 12 / 12 passed.
- `tests/hypotheses.test.js`: 19 / 19 passed.
- **Total: 42 passed, 0 failed in ~4.2 s.**

---

## Session 4: Stage 4 Frontend Implementation (Vanilla HTML/CSS/JS + Cytoscape.js)
**Date**: October 28, 2026
**Status**: Implemented & Dev Server Running on Port 3001

### 1. Static Asset Serving
- **[app.js](file:///e:/rootcause%20-%20vibecoded/app.js)**: Configured Express to serve the `public/` directory via `express.static(path.join(__dirname, "public"))` ahead of API routes.

### 2. Design System & Shared API Client
- **[public/style.css](file:///e:/rootcause%20-%20vibecoded/public/style.css)**: Implemented a dark theme design system using CSS custom properties (GitHub-inspired palette, Inter typography via Google Fonts, custom scrollbars, badges, alert boxes, cards, modal overlays, skeleton loaders, and Cytoscape overlay styling).
- **[public/js/api.js](file:///e:/rootcause%20-%20vibecoded/public/js/api.js)**: Centralized HTTP client module supporting Bearer token authorization, automatic 401 redirection to `/index.html`, helper functions (`apiGet`, `apiPost`, `apiPatch`), date formatting, and status badge generator (`statusBadge`).

### 3. Auth Views
- **[public/index.html](file:///e:/rootcause%20-%20vibecoded/public/index.html)**: Clean login page storing JWT and user details in `localStorage` under `rc_token` and `rc_user`, with redirect to `/bugs.html` on successful sign-in.
- **[public/register.html](file:///e:/rootcause%20-%20vibecoded/public/register.html)**: Registration view with client-side password length validation and auto-login redirection.

### 4. Bugs Dashboard
- **[public/bugs.html](file:///e:/rootcause%20-%20vibecoded/public/bugs.html)**: Interactive dashboard listing user's reported bugs with status filters, search, skeleton loading state, and a "New Bug Report" modal capturing category, error code, observed/expected behaviour, reproduction steps, and environment.

### 5. Hypothesis Investigation & Visual Tree
- **[public/investigate.html](file:///e:/rootcause%20-%20vibecoded/public/investigate.html)**: Full diagnostic workspace featuring:
  - **Cytoscape.js canvas**: Pinned to version **3.30.4** with Subresource Integrity (SRI) hash (`sha512-hfef...`).
  - **Tree Visualization**: `breadthfirst` directed layout, status-colored nodes (`OPEN`: blue, `SUPPORTED`: green, `REJECTED`: red, `INCONCLUSIVE`: yellow, `CONFIRMED`: purple), interactive pan/zoom controls, and status legend.
  - **Side Panel (4 Tabs)**:
    1. **Detail Tab**: Selected hypothesis metadata, description, recommendation, and status changer (`OPEN`, `SUPPORTED`, `REJECTED`, `INCONCLUSIVE`).
    2. **Evidence Tab**: Net evidence strength score bar, list of recorded evidence (tests, logs, observations), and an "Add Evidence" modal.
    3. **Steps Tab**: Chronological diagnostic timeline with inline step logging and optional hypothesis linkage.
    4. **Suggestions Tab**: Live rule-engine recommendation chips displaying match score and rule explanations, with one-click hypothesis addition.
  - **Add Hypothesis Modal**: Allows attaching either curated domain templates (from `/api/templates`) or custom hypotheses with ancestor chaining.

### 6. Fix for Investigation Page Blank State
- **Root Cause**: The Subresource Integrity (SRI) hash on the Cytoscape CDN `<script>` tag was mismatched, causing the browser to block `cytoscape.min.js`. When `renderGraph()` was called, `cytoscape is not defined` was thrown, halting `loadSuggestions()` and overwriting the bug title with "Error loading bug".
- **Fix**:
  - Downloaded Cytoscape 3.30.4 directly to [public/js/cytoscape.min.js](file:///e:/rootcause%20-%20vibecoded/public/js/cytoscape.min.js) so it loads locally with zero network/CDN dependencies.
  - Added CDN fallback with the exact verified SRI hash (`sha512-xpXUCbrkyJCwC5noJXZqec9rSXdRgFfDoL7Q9/pCPe54Y04OlqwPobMcNuA5NPJ7DRR51OIr6xcOH2wUspyKDQ==`).
  - Isolated error boundaries in `loadBug()` so that failures in graph rendering do not block `loadSuggestions()` or `loadSteps()`.
  - Added an empty-state overlay (`#cy-empty`) on the graph canvas guiding the user to add hypotheses or pick a recommendation when the tree is currently empty.

---

## Session 5: Academic Redesign — Step 1 (Tokens, Fonts, Base Styles, Shared Layout, & Login Move)
**Date**: October 28, 2026
**Status**: Step 1 Complete — 42/42 Tests Passing

### 1. Self-Hosted Fonts (`public/fonts/`)
- Downloaded and locally hosted offline WOFF2 fonts per `design_brief.md`:
  - **Spectral** (serif): 500 normal/italic, 600 normal/italic (headlines and brand wordmark).
  - **Atkinson Hyperlegible** (sans): 400 normal/italic, 700 normal/italic (body, inputs, buttons).
- Zero external font CDN calls; works completely offline.

### 2. Design System Architecture (`public/css/`)
- **[public/css/tokens.css](file:///e:/rootcause%20-%20vibecoded/public/css/tokens.css)**: Implemented CSS custom properties:
  - Ground (`#F3F5F2`), surface (`#FFFFFF`), ink (`#17242A`), muted ink (`#51606A`), line (`#D3DAD6`).
  - Primary Spruce (`#14363F`, hover `#0E2830`, tint `#E3EDEC`).
  - Statuses: Open (`#5B6B73`), Likely (`#2E7D4F`), Ruled out (`#A63D32`), Unclear (`#4C5FA8`).
  - **Gold (`#E0A526`, tint `#FBF0D2`) strictly reserved solely for Root Cause (`CONFIRMED`)**.
  - Typography scale: 14.5px (smallest), 15.5px, 17px (base), 21px, 26px, 33px, 41px, hero `clamp(36px, 5vw, 52px)`.
- **[public/css/base.css](file:///e:/rootcause%20-%20vibecoded/public/css/base.css)**: `@font-face` bindings, 17px base, line-height 1.6, max 66ch reading width, visible 2px spruce focus ring, and `prefers-reduced-motion` overrides.
- **[public/css/components.css](file:///e:/rootcause%20-%20vibecoded/public/css/components.css)**: Buttons (44px min target, 6px radius, no `→`), input fields with visible labels and show/hide password, shadowless panels (1px line, 4px radius), modals (only shadow in app), and icon+word status chips.

### 3. Shared Layout & Navigation (`public/js/layout.js`)
- **Header**: Deep spruce band with white Spectral wordmark "RootCause" and 24px SVG mark (one line forking into 3 circles, one gold). Dynamically adapts between public visitor links and authenticated user controls.
- **Help Drawer**: Fixed right-hand drawer with 4-step summary, glossary, status meanings, and user guide links.
- **Footer**: Institutional university credit submitted to AKTU.

### 4. Auth Route Move & API Helper Updates
- **[public/login.html](file:///e:/rootcause%20-%20vibecoded/public/login.html)**: Clean 440px wide single-column sign-in with show/hide password toggle, inline validation, and demo entry link.
- **[public/js/api.js](file:///e:/rootcause%20-%20vibecoded/public/js/api.js)**: Updated `requireAuth()` and 401 response handler to redirect to `/login.html`. Added `statusChip()` generating accessible icon + plain-language word badges. All `localStorage` operations safely guarded in try/catch.

---

## Session 5: Academic Redesign — Step 2 (Introduction Page with Animated Hero Tree)
**Date**: October 28, 2026
**Status**: Step 2 Complete

### 1. Introduction Page ([public/index.html](file:///e:/rootcause%20-%20vibecoded/public/index.html))
- **Hero Headline & Copy**: Exact copy from brief (*"Debug by testing ideas, not by guessing."*), subtext, and clear call-to-action buttons ("Start an investigation" $\to$ `/register.html`, "Explore a sample investigation" $\to$ demo).
- **Hero Tree Simulation**:
  - Implemented with lightweight, semantic HTML & CSS without Cytoscape for instant page rendering.
  - Demonstrates the sample bug *"Saving a new order fails"* (Error `23503`).
  - Orchestrated 4-second sequence:
    1. Nodes appear top-to-bottom in neutral *Not tested yet* status.
    2. *Database issue* and *Constraint violation* shift to *Looks likely* (`--likely-tint`).
    3. *Connection failure* and *Unique violation* are ruled out with cross icon (`✕`) and dashed ruled-out border (`--ruled-tint`).
    4. *Foreign key violation* resolves to the **Root cause** with gold border and tint (`--root`: `#E0A526`, `--root-tint`: `#FBF0D2`) and flag icon (`⚑`).
  - Includes a functional `[Replay]` button.
  - Fully honors `prefers-reduced-motion` by displaying the final static, readable state immediately with zero delay or animation.
- **How It Works**: 4 numbered steps in sequence connected by a horizontal progress rule (numbered markers 1 to 4).
- **Research Foundations**: Clean `<dl>` definition list detailing cognitive debugging studies (Alaboudi & LaToza 2020), GitHub report completeness (Soltani et al. 2020), and Case-Based Reasoning (de Mántaras et al. 2005).

---

## Session 5: Academic Redesign — Step 3 (Sign in and Register Pages)
**Date**: October 28, 2026  
**Status**: Step 3 Complete — 42/42 Tests Passing

### 1. SVG Icon Standardization
- Replaced all typed icon characters (`&times;`) in modal close buttons across [public/js/layout.js](file:///e:/rootcause%20-%20vibecoded/public/js/layout.js), [public/investigate.html](file:///e:/rootcause%20-%20vibecoded/public/investigate.html), and [public/bugs.html](file:///e:/rootcause%20-%20vibecoded/public/bugs.html) with clean, scalable 18×18 inline SVG cross icons.
- Fixed script block scoping in [public/index.html](file:///e:/rootcause%20-%20vibecoded/public/index.html) and ensured `runTreeAnimation()` automatically runs once on page load (with `prefers-reduced-motion` check).

### 2. Sign In Page Redesign ([public/login.html](file:///e:/rootcause%20-%20vibecoded/public/login.html))
- Single centered column (~440px wide) on `--ground` with brand mark and Spectral wordmark above the card.
- Visible labels (not placeholders as labels).
- Show/hide password toggle button with min 44px touch target.
- Password rule stated before typing ("At least 8 characters") using `.form-hint` with `aria-describedby`.
- Inline field errors with clear, non-apologetic instructions and `.is-invalid` border states.
- Cross-links: *"New here? Create an account"* and *"Or explore a sample investigation without signing up"*.

### 3. Register Page Redesign ([public/register.html](file:///e:/rootcause%20-%20vibecoded/public/register.html))
- Migrated legacy dark-theme register page to the modern tokenized design system (`tokens.css`, `base.css`, `components.css`).
- Single centered column (~440px wide) on `--ground` with wordmark above.
- Visible labels for Username, Email, and Password with inline field validation.
- Show/hide password toggle and "At least 8 characters" rule displayed before typing.
- Cross-links: *"Already registered? Sign in"* and *"Or explore a sample investigation without signing up"*.
- **Direct onboarding flow**: on successful registration, automatically performs authentication via `POST /api/auth/login`, stores JWT token and user profile in `localStorage`, marks `rc_getting_started_open: true`, and immediately directs the user to `/bugs.html` with the getting-started checklist ready.

### 4. Verification
- All automated tests pass (`npm test`).
- Offline fonts and SVG assets render without external network dependencies.

---

## Session 5: Academic Redesign — Step 4 (Demo Access & Sample Investigation)
**Date**: October 28, 2026  
**Status**: Step 4 Complete — 44/44 Tests Passing

### 1. Repeatable Demo Seed (`npm run seed:demo`)
- **[scripts/seed_demo.js](file:///e:/rootcause%20-%20vibecoded/scripts/seed_demo.js)** & **[db/seed_demo.sql](file:///e:/rootcause%20-%20vibecoded/db/seed_demo.sql)**:
  - Recreates user `demo` (`demo@rootcause.local`).
  - Seeds the official sample bug *"Saving a new order fails"* (Error `23503`, Category: `Database`, Stage: `INVESTIGATING`).
  - Builds the complete hypothesis tree honoring the ancestor-chain rule:
    - `Database issue` (`SUPPORTED` / Looks likely)
      - `Constraint violation` (`SUPPORTED` / Looks likely)
        - `Foreign key violation` (`SUPPORTED` / Looks likely; Evidence: *"The form sends customer_id 0 and no customer with id 0 exists"*, test, supports, strength 3)
        - `Unique violation` (`REJECTED` / Ruled out; Evidence: *"The error text says foreign key, not unique"*, observation, refutes, strength 3)
      - `Connection failure` (`REJECTED` / Ruled out; Evidence: *"Other queries in the same request succeed"*, test, refutes, strength 3)
  - Adds 3 chronological activity notes in `investigation_steps`.
  - Repeatable: Safely resets the sample each time `npm run seed:demo` is executed.

### 2. Demo Authentication Endpoint (`POST /api/auth/demo`)
- Added to [routes/auth.js](file:///e:/rootcause%20-%20vibecoded/routes/auth.js):
  - Strictly requires `DEMO_ENABLED=true` in environment. Returns HTTP `404` with a clean error message when `DEMO_ENABLED` is `false`, unset, or empty.
  - Zero password exposure in frontend code.
  - Issues a 1-hour signed JWT for user `demo` and returns `{ token, user, bugId }`.
  - On the client side ([index.html](file:///e:/rootcause%20-%20vibecoded/public/index.html), [login.html](file:///e:/rootcause%20-%20vibecoded/public/login.html), [register.html](file:///e:/rootcause%20-%20vibecoded/public/register.html)), clicking *"Explore a sample investigation"* authenticates instantly and redirects directly to `/investigate.html?id=<sampleBugId>`.

### 3. Automated Test Coverage
- Added unit and integration tests in [tests/auth.test.js](file:///e:/rootcause%20-%20vibecoded/tests/auth.test.js):
  - Verified `POST /api/auth/demo` returns `404` when `DEMO_ENABLED` is missing or `"false"`.
  - Verified `POST /api/auth/demo` returns `200` with JWT token, user object (`username: "demo"`), and sample `bugId` when `DEMO_ENABLED="true"`.
- Total test count expanded from 42 to **44 tests passing**.

---

## Session 5: Academic Redesign — Step 5 (Dashboard & Bug Reporting)
**Date**: October 28, 2026  
**Status**: Step 5 Complete — 45/45 Tests Passing

### 1. Mobile Viewport & 390px Layout Fixes (Phase 2 Review)
- Resolved horizontal overflow and clipping across all pages at narrow viewports (360px & 390px):
  - Added mobile overflow containment in [public/css/base.css](file:///e:/rootcause%20-%20vibecoded/public/css/base.css) and [public/css/components.css](file:///e:/rootcause%20-%20vibecoded/public/css/components.css).
  - Ensured footer text wraps cleanly without forcing container expansion.
  - Flex and grid children constrained with `min-width: 0`.
  - Form containers set to `width: 100%; max-width: 440px`.
  - Re-rendered pixel-accurate responsive screenshots at 360px, 390px, 768px, and 1280px using Chrome DevTools Protocol device emulation with zero clipping.

### 2. Dashboard Redesign ([public/bugs.html](file:///e:/rootcause%20-%20vibecoded/public/bugs.html))
- Migrated from legacy card grid to an accessible academic **table**:
  - Columns: Title, Category, Stage, Ideas tested, Last updated.
  - Entire table row is keyboard accessible (`tabindex="0"`, `role="link"`) with visible focus ring and hover tint (`--spruce-tint`).
  - Integrated 4-step progress stepper: Reported (1), Investigating (2), Resolved (3), Closed (4), with gold fill for root-cause/resolved states.
  - Shows plain-language ideas tested count (`X of Y tested`).
  - Displays human-readable relative time (e.g., "Just now", "2 hours ago").
- **Getting-Started Checklist Panel**:
  - Automatically assesses progress:
    1. *Report a bug* (checked once an investigation exists).
    2. *Add an idea to test* (checked once ideas are attached).
    3. *Record some evidence* (checked once evidence is tested).
  - Interactive item links to direct action.
  - Dismissible and remembered in `localStorage` (`rc_getting_started_dismissed`).
- **Interactive Controls**:
  - Stage filter tabs with live counts: `All (N)`, `Reported (N)`, `Investigating (N)`, `Resolved (N)`, `Closed (N)`.
  - Live client-side search filtering by title, category, error code, or error message.
  - Dual empty state:
    - Zero investigations total: explains the workflow with "Report a bug" and "Explore a sample investigation" buttons.
    - Zero search/filter results: prompt to clear filters.

### 3. Dedicated Bug Report Page ([public/report.html](file:///e:/rootcause%20-%20vibecoded/public/report.html))
- Replaces legacy modal with a dedicated, focused reporting page:
  - Grouped into 4 semantic sections with one-line guidance hints:
    1. *What happened*: Bug title, observed behaviour, expected behaviour, reproduction steps.
    2. *Error information*: error message, error code.
    3. *Where does it happen?*: environment details.
    4. *What kind of problem is it?*: 8 styled radio cards mapping to permitted backend categories, including "Not sure yet" for Unknown.
  - **"Fill in an example"** button: pre-fills the form with the official sample bug (*"Saving a new order fails"*).
  - On submit: validates required fields with inline alerts, submits via `POST /api/bugs`, and redirects directly to `/investigate.html?id=<newBugId>`.

### 4. Backend Enhancement & Automated Test Coverage
- Updated `GET /api/bugs` in [routes/bugs.js](file:///e:/rootcause%20-%20vibecoded/routes/bugs.js):
  - Preserves all 12 existing fields.
  - Computes `ideas_total` (total hypotheses count).
  - Computes `ideas_tested` (hypotheses with status != 'OPEN').
  - Computes `last_updated` via `GREATEST` across bug creation, hypothesis timestamps, evidence timestamps, and activity note timestamps.
- Added test coverage in [tests/bugs.test.js](file:///e:/rootcause%20-%20vibecoded/tests/bugs.test.js):
  - Verifies `GET /api/bugs` returns `ideas_total`, `ideas_tested`, and valid ISO `last_updated` date string.
- Expanded test suite from 44 to **45 tests passing**.
