import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { resolvePostgresConnection, type QueryResult, type SqlExecutor } from '@/lib/db/client';
import { initializeDatabaseWithExecutor } from '@/lib/db/init';
import {
  addAvailabilityAndEvaluateImpact,
  applyConflictResolution,
  createBrand,
  createEmployee,
  createHoliday,
  createProcess,
  generateAndSaveMonthlyRoster,
  loadWorkspaceSnapshot,
  publishRosterRun,
  updateEmployee,
  updateRosterCell,
  upsertAssignment,
  upsertBrandProcessRule,
} from '@/lib/db/repository';
import { buildCoverageAndConflictsCsv, buildMonthlyRosterCsv } from '@/lib/engine/csv';

function createPgliteExecutor(pg: PGlite): SqlExecutor {
  const exec: SqlExecutor = {
    async query<T>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
      const res = await pg.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
      await pg.query('BEGIN');
      try {
        const result = await fn(exec);
        await pg.query('COMMIT');
        return result;
      } catch (err) {
        await pg.query('ROLLBACK');
        throw err;
      }
    },
  };
  return exec;
}

describe('APEX BLAST End-to-End PostgreSQL, Scheduling & Impact Suite', () => {
  let pglite: PGlite;
  let exec: SqlExecutor;
  const TEST_MONTH = '2026-12';

  beforeAll(async () => {
    pglite = new PGlite();
    exec = createPgliteExecutor(pglite);
  });

  afterAll(async () => {
    await pglite.close();
  });

  it('1. Migrates schema and runs idempotent seeding (32 employees, 20 brands 80/20 split, never overwrites existing data)', async () => {
    const first = await initializeDatabaseWithExecutor(exec, TEST_MONTH);
    expect(first.seeded).toBe(true);

    // Second run must be idempotent and NOT re-seed or overwrite
    const second = await initializeDatabaseWithExecutor(exec, TEST_MONTH);
    expect(second.seeded).toBe(false);

    const snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);
    expect(snap.employees.length).toBe(32);
    expect(snap.pods.length).toBe(4);
    expect(snap.brands.length).toBe(20);
    expect(snap.processes.length).toBe(5);
    expect(snap.rosterEntries.length).toBe(32 * 31);

    // Verify 80% single-resource dedicated owners vs 20% multi-employee teams
    const empByBrand = new Map<string, Set<string>>();
    for (const a of snap.assignments) {
      if (a.allocationRole === 'BACKUP') continue;
      const s = empByBrand.get(a.brandId) ?? new Set<string>();
      s.add(a.employeeId);
      empByBrand.set(a.brandId, s);
    }
    const singleBrands = snap.brands.filter((b) => (empByBrand.get(b.id)?.size ?? 0) <= 1).length;
    const multiBrands = snap.brands.filter((b) => (empByBrand.get(b.id)?.size ?? 0) > 1).length;
    expect(singleBrands).toBe(16);
    expect(multiBrands).toBe(4);
  });

  it('2. Prioritizes client coverage over preferred weekly off & enforces 365-day vs holiday rules', async () => {
    const snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);

    // Kunal (emp-28) owns Miraya Ayurveda (Mon-Sat, Sun+Holidays off) and prefers Wednesday (3) off.
    // Solver must shift Kunal's weekly off to Sunday (0) to keep Wednesday covered!
    const kunalEntries = snap.rosterEntries.filter((e) => e.employeeId === 'emp-28');
    const kunalSunday = kunalEntries.find((e) => e.workDate === '2026-12-06'); // Sunday
    const kunalWednesday = kunalEntries.find((e) => e.workDate === '2026-12-09'); // Wednesday
    expect(kunalSunday?.status).toBe('WEEKLY_OFF');
    expect(kunalWednesday?.status).toBe('WORKING');
    expect(kunalSunday?.flags.some((f) => f.startsWith('PREFERENCE_OVERRIDDEN:'))).toBe(true);

    // Public holiday on Dec 25: Aurelia Luxe (365_DAYS CS) stays operating & covered,
    // while Kaveri Naturals (SUNDAYS_AND_HOLIDAYS_OFF) gives Rohan PUBLIC_HOLIDAY!
    const rohanDec25 = snap.rosterEntries.find(
      (e) => e.employeeId === 'emp-05' && e.workDate === '2026-12-25'
    );
    expect(rohanDec25?.status).toBe('PUBLIC_HOLIDAY');

    const aurDec25 = snap.coverageMatrix.find(
      (c) => c.brandId === 'brand-aurelia' && c.processId === 'proc-cs' && c.workDate === '2026-12-25'
    );
    expect(aurDec25?.isOperatingDay).toBe(true);
    expect(aurDec25?.status).toBe('COVERED');
  });

  it('3. Detects single-resource leave gaps and allows one-click backup resolution + publishing', async () => {
    let snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);

    // Seeded Verve (emp-13) & Prana (emp-03) single-resource leaves should produce CRITICAL conflicts
    const criticalBefore = snap.conflicts.filter((c) => c.severity === 'CRITICAL');
    expect(criticalBefore.length).toBeGreaterThan(0);
    expect(
      criticalBefore.some((c) => c.brandId === 'brand-verve' && c.type === 'UNCOVERED_BRAND_SINGLE_RESOURCE')
    ).toBe(true);

    // Multi-employee Aurelia (emp-06 comp-off) stays COVERED via Aditya + Ritika backup
    const aurCompOffCov = snap.coverageMatrix.find(
      (c) =>
        c.brandId === 'brand-aurelia' &&
        c.processId === 'proc-cs' &&
        c.workDate === '2026-12-14' // nearestWeekday(12 -> Mon 14)
    );
    expect(aurCompOffCov?.status).toBe('COVERED');

    // Publishing while critical conflicts exist must be blocked
    const blockedPub = await publishRosterRun({ monthKey: TEST_MONTH, force: false }, exec);
    expect(blockedPub.published).toBe(false);

    // Resolve all critical conflicts using first feasible resolution option
    for (const conf of criticalBefore) {
      const res = conf.resolutions.find((r) => r.feasible && r.targetEmployeeId);
      expect(res).toBeDefined();
      await applyConflictResolution(
        {
          monthKey: TEST_MONTH,
          workDate: conf.workDate,
          targetEmployeeId: res!.targetEmployeeId!,
          brandId: conf.brandId!,
          processId: conf.processId!,
          strategy: res!.strategy,
        },
        exec
      );
    }

    snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);
    expect(snap.conflicts.filter((c) => c.severity === 'CRITICAL').length).toBe(0);

    // Now publishing succeeds
    const pub = await publishRosterRun({ monthKey: TEST_MONTH, force: false }, exec);
    expect(pub.published).toBe(true);
  });

  it('4. Persists employee creation/editing, brand/process creation, rules, assignments, and holidays', async () => {
    const newEmp = await createEmployee(
      {
        employeeCode: 'AB-199',
        fullName: 'Zoya Merchant',
        email: 'zoya.merchant@apexblast.ops',
        roleTitle: 'QA & CS Specialist',
        isPodLead: false,
        podId: 'pod-alpha',
        shiftType: 'DAY',
        preferredWeeklyOffDay: 0,
        secondaryWeeklyOffDay: null,
        weeklyOffPattern: '1_DAY_OFF',
        maxWeeklyHours: 48,
        maxConcurrentBrands: 3,
        status: 'ACTIVE',
        skills: ['CS', 'QA'],
        notes: 'Created in integration test',
      },
      exec
    );

    await updateEmployee(newEmp.id, { roleTitle: 'Senior QA & CS Specialist' }, exec);

    const newProc = await createProcess(
      {
        code: 'QA',
        name: 'Order Verification QA',
        description: 'Pre-dispatch order fraud & address check',
        defaultShiftType: 'DAY',
      },
      exec
    );

    const newBrand = await createBrand(
      {
        code: 'NVX',
        name: 'Novex Labs',
        category: 'Nutrition',
        podId: 'pod-alpha',
        tier: 'GROWTH',
        defaultCalendarType: 'SUNDAYS_AND_HOLIDAYS_OFF',
        status: 'ACTIVE',
        notes: 'Test brand',
        initialRules: [
          {
            processId: newProc.id,
            calendarMode: 'WEEKDAYS_ONLY',
            minCoverageWeekday: 1,
            minCoverageWeekend: 0,
            requiredShiftType: 'DAY',
          },
        ],
      },
      exec
    );

    await upsertBrandProcessRule(
      {
        brandId: newBrand.id,
        processId: newProc.id,
        calendarMode: 'WEEKDAYS_ONLY',
        minCoverageWeekday: 1,
        minCoverageWeekend: 0,
        dayOverrides: { '1': 1 },
        requiredShiftType: 'DAY',
        isActive: true,
      },
      exec
    );

    await upsertAssignment(
      {
        employeeId: newEmp.id,
        brandId: newBrand.id,
        processId: newProc.id,
        allocationRole: 'PRIMARY',
        allocationPct: 100,
        effectiveFrom: null,
        effectiveTo: null,
      },
      exec
    );

    await createHoliday(
      {
        holidayDate: '2026-12-31',
        name: 'Year-End Inventory Close',
        scope: 'REGIONAL',
        appliesTo365: false,
      },
      exec
    );

    // Ensure idempotent init does NOT overwrite newly created employee/brand
    const reinit = await initializeDatabaseWithExecutor(exec, TEST_MONTH);
    expect(reinit.seeded).toBe(false);

    const snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);
    const savedEmp = snap.employees.find((e) => e.id === newEmp.id);
    expect(savedEmp?.roleTitle).toBe('Senior QA & CS Specialist');
    expect(snap.brands.some((b) => b.code === 'NVX')).toBe(true);
    expect(snap.holidays.some((h) => h.holidayDate === '2026-12-31')).toBe(true);
  });

  it('5. Handles post-generation unavailability (single-resource, multi-brand, and multi-employee) & manual edits', async () => {
    // Regenerate cleanly including Zoya + Novex
    await generateAndSaveMonthlyRoster({ monthKey: TEST_MONTH, preserveManualOverrides: false }, exec);

    // Scenario A: Multi-brand sole owner Pranav (emp-21 -> Volt + Lumen) goes unavailable on Dec 22
    const impactMultiBrand = await addAvailabilityAndEvaluateImpact(
      {
        employeeId: 'emp-21',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        entryType: 'EMERGENCY_LEAVE',
        status: 'APPROVED',
        reason: 'Sudden medical emergency',
      },
      exec
    );
    expect(impactMultiBrand.updatedEntriesCount).toBe(1);
    expect(impactMultiBrand.affectedBrands).toContain('Volt Mobility');
    expect(impactMultiBrand.affectedBrands).toContain('Lumen Gadgets');
    expect(impactMultiBrand.exposedCriticalConflicts).toBeGreaterThanOrEqual(4);

    // Scenario B: 1 of 3 employees on Kinetix CS (Neha emp-14) goes unavailable on Dec 23 (weekday).
    // Karthik (SHARED) + Pooja (BACKUP) still exist -> check coverage impact cleanly
    const impactMultiEmp = await addAvailabilityAndEvaluateImpact(
      {
        employeeId: 'emp-14',
        startDate: '2026-12-23',
        endDate: '2026-12-23',
        entryType: 'PLANNED_LEAVE',
        status: 'APPROVED',
        reason: 'Personal day',
      },
      exec
    );
    expect(impactMultiEmp.updatedEntriesCount).toBe(1);

    // Manual cell edit + regenerate preserving manual overrides
    await updateRosterCell(
      {
        monthKey: TEST_MONTH,
        employeeId: 'emp-08',
        workDate: '2026-12-22',
        status: 'WORKING',
        overrideNote: 'Covering emergency shift manually',
      },
      exec
    );

    await generateAndSaveMonthlyRoster({ monthKey: TEST_MONTH, preserveManualOverrides: true }, exec);
    const snap = await loadWorkspaceSnapshot(TEST_MONTH, exec);
    const preservedCell = snap.rosterEntries.find(
      (e) => e.employeeId === 'emp-08' && e.workDate === '2026-12-22'
    );
    expect(preservedCell?.isManualOverride).toBe(true);
    expect(preservedCell?.overrideNote).toBe('Covering emergency shift manually');

    // Verify CSV reports generate cleanly with real data
    const rosterCsv = buildMonthlyRosterCsv({
      monthKey: TEST_MONTH,
      employees: snap.employees,
      pods: snap.pods,
      entries: snap.rosterEntries,
    });
    expect(rosterCsv).toContain('Employee Code,Employee Name');
    expect(rosterCsv).toContain('AB-199,Zoya Merchant');

    const covCsv = buildCoverageAndConflictsCsv({
      monthKey: TEST_MONTH,
      brands: snap.brands,
      coverageMatrix: snap.coverageMatrix,
      conflicts: snap.conflicts,
    });
    expect(covCsv).toContain('COVERAGE');
    expect(covCsv).toContain('CONFLICT');
  });

  it('6. Auto-discovers standard and prefixed Vercel Postgres env vars while ignoring non-postgres URLs', () => {
    const saved = { ...process.env };
    try {
      delete process.env.DATABASE_URL;
      delete process.env.POSTGRES_URL;
      delete process.env.POSTGRES_PRISMA_URL;
      delete process.env.DATABASE_URL_UNPOOLED;
      delete process.env.POSTGRES_URL_NON_POOLING;
      process.env.PRISMA_DATABASE_URL = 'prisma+postgres://accelerate.prisma-data.net/?api_key=abc';
      process.env.STORAGE_DATABASE_URL = 'postgresql://user:pass@ep-cool-sky.neon.tech/neondb?sslmode=require';

      const found = resolvePostgresConnection();
      expect(found.envKey).toBe('STORAGE_DATABASE_URL');
      expect(found.url).toContain('neon.tech');
    } finally {
      process.env = saved;
    }
  });
});
