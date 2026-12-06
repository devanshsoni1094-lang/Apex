import { describe, expect, it } from 'vitest';
import {
  addAvailabilityAndEvaluateImpactInState,
  applyConflictResolutionInState,
  buildWorkspaceSnapshot,
  createBrandInState,
  createEmployeeInState,
  createHolidayInState,
  createInitialPersistedState,
  createProcessInState,
  generateMonthlyRosterInState,
  publishRosterRunInState,
  updateEmployeeInState,
  updateRosterCellInState,
  upsertAssignmentInState,
  upsertBrandRuleInState,
} from '@/lib/store/workspace-store';
import { buildCoverageAndConflictsCsv, buildMonthlyRosterCsv } from '@/lib/engine/csv';

describe('APEX BLAST Roster Scheduling, Conflict & Persistence Suite', () => {
  const TEST_MONTH = '2026-12';

  it('1. Initializes realistic sample dataset (32 employees, 4 pods, 20 brands with 80/20 staffing split)', () => {
    const state = createInitialPersistedState(TEST_MONTH);
    const snap = buildWorkspaceSnapshot(state, TEST_MONTH);

    expect(snap.employees.length).toBe(32);
    expect(snap.pods.length).toBe(4);
    expect(snap.brands.length).toBe(20);
    expect(snap.processes.length).toBe(5);
    expect(snap.rosterEntries.length).toBe(32 * 31);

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

  it('2. Prioritizes client coverage over preferred weekly off & enforces 365-day vs holiday rules', () => {
    const state = createInitialPersistedState(TEST_MONTH);
    const snap = buildWorkspaceSnapshot(state, TEST_MONTH);

    const kunalEntries = snap.rosterEntries.filter((e) => e.employeeId === 'emp-28');
    const kunalSunday = kunalEntries.find((e) => e.workDate === '2026-12-06');
    const kunalWednesday = kunalEntries.find((e) => e.workDate === '2026-12-09');
    expect(kunalSunday?.status).toBe('WEEKLY_OFF');
    expect(kunalWednesday?.status).toBe('WORKING');
    expect(kunalSunday?.flags.some((f) => f.startsWith('PREFERENCE_OVERRIDDEN:'))).toBe(true);

    const rohanDec25 = snap.rosterEntries.find(
      (e) => e.employeeId === 'emp-05' && e.workDate === '2026-12-25'
    );
    expect(rohanDec25?.status).toBe('PUBLIC_HOLIDAY');

    const aurDec25 = snap.coverageMatrix.find(
      (c) =>
        c.brandId === 'brand-aurelia' &&
        c.processId === 'proc-cs' &&
        c.workDate === '2026-12-25'
    );
    expect(aurDec25?.isOperatingDay).toBe(true);
    expect(aurDec25?.status).toBe('COVERED');
  });

  it('3. Detects single-resource leave gaps, blocks invalid publish, and resolves gaps cleanly', () => {
    let state = createInitialPersistedState(TEST_MONTH);
    let snap = buildWorkspaceSnapshot(state, TEST_MONTH);

    const criticalBefore = snap.conflicts.filter((c) => c.severity === 'CRITICAL');
    expect(criticalBefore.length).toBeGreaterThan(0);
    expect(
      criticalBefore.some(
        (c) => c.brandId === 'brand-verve' && c.type === 'UNCOVERED_BRAND_SINGLE_RESOURCE'
      )
    ).toBe(true);

    const aurCompOffCov = snap.coverageMatrix.find(
      (c) =>
        c.brandId === 'brand-aurelia' &&
        c.processId === 'proc-cs' &&
        c.workDate === '2026-12-14'
    );
    expect(aurCompOffCov?.status).toBe('COVERED');

    const blocked = publishRosterRunInState(state, { monthKey: TEST_MONTH, force: false });
    expect(blocked.published).toBe(false);

    for (const conf of criticalBefore) {
      const res = conf.resolutions.find((r) => r.feasible && r.targetEmployeeId);
      expect(res).toBeDefined();
      state = applyConflictResolutionInState(state, {
        monthKey: TEST_MONTH,
        workDate: conf.workDate,
        targetEmployeeId: res!.targetEmployeeId!,
        brandId: conf.brandId!,
        processId: conf.processId!,
        strategy: res!.strategy,
      });
    }

    snap = buildWorkspaceSnapshot(state, TEST_MONTH);
    expect(snap.conflicts.filter((c) => c.severity === 'CRITICAL').length).toBe(0);

    const pub = publishRosterRunInState(state, { monthKey: TEST_MONTH, force: false });
    expect(pub.published).toBe(true);
  });

  it('4. Supports employee, process, brand, rule, assignment, and holiday CRUD + JSON round-trip persistence', () => {
    let state = createInitialPersistedState(TEST_MONTH);

    const createdEmp = createEmployeeInState(state, {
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
      notes: 'Created in test',
    });
    state = updateEmployeeInState(createdEmp.state, createdEmp.employee.id, {
      roleTitle: 'Senior QA & CS Specialist',
    });

    state = createProcessInState(state, {
      code: 'QA',
      name: 'Order Verification QA',
      description: 'Pre-dispatch verification',
      defaultShiftType: 'DAY',
    });
    const newProc = state.processes.find((p) => p.code === 'QA')!;

    const createdBrand = createBrandInState(state, {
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
    });
    state = createdBrand.state;

    state = upsertBrandRuleInState(state, {
      brandId: createdBrand.brand.id,
      processId: newProc.id,
      calendarMode: 'WEEKDAYS_ONLY',
      minCoverageWeekday: 1,
      minCoverageWeekend: 0,
      dayOverrides: { '1': 1 },
      requiredShiftType: 'DAY',
      isActive: true,
    });

    state = upsertAssignmentInState(state, {
      employeeId: createdEmp.employee.id,
      brandId: createdBrand.brand.id,
      processId: newProc.id,
      allocationRole: 'PRIMARY',
      allocationPct: 100,
      effectiveFrom: null,
      effectiveTo: null,
    });

    state = createHolidayInState(state, {
      holidayDate: '2026-12-31',
      name: 'Year-End Inventory Close',
      scope: 'REGIONAL',
      appliesTo365: false,
    });

    // Verify clean JSON serialization (same format saved in localStorage)
    const reloaded = JSON.parse(JSON.stringify(state));
    const snap = buildWorkspaceSnapshot(reloaded, TEST_MONTH);
    expect(snap.employees.find((e) => e.id === createdEmp.employee.id)?.roleTitle).toBe(
      'Senior QA & CS Specialist'
    );
    expect(snap.brands.some((b) => b.code === 'NVX')).toBe(true);
    expect(snap.holidays.some((h) => h.holidayDate === '2026-12-31')).toBe(true);
  });

  it('5. Handles post-generation unavailability, manual cell edits, override preservation, and CSV export', () => {
    let state = createInitialPersistedState(TEST_MONTH);

    const multiBrandRes = addAvailabilityAndEvaluateImpactInState(state, {
      employeeId: 'emp-21', // Pranav: Volt Mobility + Lumen Gadgets
      startDate: '2026-12-22',
      endDate: '2026-12-22',
      entryType: 'EMERGENCY_LEAVE',
      status: 'APPROVED',
      reason: 'Sudden medical emergency',
    });
    state = multiBrandRes.state;
    expect(multiBrandRes.impact.updatedEntriesCount).toBe(1);
    expect(multiBrandRes.impact.affectedBrands).toContain('Volt Mobility');
    expect(multiBrandRes.impact.affectedBrands).toContain('Lumen Gadgets');
    expect(multiBrandRes.impact.exposedCriticalConflicts).toBeGreaterThanOrEqual(4);

    state = updateRosterCellInState(state, {
      monthKey: TEST_MONTH,
      employeeId: 'emp-08',
      workDate: '2026-12-22',
      status: 'WORKING',
      overrideNote: 'Covering emergency shift manually',
    });

    state = generateMonthlyRosterInState(state, {
      monthKey: TEST_MONTH,
      preserveManualOverrides: true,
    });

    const snap = buildWorkspaceSnapshot(state, TEST_MONTH);
    const preservedCell = snap.rosterEntries.find(
      (e) => e.employeeId === 'emp-08' && e.workDate === '2026-12-22'
    );
    expect(preservedCell?.isManualOverride).toBe(true);
    expect(preservedCell?.overrideNote).toBe('Covering emergency shift manually');

    const rosterCsv = buildMonthlyRosterCsv({
      monthKey: TEST_MONTH,
      employees: snap.employees,
      pods: snap.pods,
      entries: snap.rosterEntries,
    });
    expect(rosterCsv).toContain('Employee Code,Employee Name');
    expect(rosterCsv).toContain('AB-101,Aarav Mehta');

    const covCsv = buildCoverageAndConflictsCsv({
      monthKey: TEST_MONTH,
      brands: snap.brands,
      coverageMatrix: snap.coverageMatrix,
      conflicts: snap.conflicts,
    });
    expect(covCsv).toContain('COVERAGE');
    expect(covCsv).toContain('CONFLICT');
  });
});
