import type {
  Brand,
  DailyBrandProcessCoverage,
  Employee,
  Pod,
  RosterConflict,
  RosterEntry,
} from '../types';
import { getDaysInMonth } from './date-utils';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const SHORT_CODE_BY_STATUS: Record<RosterEntry['status'], string> = {
  WORKING: 'W',
  WEEKLY_OFF: 'WO',
  PUBLIC_HOLIDAY: 'PH',
  PLANNED_LEAVE: 'PL',
  COMP_OFF: 'CO',
  UNAVAILABLE: 'UA',
};

export function buildMonthlyRosterCsv(params: {
  monthKey: string;
  employees: Employee[];
  pods: Pod[];
  entries: RosterEntry[];
}): string {
  const { monthKey, employees, pods, entries } = params;
  const days = getDaysInMonth(monthKey);
  const podMap = new Map(pods.map((p) => [p.id, p]));
  const entryMap = new Map(entries.map((e) => [`${e.employeeId}::${e.workDate}`, e]));

  const headers = [
    'Employee Code',
    'Employee Name',
    'Role',
    'Pod',
    'Shift',
    'Working Days',
    'Weekly Offs',
    'Leaves/Unavailable',
    ...days,
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const emp of employees) {
    const podName = podMap.get(emp.podId)?.name ?? emp.podId;
    let workingDays = 0;
    let weeklyOffs = 0;
    let leaves = 0;

    const dayCells = days.map((date) => {
      const cell = entryMap.get(`${emp.id}::${date}`);
      if (!cell) return '';
      if (cell.status === 'WORKING') workingDays += 1;
      else if (cell.status === 'WEEKLY_OFF') weeklyOffs += 1;
      else if (
        cell.status === 'PLANNED_LEAVE' ||
        cell.status === 'COMP_OFF' ||
        cell.status === 'UNAVAILABLE'
      ) {
        leaves += 1;
      }

      const code = SHORT_CODE_BY_STATUS[cell.status];
      if (cell.status === 'WORKING' && cell.coveredDuties.length > 0) {
        const duties = cell.coveredDuties
          .map((d) => `${d.brandCode}:${d.processCode}`)
          .join('+');
        return `${code} (${duties})`;
      }
      return code;
    });

    const line = [
      emp.employeeCode,
      emp.fullName,
      emp.roleTitle,
      podName,
      emp.shiftType,
      workingDays,
      weeklyOffs,
      leaves,
      ...dayCells,
    ];
    rows.push(line.map(escapeCsvCell).join(','));
  }

  return rows.join('\r\n');
}

export function buildCoverageAndConflictsCsv(params: {
  monthKey: string;
  brands: Brand[];
  coverageMatrix: DailyBrandProcessCoverage[];
  conflicts: RosterConflict[];
}): string {
  const { monthKey, brands, coverageMatrix, conflicts } = params;
  const brandMap = new Map(brands.map((b) => [b.id, b]));

  const lines: string[] = [];
  lines.push(
    [
      'Section',
      'Month',
      'Date',
      'Brand Code',
      'Brand Name',
      'Process',
      'Required',
      'Actual',
      'Status / Severity',
      'Details / Recommendation',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  for (const row of coverageMatrix) {
    if (!row.isOperatingDay && row.status === 'NON_OPERATING') continue;
    lines.push(
      [
        'COVERAGE',
        monthKey,
        row.workDate,
        row.brandCode,
        row.brandName,
        row.processCode,
        row.requiredCount,
        row.actualCount,
        row.status,
        row.coveringEmployeeIds.length > 0
          ? `Covered by ${row.coveringEmployeeIds.length} staff`
          : 'No coverage scheduled',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const c of conflicts) {
    const brandCode = c.brandId ? brandMap.get(c.brandId)?.code ?? '' : '';
    lines.push(
      [
        'CONFLICT',
        monthKey,
        c.workDate,
        brandCode,
        c.brandName ?? '',
        c.processCode ?? '',
        c.requiredCount,
        c.actualCount,
        `${c.severity} (${c.type})`,
        `${c.message} | Recommendation: ${c.recommendation}`,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\r\n');
}
