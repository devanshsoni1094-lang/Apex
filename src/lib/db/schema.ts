import type { SqlExecutor } from './client';

export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS system_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS pods (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    lead_employee_id TEXT,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    employee_code TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    role_title TEXT NOT NULL,
    is_pod_lead BOOLEAN NOT NULL DEFAULT FALSE,
    pod_id TEXT NOT NULL REFERENCES pods(id) ON DELETE RESTRICT,
    shift_type TEXT NOT NULL DEFAULT 'DAY',
    preferred_weekly_off_day INTEGER,
    secondary_weekly_off_day INTEGER,
    weekly_off_pattern TEXT NOT NULL DEFAULT '1_DAY_OFF',
    max_weekly_hours INTEGER NOT NULL DEFAULT 48,
    max_concurrent_brands INTEGER NOT NULL DEFAULT 3,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    skills_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS brands (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    pod_id TEXT NOT NULL REFERENCES pods(id) ON DELETE RESTRICT,
    tier TEXT NOT NULL DEFAULT 'CORE',
    default_calendar_type TEXT NOT NULL DEFAULT '365_DAYS',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS processes (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    default_shift_type TEXT NOT NULL DEFAULT 'DAY',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS brand_process_rules (
    id TEXT PRIMARY KEY,
    brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
    calendar_mode TEXT NOT NULL,
    min_coverage_weekday INTEGER NOT NULL DEFAULT 1,
    min_coverage_weekend INTEGER NOT NULL DEFAULT 1,
    day_overrides_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    required_shift_type TEXT NOT NULL DEFAULT 'DAY',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    UNIQUE(brand_id, process_id)
  );`,
  `CREATE TABLE IF NOT EXISTS employee_assignments (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    brand_id TEXT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    process_id TEXT NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
    allocation_role TEXT NOT NULL DEFAULT 'PRIMARY',
    allocation_pct INTEGER NOT NULL DEFAULT 100,
    effective_from TEXT,
    effective_to TEXT,
    UNIQUE(employee_id, brand_id, process_id)
  );`,
  `CREATE TABLE IF NOT EXISTS public_holidays (
    id TEXT PRIMARY KEY,
    holiday_date TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'NATIONAL',
    applies_to_365 BOOLEAN NOT NULL DEFAULT FALSE
  );`,
  `CREATE TABLE IF NOT EXISTS availability_entries (
    id TEXT PRIMARY KEY,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    entry_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'APPROVED',
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS roster_runs (
    id TEXT PRIMARY KEY,
    month_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'DRAFT',
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    notes TEXT NOT NULL DEFAULT ''
  );`,
  `CREATE TABLE IF NOT EXISTS roster_entries (
    id TEXT PRIMARY KEY,
    roster_run_id TEXT NOT NULL REFERENCES roster_runs(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    work_date TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    shift_type TEXT NOT NULL DEFAULT 'DAY',
    covered_duties_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_manual_override BOOLEAN NOT NULL DEFAULT FALSE,
    override_note TEXT,
    flags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    UNIQUE(roster_run_id, work_date, employee_id)
  );`,
  `CREATE TABLE IF NOT EXISTS roster_change_logs (
    id TEXT PRIMARY KEY,
    month_key TEXT NOT NULL,
    change_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    affected_dates_count INTEGER NOT NULL DEFAULT 0,
    affected_brands_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_employees_pod ON employees(pod_id);`,
  `CREATE INDEX IF NOT EXISTS idx_brands_pod ON brands(pod_id);`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_emp ON employee_assignments(employee_id);`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_brand ON employee_assignments(brand_id);`,
  `CREATE INDEX IF NOT EXISTS idx_availability_emp_dates ON availability_entries(employee_id, start_date, end_date);`,
  `CREATE INDEX IF NOT EXISTS idx_roster_entries_month_emp ON roster_entries(month_key, employee_id);`,
  `CREATE INDEX IF NOT EXISTS idx_roster_entries_date ON roster_entries(work_date);`,
];

export async function migrateSchema(exec: SqlExecutor): Promise<void> {
  for (const stmt of SCHEMA_STATEMENTS) {
    await exec.query(stmt);
  }
}
