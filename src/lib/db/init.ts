import { getDbExecutor, resolvePostgresConnection, type SqlExecutor } from './client';
import { migrateSchema } from './schema';
import { buildSeedBundle } from './seed-data';
import { generateMonthlyRoster } from '../engine/scheduler';
import { getCurrentMonthKey } from '../engine/date-utils';

declare global {
  // eslint-disable-next-line no-var
  var __apexBlastInitialized: boolean | undefined;
  // eslint-disable-next-line no-var
  var __apexBlastInitPromise: Promise<{ initializedAt: string; seeded: boolean }> | undefined;
}

export async function initializeDatabaseWithExecutor(
  exec: SqlExecutor,
  monthKey: string = getCurrentMonthKey()
): Promise<{ initializedAt: string; seeded: boolean }> {
  return exec.withTransaction(async (tx) => {
    // Advisory transaction lock guarantees safe concurrent serverless cold-start migrations/seeding
    await tx.query('SELECT pg_advisory_xact_lock(94827101)');

    await migrateSchema(tx);

    const metaRes = await tx.query<{ value: string }>(
      `SELECT value FROM system_meta WHERE key = 'initial_seed_v1'`
    );
    const empCountRes = await tx.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM employees`
    );

    const alreadySeeded =
      metaRes.rows.length > 0 || (empCountRes.rows[0]?.cnt ?? 0) > 0;

    if (alreadySeeded) {
      const initAtRes = await tx.query<{ value: string }>(
        `SELECT value FROM system_meta WHERE key = 'initialized_at'`
      );
      const initializedAt =
        initAtRes.rows[0]?.value ?? new Date().toISOString();

      await tx.query(
        `INSERT INTO system_meta (key, value) VALUES ('initial_seed_v1', 'true') ON CONFLICT (key) DO NOTHING`
      );
      await tx.query(
        `INSERT INTO system_meta (key, value) VALUES ('initialized_at', $1) ON CONFLICT (key) DO NOTHING`,
        [initializedAt]
      );

      return { initializedAt, seeded: false };
    }

    const bundle = buildSeedBundle(monthKey);
    const initializedAt = new Date().toISOString();

    for (const pod of bundle.pods) {
      await tx.query(
        `INSERT INTO pods (id, code, name, lead_employee_id, description, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [pod.id, pod.code, pod.name, pod.leadEmployeeId, pod.description, pod.createdAt]
      );
    }

    for (const emp of bundle.employees) {
      await tx.query(
        `INSERT INTO employees (
          id, employee_code, full_name, email, role_title, is_pod_lead, pod_id,
          shift_type, preferred_weekly_off_day, secondary_weekly_off_day,
          weekly_off_pattern, max_weekly_hours, max_concurrent_brands,
          status, skills_json, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16)
        ON CONFLICT (id) DO NOTHING`,
        [
          emp.id,
          emp.employeeCode,
          emp.fullName,
          emp.email,
          emp.roleTitle,
          emp.isPodLead,
          emp.podId,
          emp.shiftType,
          emp.preferredWeeklyOffDay,
          emp.secondaryWeeklyOffDay,
          emp.weeklyOffPattern,
          emp.maxWeeklyHours,
          emp.maxConcurrentBrands,
          emp.status,
          JSON.stringify(emp.skills),
          emp.notes,
        ]
      );
    }

    for (const proc of bundle.processes) {
      await tx.query(
        `INSERT INTO processes (id, code, name, description, default_shift_type)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [proc.id, proc.code, proc.name, proc.description, proc.defaultShiftType]
      );
    }

    for (const brand of bundle.brands) {
      await tx.query(
        `INSERT INTO brands (id, code, name, category, pod_id, tier, default_calendar_type, status, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          brand.id,
          brand.code,
          brand.name,
          brand.category,
          brand.podId,
          brand.tier,
          brand.defaultCalendarType,
          brand.status,
          brand.notes,
        ]
      );
    }

    for (const rule of bundle.brandProcessRules) {
      await tx.query(
        `INSERT INTO brand_process_rules (
          id, brand_id, process_id, calendar_mode, min_coverage_weekday,
          min_coverage_weekend, day_overrides_json, required_shift_type, is_active
        ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
        ON CONFLICT (id) DO NOTHING`,
        [
          rule.id,
          rule.brandId,
          rule.processId,
          rule.calendarMode,
          rule.minCoverageWeekday,
          rule.minCoverageWeekend,
          JSON.stringify(rule.dayOverrides),
          rule.requiredShiftType,
          rule.isActive,
        ]
      );
    }

    for (const asgn of bundle.assignments) {
      await tx.query(
        `INSERT INTO employee_assignments (
          id, employee_id, brand_id, process_id, allocation_role,
          allocation_pct, effective_from, effective_to
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (id) DO NOTHING`,
        [
          asgn.id,
          asgn.employeeId,
          asgn.brandId,
          asgn.processId,
          asgn.allocationRole,
          asgn.allocationPct,
          asgn.effectiveFrom,
          asgn.effectiveTo,
        ]
      );
    }

    for (const hol of bundle.holidays) {
      await tx.query(
        `INSERT INTO public_holidays (id, holiday_date, name, scope, applies_to_365)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [hol.id, hol.holidayDate, hol.name, hol.scope, hol.appliesTo365]
      );
    }

    for (const av of bundle.availability) {
      await tx.query(
        `INSERT INTO availability_entries (
          id, employee_id, start_date, end_date, entry_type, status, reason, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (id) DO NOTHING`,
        [
          av.id,
          av.employeeId,
          av.startDate,
          av.endDate,
          av.entryType,
          av.status,
          av.reason,
          av.createdAt,
        ]
      );
    }

    // Generate initial current-month roster via real scheduling engine
    const rosterRunId = `run_${bundle.monthKey}`;
    const generated = generateMonthlyRoster({
      monthKey: bundle.monthKey,
      rosterRunId,
      employees: bundle.employees,
      brands: bundle.brands,
      processes: bundle.processes,
      brandProcessRules: bundle.brandProcessRules,
      assignments: bundle.assignments,
      holidays: bundle.holidays,
      availability: bundle.availability,
    });

    const criticalCount = generated.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    const runStatus = criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT';

    await tx.query(
      `INSERT INTO roster_runs (id, month_key, status, generated_at, notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (month_key) DO NOTHING`,
      [
        rosterRunId,
        bundle.monthKey,
        runStatus,
        initializedAt,
        'Initial baseline monthly roster generated automatically during database initialization.',
      ]
    );

    for (const entry of generated.entries) {
      await tx.query(
        `INSERT INTO roster_entries (
          id, roster_run_id, month_key, work_date, employee_id,
          status, shift_type, covered_duties_json, is_manual_override,
          override_note, flags_json
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb)
        ON CONFLICT (roster_run_id, work_date, employee_id) DO NOTHING`,
        [
          entry.id,
          entry.rosterRunId,
          entry.monthKey,
          entry.workDate,
          entry.employeeId,
          entry.status,
          entry.shiftType,
          JSON.stringify(entry.coveredDuties),
          entry.isManualOverride,
          entry.overrideNote,
          JSON.stringify(entry.flags),
        ]
      );
    }

    await tx.query(
      `INSERT INTO roster_change_logs (
        id, month_key, change_type, summary, affected_dates_count, affected_brands_count, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (id) DO NOTHING`,
      [
        `log_init_${bundle.monthKey}`,
        bundle.monthKey,
        'ROSTER_GENERATED',
        `Initialized baseline roster for ${bundle.monthKey} across ${bundle.employees.length} employees and ${bundle.brands.length} D2C brands (${criticalCount} critical coverage alerts flagged).`,
        generated.entries.length,
        bundle.brands.length,
        initializedAt,
      ]
    );

    await tx.query(
      `INSERT INTO system_meta (key, value) VALUES ('initial_seed_v1', 'true') ON CONFLICT (key) DO NOTHING`
    );
    await tx.query(
      `INSERT INTO system_meta (key, value) VALUES ('initialized_at', $1) ON CONFLICT (key) DO NOTHING`,
      [initializedAt]
    );

    return { initializedAt, seeded: true };
  });
}

export async function ensureDatabaseInitialized(): Promise<{
  connected: boolean;
  provider: string;
  initializedAt: string | null;
  matchedEnvKey: string | null;
  error?: string;
}> {
  const { url: conn, envKey } = resolvePostgresConnection();
  if (!conn) {
    return {
      connected: false,
      provider: 'PostgreSQL (Unconfigured)',
      initializedAt: null,
      matchedEnvKey: null,
      error:
        'DATABASE_URL / POSTGRES_URL is not configured on this deployment. Attach Neon Postgres (or Supabase) in Vercel Storage and redeploy.',
    };
  }

  const provider = conn.includes('neon.tech')
    ? 'Neon PostgreSQL'
    : conn.includes('supabase')
    ? 'Supabase PostgreSQL'
    : conn.includes('localhost') || conn.includes('127.0.0.1')
    ? 'Local PostgreSQL'
    : 'Managed PostgreSQL';

  try {
    if (!global.__apexBlastInitPromise) {
      const exec = getDbExecutor();
      global.__apexBlastInitPromise = initializeDatabaseWithExecutor(exec)
        .then((res) => {
          global.__apexBlastInitialized = true;
          return res;
        })
        .catch((err) => {
          global.__apexBlastInitialized = false;
          global.__apexBlastInitPromise = undefined;
          throw err;
        });
    }

    const result = await global.__apexBlastInitPromise;
    return {
      connected: true,
      provider,
      initializedAt: result.initializedAt,
      matchedEnvKey: envKey,
    };
  } catch (err) {
    global.__apexBlastInitPromise = undefined;
    global.__apexBlastInitialized = false;
    return {
      connected: false,
      provider,
      initializedAt: null,
      matchedEnvKey: envKey,
      error: err instanceof Error ? err.message : 'Failed to initialize PostgreSQL database',
    };
  }
}
