# APEX BLAST — Smart Roster Management System

A unified **Next.js + PostgreSQL** operational roster platform built for multi-brand D2C customer experience and operations teams. The entire application (UI, API route handlers, deterministic scheduling engine, conflict validator, and database persistence) runs inside **one Next.js project** and deploys in **one click on Vercel**.

---

## One-Click Deployment (Single Vercel Project)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fdevanshsoni1094-lang%2FApex&project-name=apex-blast&repository-name=apex-blast&stores=%5B%7B%22type%22%3A%22integration%22%2C%22protocol%22%3A%22storage%22%2C%22productSlug%22%3A%22neon%22%2C%22integrationSlug%22%3A%22neon%22%7D%5D)

### What Happens When You Click Deploy
1. Vercel imports `devanshsoni1094-lang/Apex` as a single Next.js project and prompts once to authorize/attach a **Neon PostgreSQL** storage integration (injecting `DATABASE_URL` / `POSTGRES_URL` or any prefixed `*_DATABASE_URL` automatically).
2. If you imported the repository directly inside Vercel Dashboard instead of using the button above: open your Vercel Project → **Storage** → **Create Database** → select **Neon Serverless Postgres** (or **Supabase**), connect it to Production & Preview, and click **Redeploy**.
3. `npm run build` runs `scripts/build.mjs`, which checks for any PostgreSQL connection variable and safely runs idempotent DDL migrations + baseline seeding before running `next build`.
4. On first request (or if the database was attached after build), `ensureDatabaseInitialized()` runs under a PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) to create tables and seed realistic sample data once without ever overwriting existing records.
5. Opening `/` immediately opens the live **APEX BLAST** dashboard with 32 employees, 4 pods, 20 D2C brands, 5 processes, operating calendars, public holidays, approved leaves, and a generated current-month roster.

---

## Approach Note

Instead of wrapping a generic calendar grid around static employee rows, **APEX BLAST** models scheduling around the actual operational bottleneck: **each `(brand, process)` pair carries its own working calendar and minimum daily headcount, while employees can own one brand end-to-end, split processes within a brand, or support multiple brands.**

The system separates **roster generation** (`src/lib/engine/scheduler.ts`) from **coverage validation** (`validateRoster`) inside a single PostgreSQL-backed Next.js App Router codebase. Generation places weekly offs by testing coverage shortfall first and personal preferences second, while validation independently audits every operating brand-process day and every employee constraint—both at generation time and whenever leaves, rules, or manual cell overrides change later.

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure PostgreSQL connection
cp .env.example .env.local
# Edit .env.local and set DATABASE_URL="postgresql://..."

# 3. Optional: run migrations & initial seed explicitly (also runs automatically on startup)
npm run db:init

# 4. Run development server
npm run dev
```

Verify database health at `GET /api/health`. Run checks with:

```bash
npm run typecheck
npm test
npm run build
```

---

## Core Capabilities

- **Team, Pod, Brand & Process Management**: Add/edit/remove employees (`32` pre-seeded), pods (`4`), pod leads, brands (`20`), and dynamic process types (`CS`, `ACC`, `NDR`, `RET`, `VIP`, plus custom workflows).
- **Client-Specific Operating Rules**: Independent per-`(brand, process)` operating modes (`365_DAYS`, `DAILY_EXCEPT_HOLIDAYS`, `SUNDAYS_AND_HOLIDAYS_OFF`, `WEEKDAYS_ONLY`), weekday vs weekend minimum headcount, day-of-week overrides, and shift requirements.
- **Flexible Resource Allocations**: Supports `PRIMARY`, `SHARED`, and `BACKUP` roles with allocation percentages, single-resource accounts (`80%` of portfolio), multi-employee teams (`20%`), and multi-brand specialists.
- **Constraint-First Monthly Roster Generation**: Honors approved leaves/comp-offs, public holidays, weekly-off patterns (`1_DAY_OFF`, `2_DAYS_OFF`, `ALTERNATE_SAT_SUN`), and client SLAs ahead of personal off-day preferences.
- **Conflict Detection & Resolution**: Flags `CRITICAL` coverage gaps (`UNCOVERED_BRAND_SINGLE_RESOURCE`, `NO_AVAILABLE_COVERAGE`, `INSUFFICIENT_STAFFING`, `LEAVE_COVERAGE_CONFLICT`), `WARNING` alerts (`INCOMPATIBLE_SHIFT`, `MULTI_BRAND_OVERLOAD`, 7-day streaks), and `INFO` preference shifts, recommending ranked pod/cross-trained backups that apply in one click.
- **5 Stakeholder Views + Manual Edits + CSV Reports**: Company-wide, Pod-wise, Brand-wise, Process-wise, and Employee-wise views with click-to-edit cell overrides (`preserveManualOverrides` supported) and downloadable Roster & Coverage CSV exports.
- **Post-Generation Change Handling**: Adding unplanned leave or unavailability automatically updates affected cells in generated rosters, re-evaluates coverage across all assigned brands, writes an audit log entry, and highlights replacement options without resetting unrelated schedules.

---

## Documented Assumptions

- **Single-Resource `365_DAYS` Accounts**: Where a single dedicated specialist owns a 7-day/365-day queue, a cross-trained pod floater (`BACKUP` role) is mapped on `CS`/`NDR` to cover weekly offs cleanly. **Verve Activewear (`VER`)** intentionally has no pre-assigned backup so the default dataset immediately demonstrates single-resource leave gap detection and one-click backup resolution.
- **Shift & Streak Rules**: Shifts are modeled as `DAY`, `AFTERNOON`, `NIGHT`, or `GENERAL`; 7 consecutive working days without a rest day trigger a `WARNING`.
- **Direct Operational Access**: No login wall blocks the workspace—opening `/` loads the live dashboard backed by PostgreSQL persistence.

---

## Tell Us How You Think

### 1. How did you model employees, brands, processes, pods, and their relationships?
In a D2C operations agency, the tricky part isn't storing people or clients—it's that working calendars belong to a **brand + process** combination while employees wear different hats across accounts. So I structured the PostgreSQL schema around four clean layers:

- **Pods (`pods`)** group related brands and specialists under a designated Pod Lead (`lead_employee_id`).
- **Employees (`employees`)** hold shift type (`DAY`, `AFTERNOON`, `NIGHT`, `GENERAL`), weekly-off pattern (`1_DAY_OFF`, `2_DAYS_OFF`, `ALTERNATE_SAT_SUN`), preferred off day, max concurrent brand limit, and qualified process skills.
- **Brands (`brands`) & Processes (`processes`)** are joined via **`brand_process_rules`**, keyed by `(brand_id, process_id)`. Putting the calendar mode, weekday/weekend staffing minimums, and day-of-week overrides on that join table is what allows one brand to run Customer Support 365 days a year while keeping Retention on weekdays only.
- **Resource Allocations (`employee_assignments`)** map `(employee_id, brand_id, process_id)` with an explicit `PRIMARY`, `SHARED`, or `BACKUP` role and allocation percentage. That single model supports dedicated 1-person brands, 3-person enterprise brands with separate or overlapping processes, and multi-brand specialists without hardcoding anything.

### 2. How does your system generate a roster and determine whether it satisfies the required constraints?
Generation and validation are intentionally decoupled in `src/lib/engine/scheduler.ts` so the system never assumes its own output is valid without checking:

1. **Lock Non-Negotiables**: `generateMonthlyRoster` first locks approved leaves, comp-offs, unavailability (`availability_entries`), and public holidays where none of an employee's assigned processes operate.
2. **Coverage-First Weekly Off Placement**: Walking calendar week by week, the solver scores every candidate day in that week by calculating `computeCoverageShortfallCost`—how many assigned `(brand, process)` SLAs would drop below minimum staffing if that person took that day off. Zero-shortfall days strictly outrank personal off-day preferences (`preferredWeeklyOffDay`), and peer off-days on the same brand are penalized so shared teammates don't pick the same day off.
3. **Dynamic Duty & Backup Assignment**: On working days, `PRIMARY` and `SHARED` staff cover their operating processes, while `BACKUP` floaters step in automatically whenever base coverage falls below `requiredCount`.
4. **Independent Validation (`validateRoster`)**: After generation—and after every manual edit, leave entry, or rule change—`validateRoster` audits every operating `(brand, process, date)` cell and every employee's shift compatibility, brand load, and consecutive work streak from scratch to verify compliance or surface exact conflicts.

### 3. How did you handle the difference between single-resource brands and brands with multiple employees?
There are no special-case `if (singleEmployee)` branches in the scheduler—everything comes out of `requiredCount` vs active assignments on `(brand, process)`:

- **Single-resource brands (80% of the portfolio)**: Because only one `PRIMARY` specialist is mapped, taking a weekly off on an operating day produces an immediate coverage deficit unless a `BACKUP` is mapped or the brand is closed that day. The solver naturally steers that person's weekly off onto closed days (like Sundays on `SUNDAYS_AND_HOLIDAYS_OFF` accounts) or days covered by a pod `BACKUP` floater on 365-day accounts.
- **Multi-employee brands (20% of the portfolio)**: Where 2 or 3 specialists divide processes or share a 2-person `CS` queue, the solver tracks peer availability on each day (`countPeersAlreadyOff`) and staggers weekly offs across `PRIMARY`, `SHARED`, and `BACKUP` staff so weekday minimums (e.g., 2) and weekend minimums (e.g., 1) stay covered continuously.

### 4. What happens when an employee manages all processes for a brand but is unavailable on a required working day?
When an absence is logged—whether planned beforehand or added unexpectedly after a roster is already generated—`addAvailabilityAndEvaluateImpact` updates that employee's cells across the date range, clears their active brand duties on those days, and re-runs `validateRoster`.

Because no active primary or shared specialist remains on that single-resource brand's operating days, the validator immediately emits a `CRITICAL` `UNCOVERED_BRAND_SINGLE_RESOURCE` alert naming the brand, every affected process, and the exact dates. It marks the month `NEEDS_REVIEW`, blocks accidental publishing, logs the impact in `roster_change_logs`, and generates ranked replacement options (prioritizing same-pod cross-trained floaters, the Pod Lead, and available staff with compatible shifts and spare brand capacity) that the manager can apply in one click.

### 5. How does your system handle conflicting requirements or insufficient staffing?
The system separates **hard constraints** (client minimum staffing on operating days, approved leaves, shift compatibility) from **soft preferences** (an employee's preferred weekly-off day):

- When a preference clashes with mandatory client coverage—such as `Kunal Chauhan` preferring Wednesday off on `Miraya Ayurveda` while the brand operates Mon–Sat with only one specialist—the solver moves his off day to Sunday and attaches an `INFO` (`PREFERENCE_OVERRIDDEN`) notice explaining why.
- When **no** valid schedule satisfies staffing (for example, a single-owner account has planned leave with no backup assigned, or someone takes emergency leave mid-month), the system never hides the shortfall. It flags the affected brand-process cells in red, keeps the roster in `NEEDS_REVIEW`, blocks `POST /api/roster/publish` with HTTP `409`, and puts actionable resolution options directly in the **Conflicts & Changes** desk and Brand-Wise matrix.

### 6. Which parts of the process did you automate, and which did you leave under human control? Why?
- **Automated**: Evaluating heterogeneous brand/process calendars against public holidays, placing and staggering weekly offs without breaking coverage, activating pre-assigned `BACKUP` floaters during absences, re-evaluating coverage across all affected brands when leaves change post-generation, and ranking potential replacement staff.
- **Kept Under Human Control**: Publishing the roster, overriding individual cells manually, choosing which colleague steps in (or whether to override a weekly off with a future comp-off) to resolve a gap, and editing client SLAs. Automation is great at catching math and calendar conflicts across 30+ people, but an operations manager holds real-world context—burnout, client rapport, and exceptional approvals—that software shouldn't override silently.

### 7. If the company doubled its team and brand count, what would you change about your solution?
At 60–100+ employees and 40+ brands, the scheduling rules still apply cleanly, so I would focus on two scaling improvements:

1. **Database Write & Read Path**: Replace individual row inserts in `generateAndSaveMonthlyRoster` with batched multi-row `UNNEST` upserts, and persist a materialized `roster_conflicts` / coverage summary snapshot per `roster_run` so opening the dashboard doesn't re-validate 3,000+ employee-day cells on every page load.
2. **Fairness Refinement Pass**: Follow the greedy weekly placement with a lightweight local-search / swap refinement step to balance weekend and holiday off equity across pods over rolling multi-month windows.

### 8. If you had one additional week to work on this, what would you improve first?
1. **Comp-Off & Weekend Fairness Ledger**: Automatically credit a comp-off balance whenever a manager overrides an employee's weekly off to cover an emergency gap, and track weekend-off fairness across pods.
2. **Pre-Commit What-If Diffing & Shift Swaps**: Show a side-by-side coverage impact diff before saving a leave or rule change, and let pod leads initiate two-way shift swaps cleanly.
3. **Browser E2E Suite in CI**: Add Playwright tests against a containerized PostgreSQL database to verify the interactive matrices and CSV exports end-to-end on every commit.
