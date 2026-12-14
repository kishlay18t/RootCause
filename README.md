# RootCause

> Hypothesis-driven software bug diagnosis and knowledge management system with CaseVault.

## 1. Project Overview
RootCause is an explainable, rule-based debugging and case-based reasoning platform. Rather than merely documenting the final fix, RootCause captures the entire diagnostic reasoning process: structured bug reports, branching trees of causal hypotheses, empirical evidence (tests, logs, observations), and final confirmed root causes archived into **CaseVault**.

---

## 2. System Architecture

```
                    ┌──────────────────────────────────────────────┐
                    │               Client Layer                   │
                    │   (Vanilla HTML/CSS/JS + Cytoscape.js Graph) │
                    └──────────────────────┬───────────────────────┘
                                           │ JSON / REST API (Bearer JWT)
                                           ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│                             Express 5 Backend Server                             │
│                                                                                  │
│   app.js ──┬── /api/auth          (routes/auth.js: bcryptjs + jsonwebtoken)     │
│            ├── /api/templates     (routes/templates.js: 46 hierarchical nodes)  │
│            ├── /api/bugs          (routes/bugs.js: reports, trees, steps)       │
│            └── /api/hypotheses    (routes/hypotheses.js: evidence & status)     │
│                                                                                  │
│   Services:                                                                      │
│     services/ruleEngine.js       (Pure explainable matching & scoring)           │
│                                                                                  │
│   Middleware:                                                                    │
│     middleware/auth.js           (JWT verification & req.user attachment)       │
│     middleware/errorHandler.js   (Centralized async error responses)            │
└──────────────────────────────────────────┬───────────────────────────────────────┘
                                           │ Parameterized SQL queries (pg.Pool)
                                           ▼
┌──────────────────────────────────────────────────────────────────────────────────┐
│                           PostgreSQL Database Schema                             │
│                                                                                  │
│   Knowledge Side (Read-only / Seeding):                                          │
│     hypothesis_template ◄────── rules                                            │
│                                                                                  │
│   Case Side (User Investigations):                                               │
│     users ───► bugs ───► hypotheses ───► evidence                                │
│                  │              │                                                │
│                  ├───► investigation_steps                                       │
│                  │                                                               │
│                  └───► cases ───► resolutions                                    │
│                                                                                  │
│   Analytics View:                                                                │
│     hypothesis_outcomes (times proposed, supported, rejected, confirmed)         │
└──────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Directory Layout

```
rootcause/
├── app.js                   # Express app definition, static file serving & route mounting
├── server.js                # Server entry point (listens on PORT)
├── db.js                    # PostgreSQL pool connection (dev: rootcause_vibe, test: rootcause_test)
├── public/                  # Stage 4 Vanilla Frontend
│   ├── index.html           # Login page (stores JWT in localStorage)
│   ├── register.html        # Registration page (auto-login redirect)
│   ├── bugs.html            # Bug dashboard & new report modal
│   ├── investigate.html     # Cytoscape.js canvas & investigation panel
│   ├── style.css            # Dark theme design system (CSS tokens, components)
│   └── js/
│       └── api.js           # Shared client API helpers, auth check & status badges
├── middleware/
│   ├── auth.js              # Bearer token verification & user attachment
│   └── errorHandler.js      # Global error formatting middleware
├── routes/
│   ├── auth.js              # Register, login, and /me profile routes
│   ├── templates.js         # Template knowledge-base and child queries
│   ├── bugs.js              # Bug reporting, querying, suggestions, steps, ancestor chains
│   └── hypotheses.js        # Evidence management and status updates
├── services/
│   └── ruleEngine.js        # Pure rule matching and template scoring
├── db/
│   ├── schema.sql           # Database schema with DDL, constraints & indexes
│   ├── seed.sql             # 46 hierarchical hypothesis templates
│   ├── seed_rules.sql       # 37 rule definitions for pattern matching
│   └── query.sql            # Scratchpad for SQL queries
├── tests/                   # Jest + Supertest test suite
│   ├── auth.test.js         # Auth integration tests (11 tests)
│   ├── bugs.test.js         # Bugs integration & multi-user tests (12 tests)
│   ├── hypotheses.test.js   # Hypotheses, rules & ancestor chain tests (19 tests)
│   ├── jest.setup.js        # Global setup: verifies rootcause_test & seeds
│   ├── jest.teardown.js     # Global teardown: drains connection pool
│   └── setup_test_db.js     # DDL execution with live SELECT current_database() guard
├── jest.config.js
├── package.json
└── .env                     # Local configuration (never committed)
```

---

## 4. Implemented API Endpoints

### Authentication (`/api/auth`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | No | Registers user (`username`, `email`, `password` $\ge$ 8 chars). Returns `201` on success, `409` on duplicate. |
| `POST` | `/api/auth/login` | No | Validates credentials and returns JWT token + user profile (`200`). Returns uniform `401` on failure. |
| `GET` | `/api/auth/me` | Yes (`Bearer <token>`) | Returns profile for the currently authenticated user. |

### Templates (`/api/templates`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `GET` | `/api/templates` | No | Returns all 46 templates with parent titles, domain, description, and recommendation. |
| `GET` | `/api/templates/:id/children` | No | Returns child templates under a specific template node. |

### Bugs & Investigations (`/api/bugs`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `POST` | `/api/bugs` | Yes | Creates a structured bug report associated with `req.user.id`. |
| `GET` | `/api/bugs` | Yes | Lists all bugs owned by the authenticated caller. |
| `GET` | `/api/bugs/:id` | Yes | Retrieves single bug details, its hypotheses tree, and computed evidence scores. |
| `PATCH` | `/api/bugs/:id` | Yes | Updates bug details or status (`REPORTED`, `INVESTIGATING`, `CLOSED`). `RESOLVED` direct update rejected (reserved for Stage 5 resolve endpoint); `CLOSED` allowed only from `RESOLVED`. |
| `GET` | `/api/bugs/:id/suggestions` | Yes | Runs rule engine to return ranked templates with matched rule explanations. Omits templates under REJECTED ancestors. |
| `POST` | `/api/bugs/:id/hypotheses` | Yes | Attaches a hypothesis (from template or custom) to the bug; automatically constructs ancestor chain root-down when unattached. Concurrent duplicates catch 23505 and return 409. |
| `POST` | `/api/bugs/:id/steps` | Yes | Records an investigation step taken during diagnosis. Optional `hypothesis_id` validated to belong to the same bug. |
| `GET` | `/api/bugs/:id/steps` | Yes | Returns chronological history of investigation steps. |

### Hypotheses & Evidence (`/api/hypotheses`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `PATCH` | `/api/hypotheses/:id` | Yes | Updates hypothesis status (`OPEN`, `SUPPORTED`, `REJECTED`, `INCONCLUSIVE`). Direct update to `CONFIRMED` rejected (reserved for Stage 5 resolve endpoint). |
| `POST` | `/api/hypotheses/:id/evidence` | Yes | Adds empirical evidence (`TEST`, `OBSERVATION`, `LOG`) with outcome (`SUPPORTS`, `REFUTES`, `NEUTRAL`) and strength (1-3). |
| `GET` | `/api/hypotheses/:id/evidence` | Yes | Lists evidence records and computes net evidence score ($\sum \text{SUPPORTS} \times \text{strength} - \sum \text{REFUTES} \times \text{strength}$). |
| `GET` | `/api/hypotheses/:id/branching` | Yes | Retrieves unadded child templates when a hypothesis is supported. |

---

## 5. Running the Application & Tests

### Setup
```bash
# Install dependencies
npm install

# Start development server on port 3001
npm run dev
```

### Running Test Suites
All tests run with Jest and Supertest in an isolated test database (`rootcause_test`):
```bash
# Run all integration tests (42 tests)
npm test
```
The test harness runs a live `SELECT current_database()` query prior to executing any DDL or tests, throwing an error if the database is not exactly `rootcause_test`. Clean connection pool shutdown is managed via Jest global teardown.

