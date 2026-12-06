export type ShiftType = 'DAY' | 'AFTERNOON' | 'NIGHT' | 'GENERAL';

export type WeeklyOffPattern = '1_DAY_OFF' | '2_DAYS_OFF' | 'ALTERNATE_SAT_SUN';

export type CalendarMode =
  | '365_DAYS'
  | 'DAILY_EXCEPT_HOLIDAYS'
  | 'SUNDAYS_AND_HOLIDAYS_OFF'
  | 'WEEKDAYS_ONLY';

export type AllocationRole = 'PRIMARY' | 'SHARED' | 'BACKUP';

export type AvailabilityType =
  | 'PLANNED_LEAVE'
  | 'COMP_OFF'
  | 'UNAVAILABLE'
  | 'EMERGENCY_LEAVE'
  | 'AVAILABLE_OVERRIDE';

export type AvailabilityStatus = 'APPROVED' | 'PENDING' | 'REJECTED';

export type RosterDayStatus =
  | 'WORKING'
  | 'WEEKLY_OFF'
  | 'PUBLIC_HOLIDAY'
  | 'PLANNED_LEAVE'
  | 'COMP_OFF'
  | 'UNAVAILABLE';

export type ConflictSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type ConflictType =
  | 'NO_AVAILABLE_COVERAGE'
  | 'INSUFFICIENT_STAFFING'
  | 'LEAVE_COVERAGE_CONFLICT'
  | 'WEEKLY_OFF_CONFLICT'
  | 'INCOMPATIBLE_SHIFT'
  | 'MULTI_BRAND_OVERLOAD'
  | 'PREFERENCE_OVERRIDDEN'
  | 'UNCOVERED_BRAND_SINGLE_RESOURCE';

export interface Pod {
  id: string;
  code: string;
  name: string;
  leadEmployeeId: string | null;
  description: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  roleTitle: string;
  isPodLead: boolean;
  podId: string;
  shiftType: ShiftType;
  preferredWeeklyOffDay: number | null; // 0 (Sun) - 6 (Sat)
  secondaryWeeklyOffDay: number | null;
  weeklyOffPattern: WeeklyOffPattern;
  maxWeeklyHours: number;
  maxConcurrentBrands: number;
  status: 'ACTIVE' | 'INACTIVE';
  skills: string[];
  notes: string;
}

export interface Brand {
  id: string;
  code: string;
  name: string;
  category: string;
  podId: string;
  tier: 'ENTERPRISE' | 'GROWTH' | 'CORE';
  defaultCalendarType: CalendarMode;
  status: 'ACTIVE' | 'PAUSED';
  notes: string;
}

export interface ProcessType {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultShiftType: ShiftType;
}

export interface BrandProcessRule {
  id: string;
  brandId: string;
  processId: string;
  calendarMode: CalendarMode;
  minCoverageWeekday: number;
  minCoverageWeekend: number;
  dayOverrides: Record<string, number>; // day-of-week "0".."6" -> min headcount
  requiredShiftType: ShiftType;
  isActive: boolean;
}

export interface EmployeeAssignment {
  id: string;
  employeeId: string;
  brandId: string;
  processId: string;
  allocationRole: AllocationRole;
  allocationPct: number;
  effectiveFrom: string | null;
  effectiveTo: string | null;
}

export interface PublicHoliday {
  id: string;
  holidayDate: string; // YYYY-MM-DD
  name: string;
  scope: 'NATIONAL' | 'REGIONAL';
  appliesTo365: boolean;
}

export interface AvailabilityEntry {
  id: string;
  employeeId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  entryType: AvailabilityType;
  status: AvailabilityStatus;
  reason: string;
  createdAt: string;
}

export interface CoveredDuty {
  brandId: string;
  brandCode: string;
  brandName: string;
  processId: string;
  processCode: string;
  processName: string;
  allocationRole: AllocationRole;
}

export interface RosterEntry {
  id: string;
  rosterRunId: string;
  monthKey: string; // YYYY-MM
  workDate: string; // YYYY-MM-DD
  employeeId: string;
  status: RosterDayStatus;
  shiftType: ShiftType;
  coveredDuties: CoveredDuty[];
  isManualOverride: boolean;
  overrideNote: string | null;
  flags: string[];
}

export interface RosterRun {
  id: string;
  monthKey: string;
  status: 'DRAFT' | 'PUBLISHED' | 'NEEDS_REVIEW';
  generatedAt: string;
  publishedAt: string | null;
  notes: string;
}

export interface ResolutionOption {
  id: string;
  strategy:
    | 'ASSIGN_BACKUP_EMPLOYEE'
    | 'REASSIGN_POD_CROSS_TRAINED'
    | 'OVERRIDE_WEEKLY_OFF'
    | 'REDUCE_NON_CRITICAL_OVERLAP'
    | 'SPLIT_COVERAGE_SHIFT';
  title: string;
  description: string;
  targetEmployeeId?: string;
  targetEmployeeName?: string;
  workDate: string;
  brandId?: string;
  processId?: string;
  impactSummary: string;
  feasible: boolean;
}

export interface RosterConflict {
  id: string;
  monthKey: string;
  workDate: string;
  severity: ConflictSeverity;
  type: ConflictType;
  brandId: string | null;
  brandName: string | null;
  processId: string | null;
  processCode: string | null;
  employeeId: string | null;
  employeeName: string | null;
  requiredCount: number;
  actualCount: number;
  message: string;
  recommendation: string;
  resolutions: ResolutionOption[];
}

export interface DailyBrandProcessCoverage {
  workDate: string;
  brandId: string;
  brandName: string;
  brandCode: string;
  podId: string;
  processId: string;
  processCode: string;
  processName: string;
  isOperatingDay: boolean;
  nonOperatingReason: string | null;
  requiredCount: number;
  actualCount: number;
  assignedEmployeeIds: string[];
  coveringEmployeeIds: string[];
  status: 'COVERED' | 'GAP' | 'PARTIAL' | 'NON_OPERATING';
}

export interface RosterChangeLog {
  id: string;
  monthKey: string;
  changeType:
    | 'AVAILABILITY_ADDED'
    | 'MANUAL_CELL_EDIT'
    | 'RULE_UPDATED'
    | 'ASSIGNMENT_UPDATED'
    | 'CONFLICT_RESOLVED'
    | 'ROSTER_GENERATED'
    | 'ROSTER_PUBLISHED';
  summary: string;
  affectedDatesCount: number;
  affectedBrandsCount: number;
  createdAt: string;
}

export interface WorkspaceSnapshot {
  pods: Pod[];
  employees: Employee[];
  brands: Brand[];
  processes: ProcessType[];
  brandProcessRules: BrandProcessRule[];
  assignments: EmployeeAssignment[];
  holidays: PublicHoliday[];
  availability: AvailabilityEntry[];
  rosterRuns: RosterRun[];
  activeMonth: string;
  rosterEntries: RosterEntry[];
  conflicts: RosterConflict[];
  coverageMatrix: DailyBrandProcessCoverage[];
  changeLogs: RosterChangeLog[];
  dbHealth: {
    connected: boolean;
    provider: string;
    initializedAt: string | null;
    matchedEnvKey?: string | null;
    error?: string;
  };
}
