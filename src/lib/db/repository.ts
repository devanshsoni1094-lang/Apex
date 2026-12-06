import crypto from 'node:crypto';
import type {
  AllocationRole,
  AvailabilityEntry,
  AvailabilityStatus,
  AvailabilityType,
  Brand,
  BrandProcessRule,
  CalendarMode,
  CoveredDuty,
  Employee,
  EmployeeAssignment,
  Pod,
  ProcessType,
  PublicHoliday,
  RosterChangeLog,
  RosterDayStatus,
  RosterEntry,
  RosterRun,
  ShiftType,
  WeeklyOffPattern,
  WorkspaceSnapshot,
} from '../types';
import { getCurrentMonthKey, getDaysInMonth } from '../engine/date-utils';
import {
  evaluateOperatingDay,
  generateMonthlyRoster,
  isAssignmentEffectiveOnDate,
  mapAvailabilityToStatus,
  validateRoster,
} from '../engine/scheduler';
import { getDbExecutor, type SqlExecutor } from './client';
import { ensureDatabaseInitialized } from './init';

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? '');
}

function parseJsonArray<T>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject<T extends Record<string, number>>(val: unknown): T {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as T;
  }
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === 'object' ? parsed : ({} as T);
    } catch {
      return {} as T;
    }
  }
  return {} as T;
}

async function resolveExecutor(exec?: SqlExecutor): Promise<SqlExecutor> {
  if (exec) return exec;
  const health = await ensureDatabaseInitialized();
  if (!health.connected) {
    throw new Error(health.error || 'Database is not connected.');
  }
  return getDbExecutor();
}

export async function loadCoreEntities(exec: SqlExecutor) {
  const [podsRes, empRes, procRes, brandRes, ruleRes, asgnRes, holRes, availRes, runsRes, logsRes] =
    await Promise.all([
      exec.query(`SELECT * FROM pods ORDER BY code ASC`),
      exec.query(`SELECT * FROM employees ORDER BY employee_code ASC`),
      exec.query(`SELECT * FROM processes ORDER BY code ASC`),
      exec.query(`SELECT * FROM brands ORDER BY name ASC`),
      exec.query(`SELECT * FROM brand_process_rules ORDER BY brand_id ASC, process_id ASC`),
      exec.query(`SELECT * FROM employee_assignments ORDER BY brand_id ASC, allocation_role ASC`),
      exec.query(`SELECT * FROM public_holidays ORDER BY holiday_date ASC`),
      exec.query(`SELECT * FROM availability_entries ORDER BY start_date DESC, created_at DESC`),
      exec.query(`SELECT * FROM roster_runs ORDER BY month_key DESC`),
      exec.query(`SELECT * FROM roster_change_logs ORDER BY created_at DESC LIMIT 40`),
    ]);

  const pods: Pod[] = podsRes.rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    leadEmployeeId: r.lead_employee_id ? String(r.lead_employee_id) : null,
    description: String(r.description ?? ''),
    createdAt: toIso(r.created_at),
  }));

  const employees: Employee[] = empRes.rows.map((r) => ({
    id: String(r.id),
    employeeCode: String(r.employee_code),
    fullName: String(r.full_name),
    email: String(r.email),
    roleTitle: String(r.role_title),
    isPodLead: Boolean(r.is_pod_lead),
    podId: String(r.pod_id),
    shiftType: String(r.shift_type) as ShiftType,
    preferredWeeklyOffDay:
      r.preferred_weekly_off_day === null || r.preferred_weekly_off_day === undefined
        ? null
        : Number(r.preferred_weekly_off_day),
    secondaryWeeklyOffDay:
      r.secondary_weekly_off_day === null || r.secondary_weekly_off_day === undefined
        ? null
        : Number(r.secondary_weekly_off_day),
    weeklyOffPattern: String(r.weekly_off_pattern) as WeeklyOffPattern,
    maxWeeklyHours: Number(r.max_weekly_hours),
    maxConcurrentBrands: Number(r.max_concurrent_brands),
    status: String(r.status) as 'ACTIVE' | 'INACTIVE',
    skills: parseJsonArray<string>(r.skills_json),
    notes: String(r.notes ?? ''),
  }));

  const processes: ProcessType[] = procRes.rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    description: String(r.description ?? ''),
    defaultShiftType: String(r.default_shift_type) as ShiftType,
  }));

  const brands: Brand[] = brandRes.rows.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    category: String(r.category),
    podId: String(r.pod_id),
    tier: String(r.tier) as Brand['tier'],
    defaultCalendarType: String(r.default_calendar_type) as CalendarMode,
    status: String(r.status) as Brand['status'],
    notes: String(r.notes ?? ''),
  }));

  const brandProcessRules: BrandProcessRule[] = ruleRes.rows.map((r) => ({
    id: String(r.id),
    brandId: String(r.brand_id),
    processId: String(r.process_id),
    calendarMode: String(r.calendar_mode) as CalendarMode,
    minCoverageWeekday: Number(r.min_coverage_weekday),
    minCoverageWeekend: Number(r.min_coverage_weekend),
    dayOverrides: parseJsonObject<Record<string, number>>(r.day_overrides_json),
    requiredShiftType: String(r.required_shift_type) as ShiftType,
    isActive: Boolean(r.is_active),
  }));

  const assignments: EmployeeAssignment[] = asgnRes.rows.map((r) => ({
    id: String(r.id),
    employeeId: String(r.employee_id),
    brandId: String(r.brand_id),
    processId: String(r.process_id),
    allocationRole: String(r.allocation_role) as AllocationRole,
    allocationPct: Number(r.allocation_pct),
    effectiveFrom: r.effective_from ? String(r.effective_from) : null,
    effectiveTo: r.effective_to ? String(r.effective_to) : null,
  }));

  const holidays: PublicHoliday[] = holRes.rows.map((r) => ({
    id: String(r.id),
    holidayDate: String(r.holiday_date),
    name: String(r.name),
    scope: String(r.scope) as PublicHoliday['scope'],
    appliesTo365: Boolean(r.applies_to_365),
  }));

  const availability: AvailabilityEntry[] = availRes.rows.map((r) => ({
    id: String(r.id),
    employeeId: String(r.employee_id),
    startDate: String(r.start_date),
    endDate: String(r.end_date),
    entryType: String(r.entry_type) as AvailabilityType,
    status: String(r.status) as AvailabilityStatus,
    reason: String(r.reason ?? ''),
    createdAt: toIso(r.created_at),
  }));

  const rosterRuns: RosterRun[] = runsRes.rows.map((r) => ({
    id: String(r.id),
    monthKey: String(r.month_key),
    status: String(r.status) as RosterRun['status'],
    generatedAt: toIso(r.generated_at),
    publishedAt: r.published_at ? toIso(r.published_at) : null,
    notes: String(r.notes ?? ''),
  }));

  const changeLogs: RosterChangeLog[] = logsRes.rows.map((r) => ({
    id: String(r.id),
    monthKey: String(r.month_key),
    changeType: String(r.change_type) as RosterChangeLog['changeType'],
    summary: String(r.summary),
    affectedDatesCount: Number(r.affected_dates_count),
    affectedBrandsCount: Number(r.affected_brands_count),
    createdAt: toIso(r.created_at),
  }));

  return {
    pods,
    employees,
    processes,
    brands,
    brandProcessRules,
    assignments,
    holidays,
    availability,
    rosterRuns,
    changeLogs,
  };
}

export async function loadRosterEntriesForMonth(
  monthKey: string,
  exec: SqlExecutor
): Promise<RosterEntry[]> {
  const res = await exec.query(
    `SELECT * FROM roster_entries WHERE month_key = $1 ORDER BY work_date ASC, employee_id ASC`,
    [monthKey]
  );

  return res.rows.map((r) => ({
    id: String(r.id),
    rosterRunId: String(r.roster_run_id),
    monthKey: String(r.month_key),
    workDate: String(r.work_date),
    employeeId: String(r.employee_id),
    status: String(r.status) as RosterDayStatus,
    shiftType: String(r.shift_type) as ShiftType,
    coveredDuties: parseJsonArray<CoveredDuty>(r.covered_duties_json),
    isManualOverride: Boolean(r.is_manual_override),
    overrideNote: r.override_note ? String(r.override_note) : null,
    flags: parseJsonArray<string>(r.flags_json),
  }));
}

export async function loadWorkspaceSnapshot(
  requestedMonthKey?: string,
  execOverride?: SqlExecutor
): Promise<WorkspaceSnapshot> {
  let dbHealth: WorkspaceSnapshot['dbHealth'] = {
    connected: true,
    provider: 'PostgreSQL',
    initializedAt: null,
  };

  let exec = execOverride;
  if (!exec) {
    const health = await ensureDatabaseInitialized();
    dbHealth = health;
    if (!health.connected) {
      return {
        pods: [],
        employees: [],
        brands: [],
        processes: [],
        brandProcessRules: [],
        assignments: [],
        holidays: [],
        availability: [],
        rosterRuns: [],
        activeMonth: requestedMonthKey || getCurrentMonthKey(),
        rosterEntries: [],
        conflicts: [],
        coverageMatrix: [],
        changeLogs: [],
        dbHealth,
      };
    }
    exec = getDbExecutor();
  }

  const core = await loadCoreEntities(exec);
  const activeMonth =
    requestedMonthKey ||
    core.rosterRuns[0]?.monthKey ||
    getCurrentMonthKey();

  const rosterEntries = await loadRosterEntriesForMonth(activeMonth, exec);

  const validation =
    rosterEntries.length > 0
      ? validateRoster({
          monthKey: activeMonth,
          entries: rosterEntries,
          employees: core.employees,
          brands: core.brands,
          processes: core.processes,
          brandProcessRules: core.brandProcessRules,
          assignments: core.assignments,
          holidays: core.holidays,
          availability: core.availability,
        })
      : { conflicts: [], coverageMatrix: [] };

  return {
    ...core,
    activeMonth,
    rosterEntries,
    conflicts: validation.conflicts,
    coverageMatrix: validation.coverageMatrix,
    dbHealth,
  };
}

export async function createEmployee(
  input: Omit<Employee, 'id'>,
  execOverride?: SqlExecutor
): Promise<Employee> {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('emp');

  await exec.query(
    `INSERT INTO employees (
      id, employee_code, full_name, email, role_title, is_pod_lead, pod_id,
      shift_type, preferred_weekly_off_day, secondary_weekly_off_day,
      weekly_off_pattern, max_weekly_hours, max_concurrent_brands,
      status, skills_json, notes
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16)`,
    [
      id,
      input.employeeCode.trim().toUpperCase(),
      input.fullName.trim(),
      input.email.trim(),
      input.roleTitle.trim(),
      input.isPodLead,
      input.podId,
      input.shiftType,
      input.preferredWeeklyOffDay,
      input.secondaryWeeklyOffDay,
      input.weeklyOffPattern,
      input.maxWeeklyHours,
      input.maxConcurrentBrands,
      input.status,
      JSON.stringify(input.skills),
      input.notes,
    ]
  );

  if (input.isPodLead) {
    await exec.query(`UPDATE pods SET lead_employee_id = $1 WHERE id = $2`, [id, input.podId]);
  }

  return { id, ...input, employeeCode: input.employeeCode.trim().toUpperCase() };
}

export async function updateEmployee(
  id: string,
  patch: Partial<Omit<Employee, 'id'>>,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  const existingRes = await exec.query(`SELECT * FROM employees WHERE id = $1`, [id]);
  if (existingRes.rows.length === 0) {
    throw new Error(`Employee "${id}" not found.`);
  }
  const row = existingRes.rows[0];

  const merged = {
    employeeCode: (patch.employeeCode ?? String(row.employee_code)).trim().toUpperCase(),
    fullName: (patch.fullName ?? String(row.full_name)).trim(),
    email: (patch.email ?? String(row.email)).trim(),
    roleTitle: (patch.roleTitle ?? String(row.role_title)).trim(),
    isPodLead: patch.isPodLead ?? Boolean(row.is_pod_lead),
    podId: patch.podId ?? String(row.pod_id),
    shiftType: patch.shiftType ?? String(row.shift_type),
    preferredWeeklyOffDay:
      patch.preferredWeeklyOffDay !== undefined
        ? patch.preferredWeeklyOffDay
        : row.preferred_weekly_off_day === null
        ? null
        : Number(row.preferred_weekly_off_day),
    secondaryWeeklyOffDay:
      patch.secondaryWeeklyOffDay !== undefined
        ? patch.secondaryWeeklyOffDay
        : row.secondary_weekly_off_day === null
        ? null
        : Number(row.secondary_weekly_off_day),
    weeklyOffPattern: patch.weeklyOffPattern ?? String(row.weekly_off_pattern),
    maxWeeklyHours: patch.maxWeeklyHours ?? Number(row.max_weekly_hours),
    maxConcurrentBrands: patch.maxConcurrentBrands ?? Number(row.max_concurrent_brands),
    status: patch.status ?? String(row.status),
    skills: patch.skills ?? parseJsonArray<string>(row.skills_json),
    notes: patch.notes ?? String(row.notes ?? ''),
  };

  await exec.query(
    `UPDATE employees SET
      employee_code = $2,
      full_name = $3,
      email = $4,
      role_title = $5,
      is_pod_lead = $6,
      pod_id = $7,
      shift_type = $8,
      preferred_weekly_off_day = $9,
      secondary_weekly_off_day = $10,
      weekly_off_pattern = $11,
      max_weekly_hours = $12,
      max_concurrent_brands = $13,
      status = $14,
      skills_json = $15::jsonb,
      notes = $16
    WHERE id = $1`,
    [
      id,
      merged.employeeCode,
      merged.fullName,
      merged.email,
      merged.roleTitle,
      merged.isPodLead,
      merged.podId,
      merged.shiftType,
      merged.preferredWeeklyOffDay,
      merged.secondaryWeeklyOffDay,
      merged.weeklyOffPattern,
      merged.maxWeeklyHours,
      merged.maxConcurrentBrands,
      merged.status,
      JSON.stringify(merged.skills),
      merged.notes,
    ]
  );

  if (merged.isPodLead) {
    await exec.query(`UPDATE pods SET lead_employee_id = $1 WHERE id = $2`, [id, merged.podId]);
  }
}

export async function deleteEmployee(id: string, execOverride?: SqlExecutor): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  await exec.withTransaction(async (tx) => {
    await tx.query(`UPDATE pods SET lead_employee_id = NULL WHERE lead_employee_id = $1`, [id]);
    await tx.query(`DELETE FROM employees WHERE id = $1`, [id]);
  });
}

export async function createPod(
  input: Omit<Pod, 'id' | 'createdAt'>,
  execOverride?: SqlExecutor
): Promise<Pod> {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('pod');
  const createdAt = new Date().toISOString();

  await exec.query(
    `INSERT INTO pods (id, code, name, lead_employee_id, description, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      id,
      input.code.trim().toUpperCase(),
      input.name.trim(),
      input.leadEmployeeId || null,
      input.description,
      createdAt,
    ]
  );

  if (input.leadEmployeeId) {
    await exec.query(`UPDATE employees SET is_pod_lead = TRUE, pod_id = $1 WHERE id = $2`, [
      id,
      input.leadEmployeeId,
    ]);
  }

  return { id, ...input, code: input.code.trim().toUpperCase(), createdAt };
}

export async function updatePod(
  id: string,
  patch: Partial<Omit<Pod, 'id' | 'createdAt'>>,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  const res = await exec.query(`SELECT * FROM pods WHERE id = $1`, [id]);
  if (res.rows.length === 0) throw new Error(`Pod "${id}" not found.`);
  const row = res.rows[0];

  const name = patch.name !== undefined ? patch.name.trim() : String(row.name);
  const code = patch.code !== undefined ? patch.code.trim().toUpperCase() : String(row.code);
  const leadEmployeeId =
    patch.leadEmployeeId !== undefined
      ? patch.leadEmployeeId
      : row.lead_employee_id
      ? String(row.lead_employee_id)
      : null;
  const description = patch.description ?? String(row.description ?? '');

  await exec.query(
    `UPDATE pods SET code = $2, name = $3, lead_employee_id = $4, description = $5 WHERE id = $1`,
    [id, code, name, leadEmployeeId, description]
  );

  if (leadEmployeeId) {
    await exec.query(`UPDATE employees SET is_pod_lead = TRUE WHERE id = $1`, [leadEmployeeId]);
  }
}

export async function createProcess(
  input: Omit<ProcessType, 'id'>,
  execOverride?: SqlExecutor
): Promise<ProcessType> {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('proc');
  const code = input.code.trim().toUpperCase();
  await exec.query(
    `INSERT INTO processes (id, code, name, description, default_shift_type)
     VALUES ($1,$2,$3,$4,$5)`,
    [id, code, input.name.trim(), input.description, input.defaultShiftType]
  );
  return { id, ...input, code };
}

export async function createBrand(
  input: Omit<Brand, 'id'> & {
    initialRules?: Array<{
      processId: string;
      calendarMode: CalendarMode;
      minCoverageWeekday: number;
      minCoverageWeekend: number;
      requiredShiftType: ShiftType;
    }>;
  },
  execOverride?: SqlExecutor
): Promise<Brand> {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('brand');
  const code = input.code.trim().toUpperCase();

  await exec.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO brands (id, code, name, category, pod_id, tier, default_calendar_type, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        code,
        input.name.trim(),
        input.category.trim(),
        input.podId,
        input.tier,
        input.defaultCalendarType,
        input.status,
        input.notes,
      ]
    );

    if (input.initialRules && input.initialRules.length > 0) {
      for (const r of input.initialRules) {
        await tx.query(
          `INSERT INTO brand_process_rules (
            id, brand_id, process_id, calendar_mode, min_coverage_weekday,
            min_coverage_weekend, day_overrides_json, required_shift_type, is_active
          ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)`,
          [
            makeId('rule'),
            id,
            r.processId,
            r.calendarMode,
            r.minCoverageWeekday,
            r.minCoverageWeekend,
            '{}',
            r.requiredShiftType,
            true,
          ]
        );
      }
    }
  });

  return {
    id,
    code,
    name: input.name.trim(),
    category: input.category.trim(),
    podId: input.podId,
    tier: input.tier,
    defaultCalendarType: input.defaultCalendarType,
    status: input.status,
    notes: input.notes,
  };
}

export async function updateBrand(
  id: string,
  patch: Partial<Omit<Brand, 'id'>>,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  const res = await exec.query(`SELECT * FROM brands WHERE id = $1`, [id]);
  if (res.rows.length === 0) throw new Error(`Brand "${id}" not found.`);
  const row = res.rows[0];

  await exec.query(
    `UPDATE brands SET
      code = $2, name = $3, category = $4, pod_id = $5,
      tier = $6, default_calendar_type = $7, status = $8, notes = $9
    WHERE id = $1`,
    [
      id,
      (patch.code ?? String(row.code)).trim().toUpperCase(),
      (patch.name ?? String(row.name)).trim(),
      (patch.category ?? String(row.category)).trim(),
      patch.podId ?? String(row.pod_id),
      patch.tier ?? String(row.tier),
      patch.defaultCalendarType ?? String(row.default_calendar_type),
      patch.status ?? String(row.status),
      patch.notes ?? String(row.notes ?? ''),
    ]
  );
}

export async function upsertBrandProcessRule(
  input: Omit<BrandProcessRule, 'id'> & { id?: string },
  execOverride?: SqlExecutor
): Promise<BrandProcessRule> {
  const exec = await resolveExecutor(execOverride);
  const id = input.id || makeId('rule');

  await exec.query(
    `INSERT INTO brand_process_rules (
      id, brand_id, process_id, calendar_mode, min_coverage_weekday,
      min_coverage_weekend, day_overrides_json, required_shift_type, is_active
    ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
    ON CONFLICT (brand_id, process_id) DO UPDATE SET
      calendar_mode = EXCLUDED.calendar_mode,
      min_coverage_weekday = EXCLUDED.min_coverage_weekday,
      min_coverage_weekend = EXCLUDED.min_coverage_weekend,
      day_overrides_json = EXCLUDED.day_overrides_json,
      required_shift_type = EXCLUDED.required_shift_type,
      is_active = EXCLUDED.is_active`,
    [
      id,
      input.brandId,
      input.processId,
      input.calendarMode,
      input.minCoverageWeekday,
      input.minCoverageWeekend,
      JSON.stringify(input.dayOverrides ?? {}),
      input.requiredShiftType,
      input.isActive,
    ]
  );

  const rowRes = await exec.query(
    `SELECT * FROM brand_process_rules WHERE brand_id = $1 AND process_id = $2`,
    [input.brandId, input.processId]
  );
  const r = rowRes.rows[0];

  return {
    id: String(r.id),
    brandId: String(r.brand_id),
    processId: String(r.process_id),
    calendarMode: String(r.calendar_mode) as CalendarMode,
    minCoverageWeekday: Number(r.min_coverage_weekday),
    minCoverageWeekend: Number(r.min_coverage_weekend),
    dayOverrides: parseJsonObject<Record<string, number>>(r.day_overrides_json),
    requiredShiftType: String(r.required_shift_type) as ShiftType,
    isActive: Boolean(r.is_active),
  };
}

export async function deleteBrandProcessRule(
  id: string,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  await exec.query(`DELETE FROM brand_process_rules WHERE id = $1`, [id]);
}

export async function upsertAssignment(
  input: Omit<EmployeeAssignment, 'id'>,
  execOverride?: SqlExecutor
): Promise<EmployeeAssignment> {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('asg');

  await exec.query(
    `INSERT INTO employee_assignments (
      id, employee_id, brand_id, process_id, allocation_role,
      allocation_pct, effective_from, effective_to
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (employee_id, brand_id, process_id) DO UPDATE SET
      allocation_role = EXCLUDED.allocation_role,
      allocation_pct = EXCLUDED.allocation_pct,
      effective_from = EXCLUDED.effective_from,
      effective_to = EXCLUDED.effective_to`,
    [
      id,
      input.employeeId,
      input.brandId,
      input.processId,
      input.allocationRole,
      input.allocationPct,
      input.effectiveFrom,
      input.effectiveTo,
    ]
  );

  const res = await exec.query(
    `SELECT * FROM employee_assignments WHERE employee_id = $1 AND brand_id = $2 AND process_id = $3`,
    [input.employeeId, input.brandId, input.processId]
  );
  const r = res.rows[0];
  return {
    id: String(r.id),
    employeeId: String(r.employee_id),
    brandId: String(r.brand_id),
    processId: String(r.process_id),
    allocationRole: String(r.allocation_role) as AllocationRole,
    allocationPct: Number(r.allocation_pct),
    effectiveFrom: r.effective_from ? String(r.effective_from) : null,
    effectiveTo: r.effective_to ? String(r.effective_to) : null,
  };
}

export async function deleteAssignment(
  id: string,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  await exec.query(`DELETE FROM employee_assignments WHERE id = $1`, [id]);
}

export async function createHoliday(
  input: Omit<PublicHoliday, 'id'>,
  execOverride?: SqlExecutor
): Promise<PublicHoliday> {
  const exec = await resolveExecutor(execOverride);
  const id = `hol-${input.holidayDate}`;

  await exec.query(
    `INSERT INTO public_holidays (id, holiday_date, name, scope, applies_to_365)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (holiday_date) DO UPDATE SET
       name = EXCLUDED.name,
       scope = EXCLUDED.scope,
       applies_to_365 = EXCLUDED.applies_to_365`,
    [id, input.holidayDate, input.name.trim(), input.scope, input.appliesTo365]
  );

  return { id, ...input, name: input.name.trim() };
}

export async function deleteHoliday(id: string, execOverride?: SqlExecutor): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  await exec.query(`DELETE FROM public_holidays WHERE id = $1`, [id]);
}

export async function addAvailabilityAndEvaluateImpact(
  input: Omit<AvailabilityEntry, 'id' | 'createdAt'>,
  execOverride?: SqlExecutor
) {
  const exec = await resolveExecutor(execOverride);
  const id = makeId('avail');
  const createdAt = new Date().toISOString();

  return exec.withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO availability_entries (
        id, employee_id, start_date, end_date, entry_type, status, reason, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        id,
        input.employeeId,
        input.startDate,
        input.endDate,
        input.entryType,
        input.status,
        input.reason.trim(),
        createdAt,
      ]
    );

    const core = await loadCoreEntities(tx);
    const emp = core.employees.find((e) => e.id === input.employeeId);
    const empName = emp?.fullName ?? input.employeeId;

    // Identify all months spanned by [startDate, endDate] that already have generated roster runs
    const startMonth = input.startDate.slice(0, 7);
    const endMonth = input.endDate.slice(0, 7);
    const affectedRuns = core.rosterRuns.filter(
      (r) => r.monthKey >= startMonth && r.monthKey <= endMonth
    );

    let updatedEntriesCount = 0;
    const newlyExposedBrands = new Set<string>();
    let totalNewCriticalConflicts = 0;

    if (input.status === 'APPROVED') {
      const mappedStatus = mapAvailabilityToStatus({
        id,
        createdAt,
        ...input,
      });

      for (const run of affectedRuns) {
        const entriesRes = await tx.query(
          `SELECT * FROM roster_entries
           WHERE roster_run_id = $1 AND employee_id = $2
             AND work_date >= $3 AND work_date <= $4`,
          [run.id, input.employeeId, input.startDate, input.endDate]
        );

        for (const row of entriesRes.rows) {
          const workDate = String(row.work_date);
          let nextDuties: CoveredDuty[] = [];
          const nextFlags: string[] = [];

          if (mappedStatus === 'WORKING') {
            nextFlags.push('AVAILABILITY_OVERRIDE');
            const holidayMap = new Map(core.holidays.map((h) => [h.holidayDate, h]));
            const empAsgns = core.assignments.filter(
              (a) => a.employeeId === input.employeeId && isAssignmentEffectiveOnDate(a, workDate)
            );
            for (const asgn of empAsgns) {
              const brand = core.brands.find((b) => b.id === asgn.brandId);
              const proc = core.processes.find((p) => p.id === asgn.processId);
              const rule = core.brandProcessRules.find(
                (r) => r.brandId === asgn.brandId && r.processId === asgn.processId
              );
              if (!brand || !proc || !rule) continue;
              const op = evaluateOperatingDay(rule, brand, workDate, holidayMap);
              if (op.isOperatingDay) {
                nextDuties.push({
                  brandId: brand.id,
                  brandCode: brand.code,
                  brandName: brand.name,
                  processId: proc.id,
                  processCode: proc.code,
                  processName: proc.name,
                  allocationRole: asgn.allocationRole,
                });
              }
            }
          } else {
            nextDuties = [];
            nextFlags.push(input.entryType);
          }

          await tx.query(
            `UPDATE roster_entries
             SET status = $2,
                 covered_duties_json = $3::jsonb,
                 flags_json = $4::jsonb,
                 is_manual_override = TRUE,
                 override_note = $5
             WHERE id = $1`,
            [
              String(row.id),
              mappedStatus,
              JSON.stringify(nextDuties),
              JSON.stringify(nextFlags),
              `Updated from availability: ${input.entryType} (${input.reason || 'Logged post-generation'})`,
            ]
          );
          updatedEntriesCount += 1;
        }

        // Re-validate this month to capture newly exposed coverage gaps
        const monthEntries = await loadRosterEntriesForMonth(run.monthKey, tx);
        const validation = validateRoster({
          monthKey: run.monthKey,
          entries: monthEntries,
          employees: core.employees,
          brands: core.brands,
          processes: core.processes,
          brandProcessRules: core.brandProcessRules,
          assignments: core.assignments,
          holidays: core.holidays,
          availability: core.availability,
        });

        const impactedConflicts = validation.conflicts.filter(
          (c) =>
            c.severity === 'CRITICAL' &&
            c.workDate >= input.startDate &&
            c.workDate <= input.endDate
        );

        for (const c of impactedConflicts) {
          if (c.brandName) newlyExposedBrands.add(c.brandName);
        }
        totalNewCriticalConflicts += impactedConflicts.length;

        const hasAnyCritical = validation.conflicts.some((c) => c.severity === 'CRITICAL');
        await tx.query(`UPDATE roster_runs SET status = $2 WHERE id = $1`, [
          run.id,
          hasAnyCritical ? 'NEEDS_REVIEW' : run.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
        ]);

        const brandSummary =
          newlyExposedBrands.size > 0
            ? `Exposed ${impactedConflicts.length} coverage gap(s) across ${Array.from(newlyExposedBrands).join(', ')}.`
            : 'Remaining assigned team maintained required coverage (0 gaps exposed).';

        await tx.query(
          `INSERT INTO roster_change_logs (
            id, month_key, change_type, summary, affected_dates_count, affected_brands_count
          ) VALUES ($1,$2,$3,$4,$5,$6)`,
          [
            makeId('log'),
            run.monthKey,
            'AVAILABILITY_ADDED',
            `${empName} marked ${input.entryType.replace(/_/g, ' ')} (${input.startDate} to ${input.endDate}). ${brandSummary}`,
            updatedEntriesCount,
            newlyExposedBrands.size,
          ]
        );
      }
    }

    return {
      id,
      updatedEntriesCount,
      affectedBrands: Array.from(newlyExposedBrands),
      exposedCriticalConflicts: totalNewCriticalConflicts,
    };
  });
}

export async function deleteAvailability(
  id: string,
  execOverride?: SqlExecutor
): Promise<void> {
  const exec = await resolveExecutor(execOverride);
  await exec.query(`DELETE FROM availability_entries WHERE id = $1`, [id]);
}

export async function generateAndSaveMonthlyRoster(
  params: { monthKey: string; preserveManualOverrides?: boolean },
  execOverride?: SqlExecutor
) {
  const exec = await resolveExecutor(execOverride);
  const { monthKey, preserveManualOverrides = false } = params;

  return exec.withTransaction(async (tx) => {
    const core = await loadCoreEntities(tx);
    const existingEntries = preserveManualOverrides
      ? await loadRosterEntriesForMonth(monthKey, tx)
      : [];

    const existingRun = core.rosterRuns.find((r) => r.monthKey === monthKey);
    const rosterRunId = existingRun?.id ?? `run_${monthKey}`;

    const generated = generateMonthlyRoster({
      monthKey,
      rosterRunId,
      employees: core.employees,
      brands: core.brands,
      processes: core.processes,
      brandProcessRules: core.brandProcessRules,
      assignments: core.assignments,
      holidays: core.holidays,
      availability: core.availability,
      existingEntries,
      preserveManualOverrides,
    });

    const criticalCount = generated.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    const status = criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT';
    const nowIso = new Date().toISOString();

    await tx.query(
      `INSERT INTO roster_runs (id, month_key, status, generated_at, published_at, notes)
       VALUES ($1,$2,$3,$4,NULL,$5)
       ON CONFLICT (month_key) DO UPDATE SET
         status = EXCLUDED.status,
         generated_at = EXCLUDED.generated_at,
         published_at = NULL,
         notes = EXCLUDED.notes`,
      [
        rosterRunId,
        monthKey,
        status,
        nowIso,
        preserveManualOverrides
          ? 'Regenerated preserving manual cell overrides.'
          : 'Full automated monthly roster generation.',
      ]
    );

    await tx.query(`DELETE FROM roster_entries WHERE roster_run_id = $1`, [rosterRunId]);

    for (const entry of generated.entries) {
      await tx.query(
        `INSERT INTO roster_entries (
          id, roster_run_id, month_key, work_date, employee_id,
          status, shift_type, covered_duties_json, is_manual_override,
          override_note, flags_json
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11::jsonb)`,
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
        id, month_key, change_type, summary, affected_dates_count, affected_brands_count
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        makeId('log'),
        monthKey,
        'ROSTER_GENERATED',
        `Generated ${monthKey} roster (${generated.entries.length} schedule cells, ${criticalCount} critical conflicts).`,
        getDaysInMonth(monthKey).length,
        core.brands.filter((b) => b.status === 'ACTIVE').length,
      ]
    );

    return {
      rosterRunId,
      monthKey,
      status,
      entriesCount: generated.entries.length,
      criticalConflictsCount: criticalCount,
    };
  });
}

export async function updateRosterCell(
  input: {
    monthKey: string;
    employeeId: string;
    workDate: string;
    status: RosterDayStatus;
    shiftType?: ShiftType;
    coveredDuties?: CoveredDuty[];
    overrideNote?: string | null;
  },
  execOverride?: SqlExecutor
) {
  const exec = await resolveExecutor(execOverride);

  return exec.withTransaction(async (tx) => {
    const core = await loadCoreEntities(tx);
    const emp = core.employees.find((e) => e.id === input.employeeId);
    if (!emp) throw new Error(`Employee "${input.employeeId}" not found.`);

    let run = core.rosterRuns.find((r) => r.monthKey === input.monthKey);
    if (!run) {
      await generateAndSaveMonthlyRoster({ monthKey: input.monthKey }, tx);
      const reloaded = await loadCoreEntities(tx);
      run = reloaded.rosterRuns.find((r) => r.monthKey === input.monthKey)!;
    }

    const shiftType = input.shiftType ?? emp.shiftType;
    let coveredDuties = input.coveredDuties;

    // If switched to WORKING and duties weren't explicitly provided, populate from active operating assignments
    if (input.status === 'WORKING' && !coveredDuties) {
      const holidayMap = new Map(core.holidays.map((h) => [h.holidayDate, h]));
      const empAsgns = core.assignments.filter(
        (a) =>
          a.employeeId === input.employeeId &&
          isAssignmentEffectiveOnDate(a, input.workDate)
      );
      coveredDuties = [];
      for (const asgn of empAsgns) {
        const brand = core.brands.find((b) => b.id === asgn.brandId);
        const proc = core.processes.find((p) => p.id === asgn.processId);
        const rule = core.brandProcessRules.find(
          (r) => r.brandId === asgn.brandId && r.processId === asgn.processId
        );
        if (!brand || !proc || !rule) continue;
        const op = evaluateOperatingDay(rule, brand, input.workDate, holidayMap);
        if (op.isOperatingDay) {
          coveredDuties.push({
            brandId: brand.id,
            brandCode: brand.code,
            brandName: brand.name,
            processId: proc.id,
            processCode: proc.code,
            processName: proc.name,
            allocationRole: asgn.allocationRole,
          });
        }
      }
    } else if (input.status !== 'WORKING') {
      coveredDuties = [];
    }

    const entryId = `re_${input.monthKey}_${input.employeeId}_${input.workDate}`;
    const flags = input.status === 'WORKING' ? ['MANUAL_EDIT'] : [input.status, 'MANUAL_EDIT'];

    await tx.query(
      `INSERT INTO roster_entries (
        id, roster_run_id, month_key, work_date, employee_id,
        status, shift_type, covered_duties_json, is_manual_override,
        override_note, flags_json
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,TRUE,$9,$10::jsonb)
      ON CONFLICT (roster_run_id, work_date, employee_id) DO UPDATE SET
        status = EXCLUDED.status,
        shift_type = EXCLUDED.shift_type,
        covered_duties_json = EXCLUDED.covered_duties_json,
        is_manual_override = TRUE,
        override_note = EXCLUDED.override_note,
        flags_json = EXCLUDED.flags_json`,
      [
        entryId,
        run.id,
        input.monthKey,
        input.workDate,
        input.employeeId,
        input.status,
        shiftType,
        JSON.stringify(coveredDuties ?? []),
        input.overrideNote ?? 'Manual schedule edit by operations manager',
        JSON.stringify(flags),
      ]
    );

    const monthEntries = await loadRosterEntriesForMonth(input.monthKey, tx);
    const validation = validateRoster({
      monthKey: input.monthKey,
      entries: monthEntries,
      employees: core.employees,
      brands: core.brands,
      processes: core.processes,
      brandProcessRules: core.brandProcessRules,
      assignments: core.assignments,
      holidays: core.holidays,
      availability: core.availability,
    });

    const criticalCount = validation.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    await tx.query(`UPDATE roster_runs SET status = $2 WHERE id = $1`, [
      run.id,
      criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT',
    ]);

    await tx.query(
      `INSERT INTO roster_change_logs (
        id, month_key, change_type, summary, affected_dates_count, affected_brands_count
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        makeId('log'),
        input.monthKey,
        'MANUAL_CELL_EDIT',
        `Manual update for ${emp.fullName} on ${input.workDate}: set to ${input.status.replace(/_/g, ' ')} (${(coveredDuties ?? []).length} duties).`,
        1,
        new Set((coveredDuties ?? []).map((d) => d.brandId)).size,
      ]
    );

    return { criticalCount };
  });
}

export async function applyConflictResolution(
  input: {
    monthKey: string;
    workDate: string;
    targetEmployeeId: string;
    brandId: string;
    processId: string;
    strategy: string;
    addPermanentBackupAssignment?: boolean;
  },
  execOverride?: SqlExecutor
) {
  const exec = await resolveExecutor(execOverride);

  return exec.withTransaction(async (tx) => {
    const core = await loadCoreEntities(tx);
    const emp = core.employees.find((e) => e.id === input.targetEmployeeId);
    const brand = core.brands.find((b) => b.id === input.brandId);
    const proc = core.processes.find((p) => p.id === input.processId);
    const run = core.rosterRuns.find((r) => r.monthKey === input.monthKey);

    if (!emp || !brand || !proc || !run) {
      throw new Error('Resolution target employee, brand, process, or roster run not found.');
    }

    const entryRes = await tx.query(
      `SELECT * FROM roster_entries WHERE roster_run_id = $1 AND work_date = $2 AND employee_id = $3`,
      [run.id, input.workDate, emp.id]
    );

    let existingDuties: CoveredDuty[] = [];
    if (entryRes.rows.length > 0 && String(entryRes.rows[0].status) === 'WORKING') {
      existingDuties = parseJsonArray<CoveredDuty>(entryRes.rows[0].covered_duties_json);
    }

    const alreadyHasDuty = existingDuties.some(
      (d) => d.brandId === brand.id && d.processId === proc.id
    );
    if (!alreadyHasDuty) {
      existingDuties.push({
        brandId: brand.id,
        brandCode: brand.code,
        brandName: brand.name,
        processId: proc.id,
        processCode: proc.code,
        processName: proc.name,
        allocationRole:
          input.strategy === 'OVERRIDE_WEEKLY_OFF' ? 'PRIMARY' : 'BACKUP',
      });
    }

    const entryId = `re_${input.monthKey}_${emp.id}_${input.workDate}`;
    const note =
      input.strategy === 'OVERRIDE_WEEKLY_OFF'
        ? `Weekly off overridden to cover ${brand.code} ${proc.code}`
        : `Assigned backup coverage for ${brand.code} ${proc.code}`;

    await tx.query(
      `INSERT INTO roster_entries (
        id, roster_run_id, month_key, work_date, employee_id,
        status, shift_type, covered_duties_json, is_manual_override,
        override_note, flags_json
      ) VALUES ($1,$2,$3,$4,$5,'WORKING',$6,$7::jsonb,TRUE,$8,$9::jsonb)
      ON CONFLICT (roster_run_id, work_date, employee_id) DO UPDATE SET
        status = 'WORKING',
        covered_duties_json = EXCLUDED.covered_duties_json,
        is_manual_override = TRUE,
        override_note = EXCLUDED.override_note,
        flags_json = EXCLUDED.flags_json`,
      [
        entryId,
        run.id,
        input.monthKey,
        input.workDate,
        emp.id,
        emp.shiftType,
        JSON.stringify(existingDuties),
        note,
        JSON.stringify(['CONFLICT_RESOLVED']),
      ]
    );

    if (input.addPermanentBackupAssignment) {
      await tx.query(
        `INSERT INTO employee_assignments (
          id, employee_id, brand_id, process_id, allocation_role, allocation_pct
        ) VALUES ($1,$2,$3,$4,'BACKUP',20)
        ON CONFLICT (employee_id, brand_id, process_id) DO NOTHING`,
        [makeId('asg'), emp.id, brand.id, proc.id]
      );
    }

    const reloadedCore = await loadCoreEntities(tx);
    const monthEntries = await loadRosterEntriesForMonth(input.monthKey, tx);
    const validation = validateRoster({
      monthKey: input.monthKey,
      entries: monthEntries,
      employees: reloadedCore.employees,
      brands: reloadedCore.brands,
      processes: reloadedCore.processes,
      brandProcessRules: reloadedCore.brandProcessRules,
      assignments: reloadedCore.assignments,
      holidays: reloadedCore.holidays,
      availability: reloadedCore.availability,
    });

    const criticalCount = validation.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    await tx.query(`UPDATE roster_runs SET status = $2 WHERE id = $1`, [
      run.id,
      criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT',
    ]);

    await tx.query(
      `INSERT INTO roster_change_logs (
        id, month_key, change_type, summary, affected_dates_count, affected_brands_count
      ) VALUES ($1,$2,$3,$4,1,1)`,
      [
        makeId('log'),
        input.monthKey,
        'CONFLICT_RESOLVED',
        `Resolved ${brand.name} (${proc.code}) gap on ${input.workDate} by assigning ${emp.fullName} (${input.strategy.replace(/_/g, ' ')}).`,
      ]
    );

    return { remainingCriticalConflicts: criticalCount };
  });
}

export async function publishRosterRun(
  params: { monthKey: string; force?: boolean },
  execOverride?: SqlExecutor
) {
  const exec = await resolveExecutor(execOverride);
  const { monthKey, force = false } = params;

  return exec.withTransaction(async (tx) => {
    const core = await loadCoreEntities(tx);
    const run = core.rosterRuns.find((r) => r.monthKey === monthKey);
    if (!run) throw new Error(`No generated roster exists for ${monthKey}.`);

    const entries = await loadRosterEntriesForMonth(monthKey, tx);
    const validation = validateRoster({
      monthKey,
      entries,
      employees: core.employees,
      brands: core.brands,
      processes: core.processes,
      brandProcessRules: core.brandProcessRules,
      assignments: core.assignments,
      holidays: core.holidays,
      availability: core.availability,
    });

    const critical = validation.conflicts.filter((c) => c.severity === 'CRITICAL');
    if (critical.length > 0 && !force) {
      return {
        published: false,
        criticalCount: critical.length,
        message: `Cannot publish ${monthKey} while ${critical.length} critical coverage conflict(s) remain unresolved.`,
      };
    }

    const nowIso = new Date().toISOString();
    await tx.query(
      `UPDATE roster_runs SET status = 'PUBLISHED', published_at = $2 WHERE id = $1`,
      [run.id, nowIso]
    );

    await tx.query(
      `INSERT INTO roster_change_logs (
        id, month_key, change_type, summary, affected_dates_count, affected_brands_count
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        makeId('log'),
        monthKey,
        'ROSTER_PUBLISHED',
        `Published ${monthKey} monthly roster (${critical.length} open critical alerts${force && critical.length > 0 ? ', force-published by manager' : ''}).`,
        getDaysInMonth(monthKey).length,
        core.brands.filter((b) => b.status === 'ACTIVE').length,
      ]
    );

    return {
      published: true,
      criticalCount: critical.length,
      publishedAt: nowIso,
    };
  });
}
