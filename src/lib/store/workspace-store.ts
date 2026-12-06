import type {
  AvailabilityEntry,
  Brand,
  BrandProcessRule,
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
import { buildSeedBundle } from '../seed-data';
import {
  createAvailabilitySchema,
  createBrandSchema,
  createEmployeeSchema,
  createHolidaySchema,
  createPodSchema,
  createProcessSchema,
  generateRosterSchema,
  publishRosterSchema,
  resolveConflictSchema,
  updateBrandSchema,
  updateEmployeeSchema,
  updatePodSchema,
  updateRosterCellSchema,
  upsertAssignmentSchema,
  upsertBrandRuleSchema,
} from '../validation';

export interface PersistedWorkspaceState {
  version: 1;
  pods: Pod[];
  employees: Employee[];
  processes: ProcessType[];
  brands: Brand[];
  brandProcessRules: BrandProcessRule[];
  assignments: EmployeeAssignment[];
  holidays: PublicHoliday[];
  availability: AvailabilityEntry[];
  rosterRuns: RosterRun[];
  rosterEntriesByMonth: Record<string, RosterEntry[]>;
  changeLogs: RosterChangeLog[];
  lastSavedAt: string;
}

function makeId(prefix: string): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}`;
}

export function createInitialPersistedState(
  monthKey: string = getCurrentMonthKey()
): PersistedWorkspaceState {
  const bundle = buildSeedBundle(monthKey);
  const nowIso = new Date().toISOString();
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

  return {
    version: 1,
    pods: bundle.pods,
    employees: bundle.employees,
    processes: bundle.processes,
    brands: bundle.brands,
    brandProcessRules: bundle.brandProcessRules,
    assignments: bundle.assignments,
    holidays: bundle.holidays,
    availability: bundle.availability,
    rosterRuns: [
      {
        id: rosterRunId,
        monthKey: bundle.monthKey,
        status: criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT',
        generatedAt: nowIso,
        publishedAt: null,
        notes: 'Initial baseline monthly roster generated automatically.',
      },
    ],
    rosterEntriesByMonth: {
      [bundle.monthKey]: generated.entries,
    },
    changeLogs: [
      {
        id: `log_init_${bundle.monthKey}`,
        monthKey: bundle.monthKey,
        changeType: 'ROSTER_GENERATED',
        summary: `Initialized baseline roster for ${bundle.monthKey} across ${bundle.employees.length} employees and ${bundle.brands.length} D2C brands (${criticalCount} critical coverage alerts flagged).`,
        affectedDatesCount: generated.entries.length,
        affectedBrandsCount: bundle.brands.length,
        createdAt: nowIso,
      },
    ],
    lastSavedAt: nowIso,
  };
}

export function buildWorkspaceSnapshot(
  state: PersistedWorkspaceState,
  requestedMonthKey?: string
): WorkspaceSnapshot {
  const activeMonth =
    requestedMonthKey || state.rosterRuns[0]?.monthKey || getCurrentMonthKey();
  const rosterEntries = state.rosterEntriesByMonth[activeMonth] ?? [];

  const validation =
    rosterEntries.length > 0
      ? validateRoster({
          monthKey: activeMonth,
          entries: rosterEntries,
          employees: state.employees,
          brands: state.brands,
          processes: state.processes,
          brandProcessRules: state.brandProcessRules,
          assignments: state.assignments,
          holidays: state.holidays,
          availability: state.availability,
        })
      : { conflicts: [], coverageMatrix: [] };

  return {
    pods: state.pods,
    employees: state.employees,
    processes: state.processes,
    brands: state.brands,
    brandProcessRules: state.brandProcessRules,
    assignments: state.assignments,
    holidays: state.holidays,
    availability: state.availability,
    rosterRuns: state.rosterRuns,
    activeMonth,
    rosterEntries,
    conflicts: validation.conflicts,
    coverageMatrix: validation.coverageMatrix,
    changeLogs: state.changeLogs.slice(0, 40),
    lastSavedAt: state.lastSavedAt,
  };
}

function touch(state: PersistedWorkspaceState): PersistedWorkspaceState {
  return { ...state, lastSavedAt: new Date().toISOString() };
}

function appendLog(
  logs: RosterChangeLog[],
  entry: Omit<RosterChangeLog, 'id' | 'createdAt'>
): RosterChangeLog[] {
  return [
    {
      id: makeId('log'),
      createdAt: new Date().toISOString(),
      ...entry,
    },
    ...logs,
  ].slice(0, 60);
}

export function createEmployeeInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<Employee, 'id'>
): { state: PersistedWorkspaceState; employee: Employee } {
  const input = createEmployeeSchema.parse(rawInput);
  const code = input.employeeCode.trim().toUpperCase();
  if (state.employees.some((e) => e.employeeCode.toUpperCase() === code)) {
    throw new Error(`Employee code "${code}" already exists.`);
  }

  const employee: Employee = {
    id: makeId('emp'),
    employeeCode: code,
    fullName: input.fullName.trim(),
    email: input.email.trim(),
    roleTitle: input.roleTitle.trim(),
    isPodLead: input.isPodLead,
    podId: input.podId,
    shiftType: input.shiftType,
    preferredWeeklyOffDay: input.preferredWeeklyOffDay,
    secondaryWeeklyOffDay: input.secondaryWeeklyOffDay,
    weeklyOffPattern: input.weeklyOffPattern,
    maxWeeklyHours: input.maxWeeklyHours,
    maxConcurrentBrands: input.maxConcurrentBrands,
    status: input.status,
    skills: input.skills,
    notes: input.notes,
  };

  const pods = employee.isPodLead
    ? state.pods.map((p) => (p.id === employee.podId ? { ...p, leadEmployeeId: employee.id } : p))
    : state.pods;

  return {
    employee,
    state: touch({
      ...state,
      pods,
      employees: [...state.employees, employee].sort((a, b) =>
        a.employeeCode.localeCompare(b.employeeCode)
      ),
    }),
  };
}

export function updateEmployeeInState(
  state: PersistedWorkspaceState,
  id: string,
  rawPatch: Partial<Omit<Employee, 'id'>>
): PersistedWorkspaceState {
  const patch = updateEmployeeSchema.parse(rawPatch);
  const existing = state.employees.find((e) => e.id === id);
  if (!existing) throw new Error(`Employee "${id}" not found.`);

  const updated: Employee = {
    ...existing,
    ...patch,
    employeeCode: (patch.employeeCode ?? existing.employeeCode).trim().toUpperCase(),
    fullName: (patch.fullName ?? existing.fullName).trim(),
    email: (patch.email ?? existing.email).trim(),
    roleTitle: (patch.roleTitle ?? existing.roleTitle).trim(),
  };

  const pods = updated.isPodLead
    ? state.pods.map((p) => (p.id === updated.podId ? { ...p, leadEmployeeId: updated.id } : p))
    : state.pods;

  return touch({
    ...state,
    pods,
    employees: state.employees.map((e) => (e.id === id ? updated : e)),
  });
}

export function deleteEmployeeInState(
  state: PersistedWorkspaceState,
  id: string
): PersistedWorkspaceState {
  const nextEntriesByMonth: Record<string, RosterEntry[]> = {};
  for (const [m, entries] of Object.entries(state.rosterEntriesByMonth)) {
    nextEntriesByMonth[m] = entries.filter((e) => e.employeeId !== id);
  }

  return touch({
    ...state,
    pods: state.pods.map((p) => (p.leadEmployeeId === id ? { ...p, leadEmployeeId: null } : p)),
    employees: state.employees.filter((e) => e.id !== id),
    assignments: state.assignments.filter((a) => a.employeeId !== id),
    availability: state.availability.filter((a) => a.employeeId !== id),
    rosterEntriesByMonth: nextEntriesByMonth,
  });
}

export function createPodInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<Pod, 'id' | 'createdAt'>
): PersistedWorkspaceState {
  const input = createPodSchema.parse(rawInput);
  const code = input.code.trim().toUpperCase();
  if (state.pods.some((p) => p.code.toUpperCase() === code)) {
    throw new Error(`Pod code "${code}" already exists.`);
  }

  const pod: Pod = {
    id: makeId('pod'),
    code,
    name: input.name.trim(),
    leadEmployeeId: input.leadEmployeeId || null,
    description: input.description,
    createdAt: new Date().toISOString(),
  };

  const employees = pod.leadEmployeeId
    ? state.employees.map((e) =>
        e.id === pod.leadEmployeeId ? { ...e, isPodLead: true, podId: pod.id } : e
      )
    : state.employees;

  return touch({
    ...state,
    pods: [...state.pods, pod].sort((a, b) => a.code.localeCompare(b.code)),
    employees,
  });
}

export function updatePodInState(
  state: PersistedWorkspaceState,
  id: string,
  rawPatch: Partial<Omit<Pod, 'id' | 'createdAt'>>
): PersistedWorkspaceState {
  const patch = updatePodSchema.parse(rawPatch);
  const existing = state.pods.find((p) => p.id === id);
  if (!existing) throw new Error(`Pod "${id}" not found.`);

  const updated: Pod = {
    ...existing,
    ...patch,
    code: (patch.code ?? existing.code).trim().toUpperCase(),
    name: (patch.name ?? existing.name).trim(),
  };

  const employees = updated.leadEmployeeId
    ? state.employees.map((e) =>
        e.id === updated.leadEmployeeId ? { ...e, isPodLead: true } : e
      )
    : state.employees;

  return touch({
    ...state,
    pods: state.pods.map((p) => (p.id === id ? updated : p)),
    employees,
  });
}

export function createProcessInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<ProcessType, 'id'>
): PersistedWorkspaceState {
  const input = createProcessSchema.parse(rawInput);
  const code = input.code.trim().toUpperCase();
  if (state.processes.some((p) => p.code.toUpperCase() === code)) {
    throw new Error(`Process code "${code}" already exists.`);
  }

  const proc: ProcessType = {
    id: makeId('proc'),
    code,
    name: input.name.trim(),
    description: input.description,
    defaultShiftType: input.defaultShiftType,
  };

  return touch({
    ...state,
    processes: [...state.processes, proc].sort((a, b) => a.code.localeCompare(b.code)),
  });
}

export function createBrandInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<Brand, 'id'> & {
    initialRules?: Array<{
      processId: string;
      calendarMode: BrandProcessRule['calendarMode'];
      minCoverageWeekday: number;
      minCoverageWeekend: number;
      requiredShiftType: ShiftType;
    }>;
  }
): { state: PersistedWorkspaceState; brand: Brand } {
  const input = createBrandSchema.parse(rawInput);
  const code = input.code.trim().toUpperCase();
  if (state.brands.some((b) => b.code.toUpperCase() === code)) {
    throw new Error(`Brand code "${code}" already exists.`);
  }

  const brand: Brand = {
    id: makeId('brand'),
    code,
    name: input.name.trim(),
    category: input.category.trim(),
    podId: input.podId,
    tier: input.tier,
    defaultCalendarType: input.defaultCalendarType,
    status: input.status,
    notes: input.notes,
  };

  const newRules: BrandProcessRule[] = (input.initialRules ?? []).map((r) => ({
    id: makeId('rule'),
    brandId: brand.id,
    processId: r.processId,
    calendarMode: r.calendarMode,
    minCoverageWeekday: r.minCoverageWeekday,
    minCoverageWeekend: r.minCoverageWeekend,
    dayOverrides: {},
    requiredShiftType: r.requiredShiftType,
    isActive: true,
  }));

  return {
    brand,
    state: touch({
      ...state,
      brands: [...state.brands, brand].sort((a, b) => a.name.localeCompare(b.name)),
      brandProcessRules: [...state.brandProcessRules, ...newRules],
    }),
  };
}

export function updateBrandInState(
  state: PersistedWorkspaceState,
  id: string,
  rawPatch: Partial<Omit<Brand, 'id'>>
): PersistedWorkspaceState {
  const patch = updateBrandSchema.parse(rawPatch);
  const existing = state.brands.find((b) => b.id === id);
  if (!existing) throw new Error(`Brand "${id}" not found.`);

  const updated: Brand = {
    ...existing,
    ...patch,
    code: (patch.code ?? existing.code).trim().toUpperCase(),
    name: (patch.name ?? existing.name).trim(),
    category: (patch.category ?? existing.category).trim(),
  };

  return touch({
    ...state,
    brands: state.brands.map((b) => (b.id === id ? updated : b)),
  });
}

export function upsertBrandRuleInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<BrandProcessRule, 'id'> & { id?: string }
): PersistedWorkspaceState {
  const input = upsertBrandRuleSchema.parse(rawInput);
  const existingIdx = state.brandProcessRules.findIndex(
    (r) => r.brandId === input.brandId && r.processId === input.processId
  );

  const rule: BrandProcessRule = {
    id:
      existingIdx >= 0
        ? state.brandProcessRules[existingIdx].id
        : input.id || makeId('rule'),
    brandId: input.brandId,
    processId: input.processId,
    calendarMode: input.calendarMode,
    minCoverageWeekday: input.minCoverageWeekday,
    minCoverageWeekend: input.minCoverageWeekend,
    dayOverrides: input.dayOverrides ?? {},
    requiredShiftType: input.requiredShiftType,
    isActive: input.isActive,
  };

  const nextRules =
    existingIdx >= 0
      ? state.brandProcessRules.map((r, i) => (i === existingIdx ? rule : r))
      : [...state.brandProcessRules, rule];

  return touch({
    ...state,
    brandProcessRules: nextRules,
  });
}

export function deleteBrandRuleInState(
  state: PersistedWorkspaceState,
  id: string
): PersistedWorkspaceState {
  return touch({
    ...state,
    brandProcessRules: state.brandProcessRules.filter((r) => r.id !== id),
  });
}

export function upsertAssignmentInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<EmployeeAssignment, 'id'>
): PersistedWorkspaceState {
  const input = upsertAssignmentSchema.parse(rawInput);
  const idx = state.assignments.findIndex(
    (a) =>
      a.employeeId === input.employeeId &&
      a.brandId === input.brandId &&
      a.processId === input.processId
  );

  const assignment: EmployeeAssignment = {
    id: idx >= 0 ? state.assignments[idx].id : makeId('asg'),
    ...input,
  };

  const next =
    idx >= 0
      ? state.assignments.map((a, i) => (i === idx ? assignment : a))
      : [...state.assignments, assignment];

  return touch({
    ...state,
    assignments: next,
  });
}

export function deleteAssignmentInState(
  state: PersistedWorkspaceState,
  id: string
): PersistedWorkspaceState {
  return touch({
    ...state,
    assignments: state.assignments.filter((a) => a.id !== id),
  });
}

export function createHolidayInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<PublicHoliday, 'id'>
): PersistedWorkspaceState {
  const input = createHolidaySchema.parse(rawInput);
  const id = `hol-${input.holidayDate}`;
  const holiday: PublicHoliday = { id, ...input, name: input.name.trim() };

  const existingIdx = state.holidays.findIndex((h) => h.holidayDate === input.holidayDate);
  const holidays =
    existingIdx >= 0
      ? state.holidays.map((h, i) => (i === existingIdx ? holiday : h))
      : [...state.holidays, holiday].sort((a, b) => a.holidayDate.localeCompare(b.holidayDate));

  return touch({
    ...state,
    holidays,
  });
}

export function deleteHolidayInState(
  state: PersistedWorkspaceState,
  id: string
): PersistedWorkspaceState {
  return touch({
    ...state,
    holidays: state.holidays.filter((h) => h.id !== id),
  });
}

export function addAvailabilityAndEvaluateImpactInState(
  state: PersistedWorkspaceState,
  rawInput: Omit<AvailabilityEntry, 'id' | 'createdAt'>
): {
  state: PersistedWorkspaceState;
  impact: {
    id: string;
    updatedEntriesCount: number;
    affectedBrands: string[];
    exposedCriticalConflicts: number;
  };
} {
  const input = createAvailabilitySchema.parse(rawInput);
  const createdAt = new Date().toISOString();
  const entry: AvailabilityEntry = {
    id: makeId('avail'),
    createdAt,
    ...input,
    reason: input.reason.trim(),
  };

  const nextAvailability = [entry, ...state.availability];
  const emp = state.employees.find((e) => e.id === input.employeeId);
  const empName = emp?.fullName ?? input.employeeId;

  const startMonth = input.startDate.slice(0, 7);
  const endMonth = input.endDate.slice(0, 7);

  let updatedEntriesCount = 0;
  const newlyExposedBrands = new Set<string>();
  let totalNewCriticalConflicts = 0;

  let nextRuns = [...state.rosterRuns];
  const nextEntriesByMonth = { ...state.rosterEntriesByMonth };
  let nextLogs = state.changeLogs;

  if (input.status === 'APPROVED') {
    const mappedStatus = mapAvailabilityToStatus(entry);
    const holidayMap = new Map(state.holidays.map((h) => [h.holidayDate, h]));

    for (const run of state.rosterRuns) {
      if (run.monthKey < startMonth || run.monthKey > endMonth) continue;

      const currentMonthEntries = nextEntriesByMonth[run.monthKey] ?? [];
      const updatedMonthEntries = currentMonthEntries.map((cell) => {
        if (
          cell.employeeId !== input.employeeId ||
          cell.workDate < input.startDate ||
          cell.workDate > input.endDate
        ) {
          return cell;
        }

        updatedEntriesCount += 1;
        let nextDuties: CoveredDuty[] = [];
        const nextFlags: string[] = [];

        if (mappedStatus === 'WORKING') {
          nextFlags.push('AVAILABILITY_OVERRIDE');
          const empAsgns = state.assignments.filter(
            (a) =>
              a.employeeId === input.employeeId && isAssignmentEffectiveOnDate(a, cell.workDate)
          );
          for (const asgn of empAsgns) {
            const brand = state.brands.find((b) => b.id === asgn.brandId);
            const proc = state.processes.find((p) => p.id === asgn.processId);
            const rule = state.brandProcessRules.find(
              (r) => r.brandId === asgn.brandId && r.processId === asgn.processId
            );
            if (!brand || !proc || !rule) continue;
            const op = evaluateOperatingDay(rule, brand, cell.workDate, holidayMap);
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

        return {
          ...cell,
          status: mappedStatus,
          coveredDuties: nextDuties,
          flags: nextFlags,
          isManualOverride: true,
          overrideNote: `Updated from availability: ${input.entryType} (${input.reason || 'Logged post-generation'})`,
        };
      });

      nextEntriesByMonth[run.monthKey] = updatedMonthEntries;

      const validation = validateRoster({
        monthKey: run.monthKey,
        entries: updatedMonthEntries,
        employees: state.employees,
        brands: state.brands,
        processes: state.processes,
        brandProcessRules: state.brandProcessRules,
        assignments: state.assignments,
        holidays: state.holidays,
        availability: nextAvailability,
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
      nextRuns = nextRuns.map((r) =>
        r.id === run.id
          ? {
              ...r,
              status: hasAnyCritical
                ? 'NEEDS_REVIEW'
                : r.status === 'PUBLISHED'
                ? 'PUBLISHED'
                : 'DRAFT',
            }
          : r
      );

      const brandSummary =
        newlyExposedBrands.size > 0
          ? `Exposed ${impactedConflicts.length} coverage gap(s) across ${Array.from(newlyExposedBrands).join(', ')}.`
          : 'Remaining assigned team maintained required coverage (0 gaps exposed).';

      nextLogs = appendLog(nextLogs, {
        monthKey: run.monthKey,
        changeType: 'AVAILABILITY_ADDED',
        summary: `${empName} marked ${input.entryType.replace(/_/g, ' ')} (${input.startDate} to ${input.endDate}). ${brandSummary}`,
        affectedDatesCount: updatedEntriesCount,
        affectedBrandsCount: newlyExposedBrands.size,
      });
    }
  }

  return {
    state: touch({
      ...state,
      availability: nextAvailability,
      rosterRuns: nextRuns,
      rosterEntriesByMonth: nextEntriesByMonth,
      changeLogs: nextLogs,
    }),
    impact: {
      id: entry.id,
      updatedEntriesCount,
      affectedBrands: Array.from(newlyExposedBrands),
      exposedCriticalConflicts: totalNewCriticalConflicts,
    },
  };
}

export function deleteAvailabilityInState(
  state: PersistedWorkspaceState,
  id: string
): PersistedWorkspaceState {
  return touch({
    ...state,
    availability: state.availability.filter((a) => a.id !== id),
  });
}

export function generateMonthlyRosterInState(
  state: PersistedWorkspaceState,
  rawParams: { monthKey: string; preserveManualOverrides?: boolean }
): PersistedWorkspaceState {
  const { monthKey, preserveManualOverrides } = generateRosterSchema.parse(rawParams);
  const existingRun = state.rosterRuns.find((r) => r.monthKey === monthKey);
  const rosterRunId = existingRun?.id ?? `run_${monthKey}`;
  const existingEntries = preserveManualOverrides
    ? state.rosterEntriesByMonth[monthKey] ?? []
    : [];

  const generated = generateMonthlyRoster({
    monthKey,
    rosterRunId,
    employees: state.employees,
    brands: state.brands,
    processes: state.processes,
    brandProcessRules: state.brandProcessRules,
    assignments: state.assignments,
    holidays: state.holidays,
    availability: state.availability,
    existingEntries,
    preserveManualOverrides,
  });

  const criticalCount = generated.conflicts.filter((c) => c.severity === 'CRITICAL').length;
  const runStatus: RosterRun['status'] = criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT';
  const nowIso = new Date().toISOString();

  const run: RosterRun = {
    id: rosterRunId,
    monthKey,
    status: runStatus,
    generatedAt: nowIso,
    publishedAt: null,
    notes: preserveManualOverrides
      ? 'Regenerated preserving manual cell overrides.'
      : 'Full automated monthly roster generation.',
  };

  const nextRuns = existingRun
    ? state.rosterRuns.map((r) => (r.monthKey === monthKey ? run : r))
    : [run, ...state.rosterRuns].sort((a, b) => b.monthKey.localeCompare(a.monthKey));

  return touch({
    ...state,
    rosterRuns: nextRuns,
    rosterEntriesByMonth: {
      ...state.rosterEntriesByMonth,
      [monthKey]: generated.entries,
    },
    changeLogs: appendLog(state.changeLogs, {
      monthKey,
      changeType: 'ROSTER_GENERATED',
      summary: `Generated ${monthKey} roster (${generated.entries.length} schedule cells, ${criticalCount} critical conflicts).`,
      affectedDatesCount: getDaysInMonth(monthKey).length,
      affectedBrandsCount: state.brands.filter((b) => b.status === 'ACTIVE').length,
    }),
  });
}

export function updateRosterCellInState(
  state: PersistedWorkspaceState,
  rawInput: {
    monthKey: string;
    employeeId: string;
    workDate: string;
    status: RosterDayStatus;
    shiftType?: ShiftType;
    coveredDuties?: CoveredDuty[];
    overrideNote?: string | null;
  }
): PersistedWorkspaceState {
  const input = updateRosterCellSchema.parse(rawInput);
  const emp = state.employees.find((e) => e.id === input.employeeId);
  if (!emp) throw new Error(`Employee "${input.employeeId}" not found.`);

  let nextState = state;
  if (!nextState.rosterRuns.some((r) => r.monthKey === input.monthKey)) {
    nextState = generateMonthlyRosterInState(nextState, { monthKey: input.monthKey });
  }

  const run = nextState.rosterRuns.find((r) => r.monthKey === input.monthKey)!;
  const shiftType = input.shiftType ?? emp.shiftType;
  let coveredDuties = input.coveredDuties;

  if (input.status === 'WORKING' && !coveredDuties) {
    const holidayMap = new Map(nextState.holidays.map((h) => [h.holidayDate, h]));
    const empAsgns = nextState.assignments.filter(
      (a) => a.employeeId === input.employeeId && isAssignmentEffectiveOnDate(a, input.workDate)
    );
    coveredDuties = [];
    for (const asgn of empAsgns) {
      const brand = nextState.brands.find((b) => b.id === asgn.brandId);
      const proc = nextState.processes.find((p) => p.id === asgn.processId);
      const rule = nextState.brandProcessRules.find(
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

  const entry: RosterEntry = {
    id: `re_${input.monthKey}_${input.employeeId}_${input.workDate}`,
    rosterRunId: run.id,
    monthKey: input.monthKey,
    workDate: input.workDate,
    employeeId: input.employeeId,
    status: input.status,
    shiftType,
    coveredDuties: coveredDuties ?? [],
    isManualOverride: true,
    overrideNote: input.overrideNote ?? 'Manual schedule edit by operations manager',
    flags: input.status === 'WORKING' ? ['MANUAL_EDIT'] : [input.status, 'MANUAL_EDIT'],
  };

  const monthEntries = nextState.rosterEntriesByMonth[input.monthKey] ?? [];
  const existingIdx = monthEntries.findIndex(
    (e) => e.employeeId === input.employeeId && e.workDate === input.workDate
  );
  const updatedMonthEntries =
    existingIdx >= 0
      ? monthEntries.map((e, i) => (i === existingIdx ? entry : e))
      : [...monthEntries, entry];

  const validation = validateRoster({
    monthKey: input.monthKey,
    entries: updatedMonthEntries,
    employees: nextState.employees,
    brands: nextState.brands,
    processes: nextState.processes,
    brandProcessRules: nextState.brandProcessRules,
    assignments: nextState.assignments,
    holidays: nextState.holidays,
    availability: nextState.availability,
  });

  const criticalCount = validation.conflicts.filter((c) => c.severity === 'CRITICAL').length;

  return touch({
    ...nextState,
    rosterRuns: nextState.rosterRuns.map((r) =>
      r.id === run.id ? { ...r, status: criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT' } : r
    ),
    rosterEntriesByMonth: {
      ...nextState.rosterEntriesByMonth,
      [input.monthKey]: updatedMonthEntries,
    },
    changeLogs: appendLog(nextState.changeLogs, {
      monthKey: input.monthKey,
      changeType: 'MANUAL_CELL_EDIT',
      summary: `Manual update for ${emp.fullName} on ${input.workDate}: set to ${input.status.replace(/_/g, ' ')} (${(coveredDuties ?? []).length} duties).`,
      affectedDatesCount: 1,
      affectedBrandsCount: new Set((coveredDuties ?? []).map((d) => d.brandId)).size,
    }),
  });
}

export function applyConflictResolutionInState(
  state: PersistedWorkspaceState,
  rawInput: {
    monthKey: string;
    workDate: string;
    targetEmployeeId: string;
    brandId: string;
    processId: string;
    strategy: string;
    addPermanentBackupAssignment?: boolean;
  }
): PersistedWorkspaceState {
  const input = resolveConflictSchema.parse(rawInput);
  const emp = state.employees.find((e) => e.id === input.targetEmployeeId);
  const brand = state.brands.find((b) => b.id === input.brandId);
  const proc = state.processes.find((p) => p.id === input.processId);
  const run = state.rosterRuns.find((r) => r.monthKey === input.monthKey);

  if (!emp || !brand || !proc || !run) {
    throw new Error('Resolution target employee, brand, process, or roster run not found.');
  }

  const monthEntries = state.rosterEntriesByMonth[input.monthKey] ?? [];
  const existingCell = monthEntries.find(
    (e) => e.employeeId === emp.id && e.workDate === input.workDate
  );

  const existingDuties: CoveredDuty[] =
    existingCell && existingCell.status === 'WORKING' ? [...existingCell.coveredDuties] : [];

  if (!existingDuties.some((d) => d.brandId === brand.id && d.processId === proc.id)) {
    existingDuties.push({
      brandId: brand.id,
      brandCode: brand.code,
      brandName: brand.name,
      processId: proc.id,
      processCode: proc.code,
      processName: proc.name,
      allocationRole: input.strategy === 'OVERRIDE_WEEKLY_OFF' ? 'PRIMARY' : 'BACKUP',
    });
  }

  const updatedCell: RosterEntry = {
    id: `re_${input.monthKey}_${emp.id}_${input.workDate}`,
    rosterRunId: run.id,
    monthKey: input.monthKey,
    workDate: input.workDate,
    employeeId: emp.id,
    status: 'WORKING',
    shiftType: emp.shiftType,
    coveredDuties: existingDuties,
    isManualOverride: true,
    overrideNote:
      input.strategy === 'OVERRIDE_WEEKLY_OFF'
        ? `Weekly off overridden to cover ${brand.code} ${proc.code}`
        : `Assigned backup coverage for ${brand.code} ${proc.code}`,
    flags: ['CONFLICT_RESOLVED'],
  };

  const updatedMonthEntries = existingCell
    ? monthEntries.map((e) =>
        e.employeeId === emp.id && e.workDate === input.workDate ? updatedCell : e
      )
    : [...monthEntries, updatedCell];

  let nextAssignments = state.assignments;
  if (
    input.addPermanentBackupAssignment &&
    !nextAssignments.some(
      (a) => a.employeeId === emp.id && a.brandId === brand.id && a.processId === proc.id
    )
  ) {
    nextAssignments = [
      ...nextAssignments,
      {
        id: makeId('asg'),
        employeeId: emp.id,
        brandId: brand.id,
        processId: proc.id,
        allocationRole: 'BACKUP',
        allocationPct: 20,
        effectiveFrom: null,
        effectiveTo: null,
      },
    ];
  }

  const validation = validateRoster({
    monthKey: input.monthKey,
    entries: updatedMonthEntries,
    employees: state.employees,
    brands: state.brands,
    processes: state.processes,
    brandProcessRules: state.brandProcessRules,
    assignments: nextAssignments,
    holidays: state.holidays,
    availability: state.availability,
  });

  const criticalCount = validation.conflicts.filter((c) => c.severity === 'CRITICAL').length;

  return touch({
    ...state,
    assignments: nextAssignments,
    rosterRuns: state.rosterRuns.map((r) =>
      r.id === run.id ? { ...r, status: criticalCount > 0 ? 'NEEDS_REVIEW' : 'DRAFT' } : r
    ),
    rosterEntriesByMonth: {
      ...state.rosterEntriesByMonth,
      [input.monthKey]: updatedMonthEntries,
    },
    changeLogs: appendLog(state.changeLogs, {
      monthKey: input.monthKey,
      changeType: 'CONFLICT_RESOLVED',
      summary: `Resolved ${brand.name} (${proc.code}) gap on ${input.workDate} by assigning ${emp.fullName} (${input.strategy.replace(/_/g, ' ')}).`,
      affectedDatesCount: 1,
      affectedBrandsCount: 1,
    }),
  });
}

export function publishRosterRunInState(
  state: PersistedWorkspaceState,
  rawParams: { monthKey: string; force?: boolean }
): {
  state: PersistedWorkspaceState;
  published: boolean;
  criticalCount: number;
  message?: string;
} {
  const { monthKey, force } = publishRosterSchema.parse(rawParams);
  const run = state.rosterRuns.find((r) => r.monthKey === monthKey);
  if (!run) {
    throw new Error(`No generated roster exists for ${monthKey}.`);
  }

  const entries = state.rosterEntriesByMonth[monthKey] ?? [];
  const validation = validateRoster({
    monthKey,
    entries,
    employees: state.employees,
    brands: state.brands,
    processes: state.processes,
    brandProcessRules: state.brandProcessRules,
    assignments: state.assignments,
    holidays: state.holidays,
    availability: state.availability,
  });

  const critical = validation.conflicts.filter((c) => c.severity === 'CRITICAL');
  if (critical.length > 0 && !force) {
    return {
      state,
      published: false,
      criticalCount: critical.length,
      message: `Cannot publish ${monthKey} while ${critical.length} critical coverage conflict(s) remain unresolved.`,
    };
  }

  const nowIso = new Date().toISOString();
  return {
    published: true,
    criticalCount: critical.length,
    state: touch({
      ...state,
      rosterRuns: state.rosterRuns.map((r) =>
        r.id === run.id ? { ...r, status: 'PUBLISHED', publishedAt: nowIso } : r
      ),
      changeLogs: appendLog(state.changeLogs, {
        monthKey,
        changeType: 'ROSTER_PUBLISHED',
        summary: `Published ${monthKey} monthly roster (${critical.length} open critical alerts${force && critical.length > 0 ? ', force-published by manager' : ''}).`,
        affectedDatesCount: getDaysInMonth(monthKey).length,
        affectedBrandsCount: state.brands.filter((b) => b.status === 'ACTIVE').length,
      }),
    }),
  };
}
