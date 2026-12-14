# RootCause: Frontend Redesign Brief

Read this together with `PROJECT_CONTEXT.md`. It replaces the Stage 4 visual design and adds an introduction page, a guidance system, and a sample investigation. The backend rules in `PROJECT_CONTEXT.md` still apply.

## 1. Goal and audience

**Audience.** The project is judged by university faculty, most of them senior, in a short demo or viva. They will not read documentation. They need to understand within a minute what the app is for, what to click first, and why it is more than a bug tracker. Many will view it on a projector or a laptop at default zoom.

**What "approved" looks like.** It looks like a serious, finished academic product, not a developer tool and not a template. Text is large and readable. Every screen says what to do next. A visitor with no account can see a complete, convincing investigation in two clicks.

**Why the current UI fails.** Dark GitHub-style theme, Inter, small dense text, status shown by colour alone, no introduction, and a login page as the front door. Replace all of it.

## 2. Design direction

**Concept.** A scientist's record of an investigation: ideas are tested, some are ruled out, one is found. The tree of hypotheses is the memorable element of the product, so the design makes that tree the hero and keeps everything else quiet and orderly. One colour, gold, is reserved for a single meaning: **the root cause**. It appears nowhere else.

### Colour (CSS custom properties on `:root`)
```
--ground:       #F3F5F2;  page background (cool, slightly green-grey; not cream)
--surface:      #FFFFFF;  panels, forms, tables
--ink:          #17242A;  body text
--ink-muted:    #51606A;  secondary text
--line:         #D3DAD6;  borders and dividers
--spruce:       #14363F;  primary: header band, buttons, links
--spruce-hover: #0E2830;
--spruce-tint:  #E3EDEC;  selected row, hover background
--open:         #5B6B73;  --open-tint:    #E9EDEF;   not tested yet
--likely:       #2E7D4F;  --likely-tint:  #E2F1E8;   looks likely
--ruled-out:    #A63D32;  --ruled-tint:   #F6E4E1;   ruled out
--unclear:      #4C5FA8;  --unclear-tint: #E5E8F5;   can't tell yet
--root:         #E0A526;  --root-tint:    #FBF0D2;   root cause (gold; text on it is --ink)
```
Check that every text and background pair is at least 4.5:1 contrast. Do not add gradients, glows, or tinted shadows.

### Typography (self-host the font files in `public/fonts/`, do not hotlink Google Fonts)
- **Spectral** (serif), weights 500 and 600: headlines and the wordmark.
- **Atkinson Hyperlegible** (sans), weights 400 and 700: everything else. It is designed for legibility and suits a mixed-age audience.
- Real code, error messages and error codes only: the system monospace stack (`ui-monospace, Consolas, monospace`). Do not use monospace for decorative labels.
- Base size **17px**, line-height 1.6. Scale: 14.5 (smallest allowed), 17, 21, 26, 33, 41, and the hero headline at `clamp(36px, 5vw, 52px)` with line-height 1.15. Body lines no longer than 66 characters. Headlines left-aligned. Sentence case everywhere.
- Never put emphasis on a single word of a headline. No all-caps labels. No eyebrow labels above headings. No `→` on buttons.

### Shape and structure
- Panels: 1px `--line` border, 4px radius, no shadow. Buttons and inputs: 6px radius. Status chips: fully rounded. Tree nodes: 10px radius. Modals: 8px radius with the only shadow in the app.
- Do **not** build the dashboard as a grid of identical cards. Use a table.
- Numbered markers only for the four-step "How it works" sequence, because that really is a sequence.
- Every interactive element: minimum 44px target, a visible focus ring (2px `--spruce`, 2px offset), keyboard operable.
- Status is always shown with **an icon and a word**, never colour alone: open (hollow circle), likely (check), ruled out (cross), unclear (question mark), root cause (flag, gold fill).

### Motion
One orchestrated moment only: the hero tree on the landing page plays once on load (about 4 seconds), with a "Replay" button. Everything else changes only in response to a click (open, expand, saved). Respect `prefers-reduced-motion` by showing the final state with no animation. No fade-up on scroll, no hover lifts.

### Things to avoid (these read as generated)
Dark theme with a neon accent, cream background with a terracotta accent, identical rounded cards with the same soft shadow, gradient washes, middle-dot meta strings, "WORD — fragment" labels, emoji in the interface, generic "Welcome back!" copy.

## 3. Plain-language vocabulary (use these words in the interface; the code keeps its own names)

| In the code | Say in the interface |
|---|---|
| bug | bug report (the thing you submit); investigation (the work on it) |
| hypothesis | idea (first time, say "idea, also called a hypothesis") |
| hypothesis template | suggested idea |
| OPEN | Not tested yet |
| SUPPORTED | Looks likely |
| REJECTED | Ruled out |
| INCONCLUSIVE | Can't tell yet |
| CONFIRMED | Root cause |
| evidence outcome SUPPORTS / REFUTES / NEUTRAL | Points toward this idea / Points away from this idea / Doesn't tell us anything |
| evidence strength 1 / 2 / 3 | Weak hint / Solid / Decisive |
| evidence kind TEST / OBSERVATION / LOG | A test I ran / Something I noticed / A log or message |
| investigation steps | Activity notes |
| suggestions | Ideas to try |
| REPORTED / INVESTIGATING / RESOLVED / CLOSED | Reported / Investigating / Resolved / Closed |

Buttons name their action and keep that name everywhere ("Add evidence" produces a message "Evidence added"). Errors say what went wrong and how to fix it, with no apology.

## 4. Pages

**Site map:** `index.html` (introduction, new), `login.html` (the old index), `register.html`, `guide.html` (how to use, printable), `bugs.html` (dashboard), `report.html` (new, replaces the modal), `investigate.html`. Update the 401 redirect in `api.js` from `/index.html` to `/login.html`. A shared `layout.js` may inject the header and footer so they are not duplicated.

**Header (all pages).** Spruce band with the white wordmark "RootCause" in Spectral and a 24px inline SVG mark: one line forking into three small circles, one of them gold. Logged out: links How it works, Research, User guide, then Sign in (text) and Get started (white button). Logged in: Investigations, User guide, a "Help" button that opens the help drawer (section 5), and the username with a Sign out link.

### 4.1 Introduction page (`index.html`)

Wireframe:
```
[mark] RootCause        How it works   Research   User guide        Sign in  [Get started]
-----------------------------------------------------------------------------------------
 Debug by testing ideas,                     |  Bug: Saving a new order fails
 not by guessing.                            |  Database issue ................ Looks likely
                                             |    Constraint violation ........ Looks likely
 RootCause helps you write down what         |      Foreign key violation ..... Root cause (gold)
 might be wrong, test each idea with         |      Unique violation .......... Ruled out
 evidence, and keep the whole                |    Connection failure .......... Ruled out
 investigation so the next similar bug       |  [Replay]
 is easier to solve.                         |
 [Start an investigation] [Explore a sample] |
-----------------------------------------------------------------------------------------
 How it works (four steps in a row, joined by a line)
 Why investigate this way (term on the left, explanation on the right, no cards)
 CaseVault (one paragraph, only once Stage 5 exists)
 Footer: project credit
```

**Hero tree (the one memorable element).** Built with inline SVG or positioned HTML, not Cytoscape, so it loads instantly. It shows the sample bug below. On load: nodes appear top to bottom, "Connection failure" and "Unique violation" are ruled out (fade to the ruled-out style and gain a cross), and "Foreign key violation" turns gold with the label "Root cause". Final state is static and readable. "Replay" restarts it.

**Copy (use exactly, edit later if needed).**
- Headline: Debug by testing ideas, not by guessing.
- Subtext: RootCause helps you write down what might be wrong, test each idea with evidence, and keep the whole investigation so the next similar bug is easier to solve.
- Buttons: "Start an investigation" (goes to register), "Explore a sample investigation" (demo, section 6).

**How it works** (numbered, a real sequence):
1. Report the bug. Describe what happened, what you expected, and any error message or code. A clear report is the best starting point.
2. Pick ideas to test. RootCause suggests likely causes and shows the reason for each one. You can add your own ideas too.
3. Weigh the evidence. Record what you tried and what you found. Mark each idea as likely, ruled out, or unclear, and look deeper into the likely ones.
4. Save the case. When you find the root cause, record the fix. The whole investigation is kept for next time.

**Why investigate this way** (a definition list: short term at left, explanation and citation at right):
- Start with ideas. Research on how developers debug found that having a correct hypothesis early strongly predicts success, and that developers usually consider very few. (Alaboudi and LaToza, ICSE 2020)
- Write complete reports. A study of issues from 250 popular GitHub projects found that more than 70% of bug reports were missing important details such as reproduction steps or error information. (Soltani, Hermans and Back, 2020)
- Reuse past cases. Case-based reasoning solves new problems by retrieving earlier solved ones and adapting them. (de Mántaras et al., 2005)

**CaseVault paragraph** (show only once Stage 5 is built): CaseVault keeps every finished investigation, including the ideas that were ruled out, the evidence, and the fix, so you can search it when something similar happens.

**Footer.** "RootCause is a mini project for B.Tech Computer Science and Engineering, Lloyd Institute of Engineering & Technology, submitted to Dr. A.P.J. Abdul Kalam Technical University, Uttar Pradesh, Lucknow. Session 2026–27. Submitted by Kishlay Raj. Under the supervision of Ms. Priyanka Rahi, Assistant Professor." (The author may edit this line.)

### 4.2 Sign in and register
A single centred column about 440px wide on `--ground`, wordmark above it. Fields have visible labels (not placeholders as labels), a show/hide password control, the password rule stated before typing ("At least 8 characters"), and errors shown inline beside the field with the fix. Under the form: "New here? Create an account" (or "Already registered? Sign in") and, on both pages, "Or explore a sample investigation without signing up." After registering, go to the dashboard with the getting-started panel open.

### 4.3 Dashboard (`bugs.html`)
Title "Your investigations" and a primary button "Report a bug" at the top right. Stage tabs with counts (All, Reported, Investigating, Resolved, Closed) and a search box. A **table** with columns: Title, Category, Stage (word plus a small four-step progress marker), Ideas tested (for example "3 of 5 tested"), Last updated. Whole row is clickable and focusable. This needs the list endpoint to include the idea counts and last-updated time; add them and tell me, keeping existing fields.

*Empty state:* "No investigations yet. Report a bug to get ideas to test, or open the sample investigation to see how it works." with both buttons.

*Getting-started panel* (top of the dashboard, dismissible, remembered in `localStorage` inside try/catch): a three-item checklist that ticks itself: Report a bug / Add an idea to test / Record some evidence. Each item links to where it is done.

### 4.4 Report a bug (`report.html`)
One page, grouped fields, each with a one-line hint:
- What did you see? / What did you expect to happen? / How can someone repeat it? (numbered steps hint)
- Error message (if any) and Error code (if any). Hint: "These help RootCause suggest likely causes. Leave them empty for bugs that give no error."
- Where does it happen? (the environment field: language, framework, operating system)
- What kind of problem is it? Radio list, each with a short description, for example "Database: queries, tables, constraints, connection" and "Not sure yet". Values map to the 8 allowed categories.
- A link "Fill in an example" that fills the form with the sample bug.
- Primary button "Create bug report". On success go straight to the investigation page.

### 4.5 Investigation page (`investigate.html`)
Wireframe:
```
Investigations / Saving a new order fails                         [Help] [Take the tour]
Stage:  (1) Reported ---- (2) Investigating ---- ( ) Resolved ---- ( ) Closed
---------------------------------------------------------------------------------------
 View: [Tree] [Outline]                        | Foreign key violation        [Looks likely]
                                               | What this means: (template description)
  [ Database issue            ✓ ]              | +------------------------------------------+
     [ Constraint violation   ✓ ]              | | What to try next                         |
        [ Foreign key violation ✓ ]            | | (template recommendation, then:          |
        [ Unique violation      ✕ ]            | | "Add what you find as evidence.")        |
     [ Connection failure      ✕ ]             | +------------------------------------------+
                                               | Evidence suggests: likely. [Mark as likely]
  Legend (icon + word for each status)         | Tabs: Evidence | Activity notes | Ideas to try
```
- **Stage line** reflects `bug_status`. It is information, not navigation.
- **Tree and Outline toggle.** Tree is Cytoscape (keep the local copy). Outline is a nested list of the same data, keyboard and screen-reader friendly, and easier for people who dislike graphs. Remember the choice.
- **Tree nodes:** at least 15px text, title wrapped to two lines, status icon plus word, and a thin evidence bar. Ruled-out nodes use a dashed border and lighter fill. Root-cause node uses the gold fill. The selected node has a 2px spruce ring.
- **Next-step box** ("What to try next"): always shows the idea's description and the template recommendation, so the user always knows the next action. For custom ideas without a template: "Write down how you will test this idea, then add what you find as evidence."
- **Evidence hint.** From the evidence score: 3 or more suggests "Evidence suggests this is likely" with a one-click "Mark as likely"; −3 or less suggests "Evidence suggests ruling this out" with "Mark as ruled out". The user always decides; never change status automatically.
- **Status control:** a select using the plain labels from section 3. Root cause is not selectable here (see `PROJECT_CONTEXT.md`); a disabled "Mark as root cause" button with the hint "Available when you resolve the bug" appears only until Stage 5 exists, then becomes the resolve flow.
- **Evidence form:** "What did you do or notice?" (textarea), "What kind is it?" (the three kinds), "What does it tell you?" (the three outcomes), "How strong is it?" (Weak hint / Solid / Decisive). Under the list show the net score in words: "Leaning toward likely (+4)".
- **Ideas to try:** each suggestion shows its title, a plain reason ("Your error code 23503 matches this cause"), and an "Add this idea" button. Under a supported idea, show "Go deeper" with its child suggestions.
- **Add your own idea:** button above the tree with a short form (title, optional parent).
- **Empty tree:** a message on the canvas: "This investigation has no ideas yet. Open Ideas to try on the right and add the one that fits best." with an arrow-free button "Show ideas to try".
- Narrow screens: the side panel becomes a bottom sheet.

### 4.6 User guide (`guide.html`)
A single readable page that prints cleanly on A4: the four steps with a small annotated picture of the investigation page, a glossary built from the vocabulary table, a "what do the colours and icons mean" legend, and a short worked example using the sample bug. Link it from the header, the footer and the help drawer.

## 5. Guidance system (the app explains itself)

1. **Introduction page** (4.1) before anything else.
2. **Stage line** on the investigation page (4.5).
3. **Guided tour.** Starts automatically the first time someone opens an investigation, and any time from "Take the tour". Five steps, each a small anchored callout with Next, Back and Skip, operable by keyboard and closable with Escape:
   1. "This is the tree of ideas. Each box is something that might be causing the bug."
   2. "Click a box to see what it means and what to try."
   3. "Record what you find as evidence. It shows how likely the idea is."
   4. "Ideas to try are suggestions based on your bug report, each with its reason."
   5. "Mark ideas as likely or ruled out, then go deeper into the likely ones."
   Add a sixth step about resolving the bug only after Stage 5 exists. Build it without a library.
4. **Help drawer** (header button): the four steps in brief, the glossary, the legend, "Take the tour", and a link to the user guide.
5. **Inline definitions.** The first use of "idea (hypothesis)", "evidence" and "root cause" on a page has a small "What is this?" disclosure, not a hover-only tooltip.
6. **Empty states** always say what to do next (4.3, 4.5, and the empty evidence list: "No evidence yet. Add what you tried and what happened.").
7. **Success messages** repeat the action name and say what changed: "Evidence added. This idea now leans toward likely."

## 6. Sample investigation and demo access

The "Explore a sample investigation" button must give a complete populated example without typing anything.

- Add `db/seed_demo.sql` (or a script) run by `npm run seed:demo`, which recreates a user `demo` and one sample bug with a full investigation. It must be repeatable and must use the real templates from `seed.sql`, respecting the ancestor-chain rule.
- Add `POST /api/auth/demo`, which issues a normal token for the demo user. It works only when `DEMO_ENABLED=true` in `.env`; otherwise it returns 404. The demo password never appears in frontend code. Document `npm run seed:demo` as the thing to run before a presentation to reset the sample.
- **Sample bug.** Title: Saving a new order fails. Saw: clicking Save on the new order form shows an error and no order is created. Expected: the order is saved and appears in the orders list. Repeat: open the new order form, choose customer "Asha Rao", click Save. Environment: Node 20, Express 5, PostgreSQL 16. Error message: `insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"`. Error code: `23503`. Category: Database.
- **Sample tree.** Database issue (looks likely) with child Constraint violation (looks likely) with children Foreign key violation (looks likely; evidence: "The form sends customer_id 0 and no customer with id 0 exists", a test, points toward, decisive) and Unique violation (ruled out; evidence: "The error text says foreign key, not unique", an observation, points away, decisive). Also Connection failure under Database issue (ruled out; evidence: "Other queries in the same request succeed", a test, points away, decisive). Add three activity notes in time order.
- Once Stage 5 exists, add a second, resolved sample so CaseVault is not empty.

## 7. Technical rules

- Plain HTML, CSS and JavaScript only. No frameworks, no build step, no CSS libraries. Split the CSS into `tokens.css`, `base.css`, `components.css` and per-page files if useful.
- Everything needed for a demo must work offline: fonts and Cytoscape are served from `public/`. No hotlinked assets.
- Responsive from 360px wide to a large projector display. No horizontal page scroll.
- Respect `prefers-reduced-motion`. Wrap every `localStorage` access in try/catch and make the page work without it.
- Keep the API contracts unless a section above says otherwise (dashboard counts, demo login). Tell me before changing any other response shape.
- Add Supertest tests for any new endpoint (`/api/auth/demo` on and off, list counts). Keep all 42 existing tests passing.

## 8. Definition of done

Check each page at 1280px and at 390px wide, with screenshots, before reporting:
- A stranger can say what the app does after reading the top of the introduction page, and can reach a populated investigation in two clicks.
- No text under 14.5px; contrast at least 4.5:1; every status shows icon plus word; full keyboard use works, including the tour and the outline view.
- Gold appears only for the root cause.
- No headline has a single accented word, no all-caps labels, no emoji, no gradients, no identical card grid.
- Every empty state and every error says what to do next.
- Tests pass and the changelog and `PROJECT_CONTEXT.md` are updated.

## 9. Build order (finish and show each step before the next)

1. Tokens, fonts, base styles, header and footer, and the move of the login page to `login.html`.
2. Introduction page with the hero tree.
3. Sign in and register pages.
4. Demo seed and demo login, then the sample investigation.
5. Dashboard with the table, empty state and getting-started panel; then the report page.
6. Investigation page: stage line, tree and outline, node style, side panel, next-step box, evidence form and hint.
7. Guided tour, help drawer, and user guide.
8. Accessibility and responsive pass, screenshots, and the final cleanup.