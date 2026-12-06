import type {
  AllocationRole,
  AvailabilityEntry,
  Brand,
  BrandProcessRule,
  CoveredDuty,
  DailyBrandProcessCoverage,
  Employee,
  EmployeeAssignment,
  ProcessType,
  PublicHoliday,
  ResolutionOption,
  RosterConflict,
  RosterDayStatus,
  RosterEntry,
  ShiftType,
} from '../types';
import {
  DAY_NAMES_SHORT,
  getDayOfWeek,
  getDaysInMonth,
  groupDatesIntoWeeks,
  isDateInRange,
} from './date-utils';

export interface OperatingEvaluation {
  isOperatingDay: boolean;
  requiredCount: number;
  nonOperatingReason: string | null;
}

export function isShiftCompatible(empShift: ShiftType, reqShift: ShiftType): boolean {
  if (empShift === 'GENERAL' || reqShift === 'GENERAL') {
    return true;
  }
  return empShift === reqShift;
}

export function evaluateOperatingDay(
  rule: BrandProcessRule,
  brand: Brand,
  workDate: string,
  holidayByDate: Map<string, PublicHoliday>
): OperatingEvaluation {
  if (!rule.isActive || brand.status !== 'ACTIVE') {
    return {
      isOperatingDay: false,
      requiredCount: 0,
      nonOperatingReason: brand.status !== 'ACTIVE' ? 'Brand paused' : 'Process inactive',
    };
  }

  const dow = getDayOfWeek(workDate);
  const holiday = holidayByDate.get(workDate);

  if (rule.calendarMode === '365_DAYS') {
    if (holiday?.appliesTo365) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: `365-day holiday: ${holiday.name}`,
      };
    }
  } else if (rule.calendarMode === 'DAILY_EXCEPT_HOLIDAYS') {
    if (holiday) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: `Public holiday: ${holiday.name}`,
      };
    }
  } else if (rule.calendarMode === 'SUNDAYS_AND_HOLIDAYS_OFF') {
    if (holiday) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: `Public holiday: ${holiday.name}`,
      };
    }
    if (dow === 0) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: 'Sunday off',
      };
    }
  } else if (rule.calendarMode === 'WEEKDAYS_ONLY') {
    if (holiday) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: `Public holiday: ${holiday.name}`,
      };
    }
    if (dow === 0 || dow === 6) {
      return {
        isOperatingDay: false,
        requiredCount: 0,
        nonOperatingReason: 'Weekend off',
      };
    }
  }

  const override = rule.dayOverrides?.[String(dow)];
  const requiredCount =
    typeof override === 'number'
      ? Math.max(0, override)
      : dow === 0 || dow === 6
      ? rule.minCoverageWeekend
      : rule.minCoverageWeekday;

  if (requiredCount === 0) {
    return {
      isOperatingDay: false,
      requiredCount: 0,
      nonOperatingReason: 'Minimum staffing set to 0',
    };
  }

  return {
    isOperatingDay: true,
    requiredCount,
    nonOperatingReason: null,
  };
}

export function isAssignmentEffectiveOnDate(
  assignment: EmployeeAssignment,
  workDate: string
): boolean {
  if (assignment.effectiveFrom && workDate < assignment.effectiveFrom) {
    return false;
  }
  if (assignment.effectiveTo && workDate > assignment.effectiveTo) {
    return false;
  }
  return true;
}

export function getApprovedAvailabilityOnDate(
  employeeId: string,
  workDate: string,
  availability: AvailabilityEntry[]
): AvailabilityEntry | null {
  const matches = availability.filter(
    (item) =>
      item.employeeId === employeeId &&
      item.status === 'APPROVED' &&
      isDateInRange(workDate, item.startDate, item.endDate)
  );
  if (matches.length === 0) return null;
  const override = matches.find((m) => m.entryType === 'AVAILABLE_OVERRIDE');
  if (override) return override;
  return matches[0];
}

export function mapAvailabilityToStatus(entry: AvailabilityEntry): RosterDayStatus {
  switch (entry.entryType) {
    case 'PLANNED_LEAVE':
      return 'PLANNED_LEAVE';
    case 'COMP_OFF':
      return 'COMP_OFF';
    case 'AVAILABLE_OVERRIDE':
      return 'WORKING';
    case 'EMERGENCY_LEAVE':
    case 'UNAVAILABLE':
    default:
      return 'UNAVAILABLE';
  }
}

export interface GenerateRosterInput {
  monthKey: string;
  rosterRunId: string;
  employees: Employee[];
  brands: Brand[];
  processes: ProcessType[];
  brandProcessRules: BrandProcessRule[];
  assignments: EmployeeAssignment[];
  holidays: PublicHoliday[];
  availability: AvailabilityEntry[];
  existingEntries?: RosterEntry[];
  preserveManualOverrides?: boolean;
}

export interface GenerateRosterResult {
  entries: RosterEntry[];
  conflicts: RosterConflict[];
  coverageMatrix: DailyBrandProcessCoverage[];
}

function getTargetWeeklyOffCount(emp: Employee, weekIndex: number, weekLen: number): number {
  if (weekLen <= 2) return 0;
  if (emp.weeklyOffPattern === '2_DAYS_OFF') {
    return weekLen >= 5 ? 2 : 1;
  }
  if (emp.weeklyOffPattern === 'ALTERNATE_SAT_SUN') {
    if (weekLen >= 5 && weekIndex % 2 === 0) {
      return 2;
    }
    return weekLen >= 3 ? 1 : 0;
  }
  return weekLen >= 4 ? 1 : 0;
}

function rolePriority(role: AllocationRole): number {
  if (role === 'PRIMARY') return 3;
  if (role === 'SHARED') return 2;
  return 1;
}

export function generateMonthlyRoster(input: GenerateRosterInput): GenerateRosterResult {
  const {
    monthKey,
    rosterRunId,
    employees,
    brands,
    processes,
    brandProcessRules,
    assignments,
    holidays,
    availability,
    existingEntries = [],
    preserveManualOverrides = false,
  } = input;

  const monthDays = getDaysInMonth(monthKey);
  const weeks = groupDatesIntoWeeks(monthDays);
  const activeEmployees = employees.filter((e) => e.status === 'ACTIVE');

  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const processMap = new Map(processes.map((p) => [p.id, p]));
  const holidayByDate = new Map(holidays.map((h) => [h.holidayDate, h]));

  const existingManualMap = new Map<string, RosterEntry>();
  if (preserveManualOverrides) {
    for (const entry of existingEntries) {
      if (entry.isManualOverride) {
        existingManualMap.set(`${entry.employeeId}::${entry.workDate}`, entry);
      }
    }
  }

  // Precompute active rules and operating calendar per date
  const activeRules = brandProcessRules.filter((r) => {
    const brand = brandMap.get(r.brandId);
    return r.isActive && brand?.status === 'ACTIVE';
  });

  const operatingByRuleDate = new Map<string, OperatingEvaluation>();
  for (const rule of activeRules) {
    const brand = brandMap.get(rule.brandId)!;
    for (const date of monthDays) {
      operatingByRuleDate.set(
        `${rule.id}::${date}`,
        evaluateOperatingDay(rule, brand, date, holidayByDate)
      );
    }
  }

  // Assignments grouped by employee and by brand+process
  const assignmentsByEmployee = new Map<string, EmployeeAssignment[]>();
  const assignmentsByRuleKey = new Map<string, EmployeeAssignment[]>();
  for (const asgn of assignments) {
    const empList = assignmentsByEmployee.get(asgn.employeeId) ?? [];
    empList.push(asgn);
    assignmentsByEmployee.set(asgn.employeeId, empList);

    const key = `${asgn.brandId}::${asgn.processId}`;
    const ruleList = assignmentsByRuleKey.get(key) ?? [];
    ruleList.push(asgn);
    assignmentsByRuleKey.set(key, ruleList);
  }

  // Grid state: employeeId -> workDate -> initial status & flags
  const statusGrid = new Map<string, Map<string, RosterDayStatus>>();
  const lockedGrid = new Map<string, Set<string>>();
  const flagsGrid = new Map<string, Map<string, string[]>>();
  const manualOverrideGrid = new Map<string, Map<string, RosterEntry>>();

  for (const emp of activeEmployees) {
    const empStatuses = new Map<string, RosterDayStatus>();
    const locked = new Set<string>();
    const empFlags = new Map<string, string[]>();
    const empManual = new Map<string, RosterEntry>();

    const empAsgns = assignmentsByEmployee.get(emp.id) ?? [];

    for (const date of monthDays) {
      const manual = existingManualMap.get(`${emp.id}::${date}`);
      if (manual) {
        empStatuses.set(date, manual.status);
        locked.add(date);
        empFlags.set(date, [...manual.flags]);
        empManual.set(date, manual);
        continue;
      }

      const avail = getApprovedAvailabilityOnDate(emp.id, date, availability);
      if (avail) {
        const mapped = mapAvailabilityToStatus(avail);
        empStatuses.set(date, mapped);
        locked.add(date);
        empFlags.set(
          date,
          mapped === 'WORKING' ? ['AVAILABILITY_OVERRIDE'] : [avail.entryType]
        );
        continue;
      }

      // Check whether any assigned rule operates on this date
      const effectiveToday = empAsgns.filter((a) => isAssignmentEffectiveOnDate(a, date));
      const anyOperating = effectiveToday.some((a) => {
        const rule = activeRules.find(
          (r) => r.brandId === a.brandId && r.processId === a.processId
        );
        if (!rule) return false;
        return operatingByRuleDate.get(`${rule.id}::${date}`)?.isOperatingDay ?? false;
      });

      const holiday = holidayByDate.get(date);

      if (holiday && effectiveToday.length > 0 && !anyOperating) {
        empStatuses.set(date, 'PUBLIC_HOLIDAY');
        locked.add(date);
        empFlags.set(date, [`HOLIDAY:${holiday.name}`]);
      } else {
        empStatuses.set(date, 'WORKING');
        empFlags.set(date, []);
      }
    }

    statusGrid.set(emp.id, empStatuses);
    lockedGrid.set(emp.id, locked);
    flagsGrid.set(emp.id, empFlags);
    manualOverrideGrid.set(emp.id, empManual);
  }

  // Helper to evaluate how much coverage deficit taking `workDate` off would create for `emp`
  function computeCoverageShortfallCost(empId: string, workDate: string): number {
    const empAsgns = (assignmentsByEmployee.get(empId) ?? []).filter((a) =>
      isAssignmentEffectiveOnDate(a, workDate)
    );
    let cost = 0;

    for (const asgn of empAsgns) {
      const rule = activeRules.find(
        (r) => r.brandId === asgn.brandId && r.processId === asgn.processId
      );
      if (!rule) continue;
      const op = operatingByRuleDate.get(`${rule.id}::${workDate}`);
      if (!op || !op.isOperatingDay) continue;

      const peers = (assignmentsByRuleKey.get(`${asgn.brandId}::${asgn.processId}`) ?? []).filter(
        (p) => isAssignmentEffectiveOnDate(p, workDate)
      );

      let workingWithoutMe = 0;
      for (const peer of peers) {
        if (peer.employeeId === empId) continue;
        const peerStatus = statusGrid.get(peer.employeeId)?.get(workDate);
        if (peerStatus === 'WORKING') {
          workingWithoutMe += 1;
        }
      }

      if (workingWithoutMe < op.requiredCount) {
        // Primary/single-resource deficits carry higher penalty than backup-only deficits
        const deficit = op.requiredCount - workingWithoutMe;
        const weight = peers.length === 1 ? 1000 : 250;
        cost += deficit * weight;
      }
    }

    return cost;
  }

  // Helper to count how many assigned peers on the same rules are ALREADY off on `workDate`
  function countPeersAlreadyOff(empId: string, workDate: string): number {
    const empAsgns = assignmentsByEmployee.get(empId) ?? [];
    let offPeers = 0;
    const seen = new Set<string>();
    for (const asgn of empAsgns) {
      const peers = assignmentsByRuleKey.get(`${asgn.brandId}::${asgn.processId}`) ?? [];
      for (const peer of peers) {
        if (peer.employeeId === empId || seen.has(peer.employeeId)) continue;
        seen.add(peer.employeeId);
        const st = statusGrid.get(peer.employeeId)?.get(workDate);
        if (st && st !== 'WORKING') {
          offPeers += 1;
        }
      }
    }
    return offPeers;
  }

  // Step B: Place weekly offs per week prioritizing mandatory coverage, then employee preference
  // Process dedicated/multi-brand primary owners first, backups/floaters after so staggering works cleanly
  const orderedEmployees = [...activeEmployees].sort((a, b) => {
    const aPrimary = (assignmentsByEmployee.get(a.id) ?? []).filter(
      (x) => x.allocationRole === 'PRIMARY'
    ).length;
    const bPrimary = (assignmentsByEmployee.get(b.id) ?? []).filter(
      (x) => x.allocationRole === 'PRIMARY'
    ).length;
    if (aPrimary !== bPrimary) return bPrimary - aPrimary;
    return a.employeeCode.localeCompare(b.employeeCode);
  });

  weeks.forEach((weekDates, weekIndex) => {
    for (const emp of orderedEmployees) {
      const empStatuses = statusGrid.get(emp.id)!;
      const locked = lockedGrid.get(emp.id)!;
      const empFlags = flagsGrid.get(emp.id)!;

      const targetOffs = getTargetWeeklyOffCount(emp, weekIndex, weekDates.length);
      if (targetOffs === 0) continue;

      let existingWeeklyOffs = 0;
      for (const d of weekDates) {
        const st = empStatuses.get(d);
        if (st === 'WEEKLY_OFF') {
          existingWeeklyOffs += 1;
        }
      }

      // If employee already has a non-working public holiday or approved leave reducing week load,
      // still aim for their scheduled weekly off unless they are off >= 4 days that week.
      const totalLeavesInWeek = weekDates.filter((d) => {
        const st = empStatuses.get(d);
        return st === 'PLANNED_LEAVE' || st === 'COMP_OFF' || st === 'UNAVAILABLE';
      }).length;
      if (totalLeavesInWeek >= 4) {
        continue;
      }

      while (existingWeeklyOffs < targetOffs) {
        const candidates = weekDates.filter(
          (d) => !locked.has(d) && empStatuses.get(d) === 'WORKING'
        );
        if (candidates.length === 0) break;

        let bestDate: string | null = null;
        let bestScore = -Infinity;
        let bestShortfall = Infinity;

        for (const d of candidates) {
          const dow = getDayOfWeek(d);
          const shortfall = computeCoverageShortfallCost(emp.id, d);
          const offPeers = countPeersAlreadyOff(emp.id, d);

          let prefBonus = 0;
          if (emp.preferredWeeklyOffDay !== null && dow === emp.preferredWeeklyOffDay) {
            prefBonus = 100;
          } else if (emp.secondaryWeeklyOffDay !== null && dow === emp.secondaryWeeklyOffDay) {
            prefBonus = 80;
          } else if (
            emp.weeklyOffPattern === 'ALTERNATE_SAT_SUN' &&
            weekIndex % 2 === 0 &&
            dow === 6
          ) {
            prefBonus = 75;
          } else if (dow === 0) {
            prefBonus = 20;
          }

          // Mandatory coverage strictly beats preference
          const score = -shortfall * 10 + prefBonus - offPeers * 15;
          if (score > bestScore) {
            bestScore = score;
            bestDate = d;
            bestShortfall = shortfall;
          }
        }

        if (!bestDate) break;

        empStatuses.set(bestDate, 'WEEKLY_OFF');
        locked.add(bestDate);
        existingWeeklyOffs += 1;

        const chosenDow = getDayOfWeek(bestDate);
        const preferredDayInWeek =
          emp.preferredWeeklyOffDay !== null &&
          weekDates.some((d) => getDayOfWeek(d) === emp.preferredWeeklyOffDay);

        const flags = empFlags.get(bestDate) ?? [];
        if (
          preferredDayInWeek &&
          emp.preferredWeeklyOffDay !== null &&
          chosenDow !== emp.preferredWeeklyOffDay &&
          bestShortfall === 0
        ) {
          flags.push(
            `PREFERENCE_OVERRIDDEN:Preferred ${DAY_NAMES_SHORT[emp.preferredWeeklyOffDay]} shifted to ${DAY_NAMES_SHORT[chosenDow]} to preserve coverage`
          );
        } else if (bestShortfall > 0) {
          flags.push('COVERAGE_AT_RISK:Weekly off creates brand coverage gap');
        }
        empFlags.set(bestDate, flags);
      }
    }
  });

  // Step C: Build RosterEntry objects & populate coveredDuties based on actual operating needs
  // First pass collects non-backup active coverage per (brand, process, date) so backups know when to step in
  const primarySharedCounts = new Map<string, number>();
  for (const date of monthDays) {
    for (const emp of activeEmployees) {
      if (statusGrid.get(emp.id)!.get(date) !== 'WORKING') continue;
      const empAsgns = (assignmentsByEmployee.get(emp.id) ?? []).filter((a) =>
        isAssignmentEffectiveOnDate(a, date)
      );
      for (const asgn of empAsgns) {
        if (asgn.allocationRole === 'PRIMARY' || asgn.allocationRole === 'SHARED') {
          const k = `${asgn.brandId}::${asgn.processId}::${date}`;
          primarySharedCounts.set(k, (primarySharedCounts.get(k) ?? 0) + 1);
        }
      }
    }
  }

  const backupAssignedCounts = new Map<string, number>();
  const entries: RosterEntry[] = [];

  for (const emp of activeEmployees) {
    const empStatuses = statusGrid.get(emp.id)!;
    const empFlags = flagsGrid.get(emp.id)!;
    const empManual = manualOverrideGrid.get(emp.id)!;
    const empAsgns = [...(assignmentsByEmployee.get(emp.id) ?? [])].sort(
      (a, b) => rolePriority(b.allocationRole) - rolePriority(a.allocationRole)
    );

    for (const date of monthDays) {
      const manual = empManual.get(date);
      if (manual) {
        entries.push(manual);
        continue;
      }

      const status = empStatuses.get(date) ?? 'WORKING';
      const flags = [...(empFlags.get(date) ?? [])];
      const coveredDuties: CoveredDuty[] = [];

      if (status === 'WORKING') {
        const effectiveToday = empAsgns.filter((a) => isAssignmentEffectiveOnDate(a, date));
        for (const asgn of effectiveToday) {
          const brand = brandMap.get(asgn.brandId);
          const proc = processMap.get(asgn.processId);
          const rule = activeRules.find(
            (r) => r.brandId === asgn.brandId && r.processId === asgn.processId
          );
          if (!brand || !proc || !rule) continue;

          const op = operatingByRuleDate.get(`${rule.id}::${date}`);
          if (!op || !op.isOperatingDay) continue;

          const ruleDateKey = `${asgn.brandId}::${asgn.processId}::${date}`;
          const baseCount = primarySharedCounts.get(ruleDateKey) ?? 0;
          const usedBackup = backupAssignedCounts.get(ruleDateKey) ?? 0;

          if (asgn.allocationRole === 'BACKUP') {
            if (baseCount + usedBackup < op.requiredCount) {
              backupAssignedCounts.set(ruleDateKey, usedBackup + 1);
              coveredDuties.push({
                brandId: brand.id,
                brandCode: brand.code,
                brandName: brand.name,
                processId: proc.id,
                processCode: proc.code,
                processName: proc.name,
                allocationRole: 'BACKUP',
              });
            }
          } else {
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

          if (!isShiftCompatible(emp.shiftType, rule.requiredShiftType)) {
            flags.push(
              `SHIFT_MISMATCH:${brand.code} ${proc.code} requires ${rule.requiredShiftType}, employee on ${emp.shiftType}`
            );
          }
        }

        const distinctBrands = new Set(coveredDuties.map((d) => d.brandId));
        if (distinctBrands.size > emp.maxConcurrentBrands) {
          flags.push(
            `MULTI_BRAND_OVERLOAD:Covering ${distinctBrands.size} brands (limit ${emp.maxConcurrentBrands})`
          );
        }
      }

      entries.push({
        id: `re_${monthKey}_${emp.id}_${date}`,
        rosterRunId,
        monthKey,
        workDate: date,
        employeeId: emp.id,
        status,
        shiftType: emp.shiftType,
        coveredDuties,
        isManualOverride: false,
        overrideNote: null,
        flags: Array.from(new Set(flags)),
      });
    }
  }

  const validation = validateRoster({
    monthKey,
    entries,
    employees,
    brands,
    processes,
    brandProcessRules,
    assignments,
    holidays,
    availability,
  });

  return {
    entries,
    conflicts: validation.conflicts,
    coverageMatrix: validation.coverageMatrix,
  };
}

export interface ValidateRosterInput {
  monthKey: string;
  entries: RosterEntry[];
  employees: Employee[];
  brands: Brand[];
  processes: ProcessType[];
  brandProcessRules: BrandProcessRule[];
  assignments: EmployeeAssignment[];
  holidays: PublicHoliday[];
  availability: AvailabilityEntry[];
}

export interface ValidateRosterResult {
  conflicts: RosterConflict[];
  coverageMatrix: DailyBrandProcessCoverage[];
}

export function validateRoster(input: ValidateRosterInput): ValidateRosterResult {
  const {
    monthKey,
    entries,
    employees,
    brands,
    processes,
    brandProcessRules,
    assignments,
    holidays,
    availability,
  } = input;

  const monthDays = getDaysInMonth(monthKey);
  const brandMap = new Map(brands.map((b) => [b.id, b]));
  const processMap = new Map(processes.map((p) => [p.id, p]));
  const employeeMap = new Map(employees.map((e) => [e.id, e]));
  const holidayByDate = new Map(holidays.map((h) => [h.holidayDate, h]));

  const entryByEmpDate = new Map<string, RosterEntry>();
  const workingByDate = new Map<string, RosterEntry[]>();

  for (const entry of entries) {
    entryByEmpDate.set(`${entry.employeeId}::${entry.workDate}`, entry);
    if (entry.status === 'WORKING') {
      const list = workingByDate.get(entry.workDate) ?? [];
      list.push(entry);
      workingByDate.set(entry.workDate, list);
    }
  }

  const activeRules = brandProcessRules.filter((r) => {
    const brand = brandMap.get(r.brandId);
    return r.isActive && brand?.status === 'ACTIVE';
  });

  const assignmentsByRuleKey = new Map<string, EmployeeAssignment[]>();
  for (const asgn of assignments) {
    const key = `${asgn.brandId}::${asgn.processId}`;
    const list = assignmentsByRuleKey.get(key) ?? [];
    list.push(asgn);
    assignmentsByRuleKey.set(key, list);
  }

  const coverageMatrix: DailyBrandProcessCoverage[] = [];
  const conflicts: RosterConflict[] = [];

  // 1. Validate coverage per (Brand, Process, Date)
  for (const rule of activeRules) {
    const brand = brandMap.get(rule.brandId);
    const proc = processMap.get(rule.processId);
    if (!brand || !proc) continue;

    const allRuleAssignments = assignmentsByRuleKey.get(`${brand.id}::${proc.id}`) ?? [];

    for (const workDate of monthDays) {
      const op = evaluateOperatingDay(rule, brand, workDate, holidayByDate);
      const effectiveAsgns = allRuleAssignments.filter((a) =>
        isAssignmentEffectiveOnDate(a, workDate)
      );
      const assignedEmpIds = effectiveAsgns.map((a) => a.employeeId);

      if (!op.isOperatingDay) {
        coverageMatrix.push({
          workDate,
          brandId: brand.id,
          brandName: brand.name,
          brandCode: brand.code,
          podId: brand.podId,
          processId: proc.id,
          processCode: proc.code,
          processName: proc.name,
          isOperatingDay: false,
          nonOperatingReason: op.nonOperatingReason,
          requiredCount: 0,
          actualCount: 0,
          assignedEmployeeIds: assignedEmpIds,
          coveringEmployeeIds: [],
          status: 'NON_OPERATING',
        });
        continue;
      }

      const dayWorkingEntries = workingByDate.get(workDate) ?? [];
      // Count employees explicitly covering this duty, OR assigned as active working PRIMARY/SHARED/BACKUP
      const coveringSet = new Set<string>();
      for (const re of dayWorkingEntries) {
        const coversExplicitly = re.coveredDuties.some(
          (d) => d.brandId === brand.id && d.processId === proc.id
        );
        if (coversExplicitly) {
          coveringSet.add(re.employeeId);
        }
      }

      const actualCount = coveringSet.size;
      const status =
        actualCount >= op.requiredCount
          ? 'COVERED'
          : actualCount === 0
          ? 'GAP'
          : 'PARTIAL';

      coverageMatrix.push({
        workDate,
        brandId: brand.id,
        brandName: brand.name,
        brandCode: brand.code,
        podId: brand.podId,
        processId: proc.id,
        processCode: proc.code,
        processName: proc.name,
        isOperatingDay: true,
        nonOperatingReason: null,
        requiredCount: op.requiredCount,
        actualCount,
        assignedEmployeeIds: assignedEmpIds,
        coveringEmployeeIds: Array.from(coveringSet),
        status,
      });

      if (actualCount < op.requiredCount) {
        // Identify why assigned employees aren't covering
        const offReasons: string[] = [];
        let singleResourceOffEmp: Employee | null = null;
        let onlyWeeklyOffEmp: Employee | null = null;

        for (const empId of assignedEmpIds) {
          const emp = employeeMap.get(empId);
          const empEntry = entryByEmpDate.get(`${empId}::${workDate}`);
          if (!emp) continue;
          if (!empEntry) {
            offReasons.push(`${emp.fullName} (unscheduled)`);
          } else if (empEntry.status !== 'WORKING') {
            offReasons.push(`${emp.fullName} (${empEntry.status.replace(/_/g, ' ')})`);
            if (assignedEmpIds.length === 1) {
              singleResourceOffEmp = emp;
            }
            if (empEntry.status === 'WEEKLY_OFF' && !onlyWeeklyOffEmp) {
              onlyWeeklyOffEmp = emp;
            }
          }
        }

        const isZero = actualCount === 0;
        const isSingleResource = assignedEmpIds.length <= 1;
        const conflictType = isZero
          ? isSingleResource
            ? 'UNCOVERED_BRAND_SINGLE_RESOURCE'
            : 'NO_AVAILABLE_COVERAGE'
          : 'INSUFFICIENT_STAFFING';

        const resolutions = buildResolutionOptions({
          workDate,
          brand,
          process: proc,
          rule,
          employees,
          entryByEmpDate,
          availability,
          assignedEmpIds,
          onlyWeeklyOffEmp,
        });

        const reasonDetail =
          offReasons.length > 0
            ? `Assigned staff status: ${offReasons.join(', ')}.`
            : 'No assigned employees mapped to this brand process.';

        conflicts.push({
          id: `conf_${monthKey}_${workDate}_${brand.id}_${proc.id}`,
          monthKey,
          workDate,
          severity: 'CRITICAL',
          type: conflictType,
          brandId: brand.id,
          brandName: brand.name,
          processId: proc.id,
          processCode: proc.code,
          employeeId: singleResourceOffEmp?.id ?? onlyWeeklyOffEmp?.id ?? null,
          employeeName: singleResourceOffEmp?.fullName ?? onlyWeeklyOffEmp?.fullName ?? null,
          requiredCount: op.requiredCount,
          actualCount,
          message: `${brand.name} (${proc.code}) needs ${op.requiredCount} staff on ${workDate}, but only ${actualCount} scheduled. ${reasonDetail}`,
          recommendation:
            resolutions.find((r) => r.feasible)?.description ??
            'Assign a cross-trained pod backup or adjust staffing rules for this date.',
          resolutions,
        });
      }
    }
  }

  // 2. Validate per-employee constraints (leave conflicts, shift mismatch, multi-brand overload, consecutive streak, preference notices)
  for (const emp of employees.filter((e) => e.status === 'ACTIVE')) {
    let consecutiveWorkDays = 0;

    for (const workDate of monthDays) {
      const entry = entryByEmpDate.get(`${emp.id}::${workDate}`);
      if (!entry) {
        consecutiveWorkDays = 0;
        continue;
      }

      if (entry.status === 'WORKING') {
        consecutiveWorkDays += 1;

        // Check hard leave conflict
        const avail = getApprovedAvailabilityOnDate(emp.id, workDate, availability);
        if (avail && avail.entryType !== 'AVAILABLE_OVERRIDE') {
          conflicts.push({
            id: `conf_leave_${monthKey}_${workDate}_${emp.id}`,
            monthKey,
            workDate,
            severity: 'CRITICAL',
            type: 'LEAVE_COVERAGE_CONFLICT',
            brandId: entry.coveredDuties[0]?.brandId ?? null,
            brandName: entry.coveredDuties[0]?.brandName ?? null,
            processId: entry.coveredDuties[0]?.processId ?? null,
            processCode: entry.coveredDuties[0]?.processCode ?? null,
            employeeId: emp.id,
            employeeName: emp.fullName,
            requiredCount: 0,
            actualCount: 1,
            message: `${emp.fullName} is marked WORKING on ${workDate} despite approved ${avail.entryType.replace(/_/g, ' ')} (${avail.reason || 'Approved leave'}).`,
            recommendation: `Switch ${emp.fullName} to ${avail.entryType.replace(/_/g, ' ')} and assign a backup resource.`,
            resolutions: [],
          });
        }

        // Check incompatible shifts across duties or rule shift
        for (const duty of entry.coveredDuties) {
          const rule = activeRules.find(
            (r) => r.brandId === duty.brandId && r.processId === duty.processId
          );
          if (rule && !isShiftCompatible(entry.shiftType, rule.requiredShiftType)) {
            conflicts.push({
              id: `conf_shift_${monthKey}_${workDate}_${emp.id}_${duty.brandId}_${duty.processId}`,
              monthKey,
              workDate,
              severity: 'WARNING',
              type: 'INCOMPATIBLE_SHIFT',
              brandId: duty.brandId,
              brandName: duty.brandName,
              processId: duty.processId,
              processCode: duty.processCode,
              employeeId: emp.id,
              employeeName: emp.fullName,
              requiredCount: 1,
              actualCount: 1,
              message: `${emp.fullName} (${entry.shiftType} shift) is covering ${duty.brandName} ${duty.processCode} which requires ${rule.requiredShiftType} shift.`,
              recommendation: `Reassign to a ${rule.requiredShiftType} shift specialist or adjust employee shift.`,
              resolutions: [],
            });
          }
        }

        // Check multi-brand overload
        const distinctBrands = new Set(entry.coveredDuties.map((d) => d.brandId));
        if (distinctBrands.size > emp.maxConcurrentBrands) {
          conflicts.push({
            id: `conf_overload_${monthKey}_${workDate}_${emp.id}`,
            monthKey,
            workDate,
            severity: 'WARNING',
            type: 'MULTI_BRAND_OVERLOAD',
            brandId: null,
            brandName: null,
            processId: null,
            processCode: null,
            employeeId: emp.id,
            employeeName: emp.fullName,
            requiredCount: emp.maxConcurrentBrands,
            actualCount: distinctBrands.size,
            message: `${emp.fullName} is covering ${distinctBrands.size} brands on ${workDate} (max concurrent limit: ${emp.maxConcurrentBrands}).`,
            recommendation: 'Offload secondary brand duty to a pod backup or floater.',
            resolutions: [],
          });
        }

        // Check > 6 consecutive working days
        if (consecutiveWorkDays === 7) {
          conflicts.push({
            id: `conf_streak_${monthKey}_${workDate}_${emp.id}`,
            monthKey,
            workDate,
            severity: 'WARNING',
            type: 'WEEKLY_OFF_CONFLICT',
            brandId: null,
            brandName: null,
            processId: null,
            processCode: null,
            employeeId: emp.id,
            employeeName: emp.fullName,
            requiredCount: 1,
            actualCount: 0,
            message: `${emp.fullName} has worked 7 consecutive days through ${workDate} without a rest day.`,
            recommendation: 'Schedule a weekly off or comp-off and pair with a pod backup.',
            resolutions: [],
          });
        }
      } else {
        consecutiveWorkDays = 0;
        for (const flag of entry.flags) {
          if (flag.startsWith('PREFERENCE_OVERRIDDEN:')) {
            conflicts.push({
              id: `conf_pref_${monthKey}_${workDate}_${emp.id}`,
              monthKey,
              workDate,
              severity: 'INFO',
              type: 'PREFERENCE_OVERRIDDEN',
              brandId: null,
              brandName: null,
              processId: null,
              processCode: null,
              employeeId: emp.id,
              employeeName: emp.fullName,
              requiredCount: 1,
              actualCount: 1,
              message: `${emp.fullName} on ${workDate}: ${flag.replace('PREFERENCE_OVERRIDDEN:', '')}.`,
              recommendation: 'Preference automatically rotated to uphold mandatory client coverage.',
              resolutions: [],
            });
          }
        }
      }
    }
  }

  const severityOrder: Record<RosterConflict['severity'], number> = {
    CRITICAL: 0,
    WARNING: 1,
    INFO: 2,
  };

  conflicts.sort((a, b) => {
    const sDiff = severityOrder[a.severity] - severityOrder[b.severity];
    if (sDiff !== 0) return sDiff;
    return a.workDate.localeCompare(b.workDate);
  });

  return { conflicts, coverageMatrix };
}

interface BuildResolutionParams {
  workDate: string;
  brand: Brand;
  process: ProcessType;
  rule: BrandProcessRule;
  employees: Employee[];
  entryByEmpDate: Map<string, RosterEntry>;
  availability: AvailabilityEntry[];
  assignedEmpIds: string[];
  onlyWeeklyOffEmp: Employee | null;
}

function buildResolutionOptions(params: BuildResolutionParams): ResolutionOption[] {
  const {
    workDate,
    brand,
    process,
    rule,
    employees,
    entryByEmpDate,
    availability,
    assignedEmpIds,
    onlyWeeklyOffEmp,
  } = params;

  const options: ResolutionOption[] = [];

  // Candidate 1: Active employees NOT on approved leave who have capacity and compatible shift
  const candidates = employees
    .filter((e) => e.status === 'ACTIVE')
    .filter((e) => {
      const avail = getApprovedAvailabilityOnDate(e.id, workDate, availability);
      if (avail && avail.entryType !== 'AVAILABLE_OVERRIDE') return false;
      const cell = entryByEmpDate.get(`${e.id}::${workDate}`);
      if (
        cell &&
        (cell.status === 'PLANNED_LEAVE' ||
          cell.status === 'COMP_OFF' ||
          cell.status === 'UNAVAILABLE')
      ) {
        return false;
      }
      if (!isShiftCompatible(e.shiftType, rule.requiredShiftType)) return false;
      return true;
    })
    .map((e) => {
      const cell = entryByEmpDate.get(`${e.id}::${workDate}`);
      const isAlreadyCoveringThis = cell?.coveredDuties.some(
        (d) => d.brandId === brand.id && d.processId === process.id
      );
      if (isAlreadyCoveringThis) return null;

      const distinctBrands = new Set(cell?.coveredDuties.map((d) => d.brandId) ?? []).size;
      const samePod = e.podId === brand.podId;
      const hasSkill = e.skills.includes(process.code);
      const isWorkingToday = cell?.status === 'WORKING';
      const isWeeklyOff = cell?.status === 'WEEKLY_OFF';
      const isAlreadyAssigned = assignedEmpIds.includes(e.id);

      let score = 0;
      if (isAlreadyAssigned && isWorkingToday) score += 120;
      if (samePod) score += 60;
      if (hasSkill) score += 50;
      if (isWorkingToday) score += 40;
      if (e.isPodLead) score += 25;
      if (distinctBrands < e.maxConcurrentBrands) score += 30;
      if (isWeeklyOff) score -= 20;

      return {
        employee: e,
        cell,
        distinctBrands,
        samePod,
        hasSkill,
        isWorkingToday,
        score,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  for (const cand of candidates) {
    const e = cand.employee;
    const strategy = cand.samePod ? 'REASSIGN_POD_CROSS_TRAINED' : 'ASSIGN_BACKUP_EMPLOYEE';
    const currentStatusNote = cand.isWorkingToday
      ? `Currently working (${cand.distinctBrands}/${e.maxConcurrentBrands} brands)`
      : `Currently on ${cand.cell?.status.replace(/_/g, ' ') ?? 'standby'}`;

    options.push({
      id: `res_${workDate}_${brand.id}_${process.id}_${e.id}`,
      strategy,
      title: `Assign ${e.fullName} (${e.employeeCode})`,
      description: `Assign ${e.fullName} to cover ${brand.name} ${process.code} on ${workDate}. ${currentStatusNote}${cand.samePod ? ', same pod' : ', cross-pod support'}${cand.hasSkill ? `, ${process.code} certified` : ''}.`,
      targetEmployeeId: e.id,
      targetEmployeeName: e.fullName,
      workDate,
      brandId: brand.id,
      processId: process.id,
      impactSummary: cand.isWorkingToday
        ? `Adds ${brand.code} ${process.code} to ${e.fullName}'s working duties`
        : `Calls ${e.fullName} in on ${workDate} to restore ${brand.code} coverage`,
      feasible: true,
    });
  }

  // Candidate 2: If assigned employee is only on WEEKLY_OFF (not leave), offer override weekly off
  if (
    onlyWeeklyOffEmp &&
    !options.some((o) => o.targetEmployeeId === onlyWeeklyOffEmp.id)
  ) {
    options.push({
      id: `res_override_${workDate}_${brand.id}_${process.id}_${onlyWeeklyOffEmp.id}`,
      strategy: 'OVERRIDE_WEEKLY_OFF',
      title: `Override weekly off for ${onlyWeeklyOffEmp.fullName}`,
      description: `Schedule ${onlyWeeklyOffEmp.fullName} to work ${workDate} on ${brand.name} ${process.code} and grant a comp-off credit later.`,
      targetEmployeeId: onlyWeeklyOffEmp.id,
      targetEmployeeName: onlyWeeklyOffEmp.fullName,
      workDate,
      brandId: brand.id,
      processId: process.id,
      impactSummary: 'Converts weekly off to working shift with comp-off note',
      feasible: true,
    });
  }

  return options;
}
