'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CalendarDays,
  CheckCircle2,
  Layers,
  Search,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  Brand,
  CoveredDuty,
  DailyBrandProcessCoverage,
  Employee,
  RosterConflict,
  RosterDayStatus,
  RosterEntry,
  ShiftType,
  WorkspaceSnapshot,
} from '@/lib/types';
import { DAY_NAMES_SHORT, getDayOfWeek, getDaysInMonth } from '@/lib/engine/date-utils';
import {
  CALENDAR_MODE_SHORT,
  SHIFT_LABELS,
  STATUS_CELL_CLASS,
  STATUS_LABELS,
  STATUS_SHORT,
  WEEKLY_OFF_PATTERN_LABELS,
} from './types-ui';

export type StakeholderView = 'company' | 'pod' | 'brand' | 'process' | 'employee';

interface RosterViewsProps {
  snapshot: WorkspaceSnapshot;
  onSaveCell: (payload: {
    monthKey: string;
    employeeId: string;
    workDate: string;
    status: RosterDayStatus;
    shiftType: ShiftType;
    coveredDuties: CoveredDuty[];
    overrideNote: string;
  }) => Promise<void>;
  onResolveConflict: (payload: {
    monthKey: string;
    workDate: string;
    targetEmployeeId: string;
    brandId: string;
    processId: string;
    strategy: string;
    addPermanentBackupAssignment: boolean;
  }) => Promise<void>;
  onJumpToConflicts: () => void;
}

export function RosterViews({
  snapshot,
  onSaveCell,
  onResolveConflict,
  onJumpToConflicts,
}: RosterViewsProps) {
  const [view, setView] = useState<StakeholderView>('company');
  const [search, setSearch] = useState('');
  const [selectedPodId, setSelectedPodId] = useState<string>('ALL');
  const [selectedProcessId, setSelectedProcessId] = useState<string>('ALL');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    snapshot.employees[0]?.id ?? ''
  );

  const [editingTarget, setEditingTarget] = useState<{
    employee: Employee;
    workDate: string;
    entry: RosterEntry | null;
  } | null>(null);

  const [inspectGap, setInspectGap] = useState<RosterConflict | null>(null);

  const monthDays = useMemo(() => getDaysInMonth(snapshot.activeMonth), [snapshot.activeMonth]);
  const holidayMap = useMemo(
    () => new Map(snapshot.holidays.map((h) => [h.holidayDate, h])),
    [snapshot.holidays]
  );
  const podMap = useMemo(() => new Map(snapshot.pods.map((p) => [p.id, p])), [snapshot.pods]);
  const employeeMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );
  const brandMap = useMemo(() => new Map(snapshot.brands.map((b) => [b.id, b])), [snapshot.brands]);
  const processMap = useMemo(
    () => new Map(snapshot.processes.map((p) => [p.id, p])),
    [snapshot.processes]
  );

  const entryLookup = useMemo(() => {
    const map = new Map<string, RosterEntry>();
    for (const e of snapshot.rosterEntries) {
      map.set(`${e.employeeId}::${e.workDate}`, e);
    }
    return map;
  }, [snapshot.rosterEntries]);

  const criticalConflicts = useMemo(
    () => snapshot.conflicts.filter((c) => c.severity === 'CRITICAL'),
    [snapshot.conflicts]
  );

  const conflictByRuleDate = useMemo(() => {
    const map = new Map<string, RosterConflict>();
    for (const c of criticalConflicts) {
      if (c.brandId && c.processId) {
        map.set(`${c.brandId}::${c.processId}::${c.workDate}`, c);
      }
    }
    return map;
  }, [criticalConflicts]);

  const coverageLookup = useMemo(() => {
    const map = new Map<string, DailyBrandProcessCoverage>();
    for (const row of snapshot.coverageMatrix) {
      map.set(`${row.brandId}::${row.processId}::${row.workDate}`, row);
    }
    return map;
  }, [snapshot.coverageMatrix]);

  const brandAssignmentCounts = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of snapshot.assignments) {
      if (a.allocationRole === 'BACKUP') continue;
      const set = map.get(a.brandId) ?? new Set<string>();
      set.add(a.employeeId);
      map.set(a.brandId, set);
    }
    return map;
  }, [snapshot.assignments]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.employees.filter((e) => {
      if (selectedPodId !== 'ALL' && e.podId !== selectedPodId) return false;
      if (q) {
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [snapshot.employees, selectedPodId, search]);

  const activeEmployeeForIndividualView = useMemo(() => {
    return employeeMap.get(selectedEmployeeId) ?? snapshot.employees[0] ?? null;
  }, [employeeMap, selectedEmployeeId, snapshot.employees]);

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.brandProcessRules
      .filter((r) => r.isActive)
      .filter((r) => {
        const brand = brandMap.get(r.brandId);
        const proc = processMap.get(r.processId);
        if (!brand || !proc) return false;
        if (selectedPodId !== 'ALL' && brand.podId !== selectedPodId) return false;
        if (selectedProcessId !== 'ALL' && proc.id !== selectedProcessId) return false;
        if (q) {
          return (
            brand.name.toLowerCase().includes(q) ||
            brand.code.toLowerCase().includes(q) ||
            proc.name.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const ba = brandMap.get(a.brandId)?.name ?? '';
        const bb = brandMap.get(b.brandId)?.name ?? '';
        if (ba !== bb) return ba.localeCompare(bb);
        return (processMap.get(a.processId)?.code ?? '').localeCompare(
          processMap.get(b.processId)?.code ?? ''
        );
      });
  }, [snapshot.brandProcessRules, brandMap, processMap, selectedPodId, selectedProcessId, search]);

  const hasEntries = snapshot.rosterEntries.length > 0;

  return (
    <div className="space-y-4">
      {/* Simple Gap Alert Bar when action is needed */}
      {hasEntries && criticalConflicts.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-red-900">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>{criticalConflicts.length} coverage gap{criticalConflicts.length === 1 ? '' : 's'}</strong>{' '}
              need attention before publishing (for example,{' '}
              <strong>{criticalConflicts[0].brandName}</strong> on{' '}
              <strong>{criticalConflicts[0].workDate}</strong>).
            </span>
          </div>
          <button
            type="button"
            onClick={onJumpToConflicts}
            className="px-3 py-1 text-xs font-medium bg-red-700 text-white rounded hover:bg-red-800"
          >
            Fix Coverage Gaps
          </button>
        </div>
      )}

      {/* Clean View Switcher & Simple Filters */}
      <div className="bg-surface border border-line rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-surface-subtle p-1 rounded border border-line">
          {(
            [
              { id: 'company', label: 'All Team', icon: Users },
              { id: 'pod', label: 'By Pod', icon: Layers },
              { id: 'brand', label: 'By Brand', icon: Building2 },
              { id: 'process', label: 'By Process', icon: CalendarDays },
              { id: 'employee', label: 'Individual', icon: User },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors ${
                  active
                    ? 'bg-surface text-ink border border-line shadow-sm'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view !== 'employee' && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={view === 'brand' || view === 'process' ? 'Search brand...' : 'Search employee...'}
                className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-line rounded focus:outline-none focus:border-accent w-48"
              />
            </div>
          )}

          {(view === 'company' || view === 'pod' || view === 'brand') && (
            <select
              value={selectedPodId}
              onChange={(e) => setSelectedPodId(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2.5 py-1.5 text-ink"
            >
              <option value="ALL">All Pods</option>
              {snapshot.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name.split('·')[0].trim()}
                </option>
              ))}
            </select>
          )}

          {(view === 'process' || view === 'brand') && (
            <select
              value={selectedProcessId}
              onChange={(e) => setSelectedProcessId(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2.5 py-1.5 text-ink"
            >
              <option value="ALL">All Processes</option>
              {snapshot.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          )}

          {view === 'employee' && (
            <select
              value={activeEmployeeForIndividualView?.id ?? ''}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2.5 py-1.5 text-ink"
            >
              {snapshot.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Simple Color Key */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-secondary">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border bg-emerald-50 text-emerald-900 border-emerald-200">
              W
            </span>
            Working
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border bg-slate-100 text-slate-600 border-slate-200">
              Off
            </span>
            Weekly Off
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border bg-sky-50 text-sky-800 border-sky-200">
              Hol
            </span>
            Public Holiday
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border bg-amber-50 text-amber-900 border-amber-200">
              Lv / CO
            </span>
            Leave / Comp-Off
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium rounded border bg-red-50 text-red-800 border-red-200">
              Away
            </span>
            Unavailable / Gap
          </span>
        </div>
        <span className="text-[11px] text-ink-muted">
          Click any day cell to edit or assign coverage
        </span>
      </div>

      {!hasEntries && (
        <div className="bg-surface border border-line rounded-md p-8 text-center">
          <p className="text-sm font-medium text-ink">
            No schedule generated yet for {snapshot.activeMonth}.
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Click &ldquo;Generate Roster&rdquo; above to create the monthly schedule.
          </p>
        </div>
      )}

      {/* ALL TEAM VIEW */}
      {hasEntries && view === 'company' && (
        <EmployeeRosterMatrix
          employees={filteredEmployees}
          monthDays={monthDays}
          podMap={podMap}
          holidayMap={holidayMap}
          entryLookup={entryLookup}
          groupByPod
          onCellClick={(emp, date, entry) => setEditingTarget({ employee: emp, workDate: date, entry })}
        />
      )}

      {/* BY POD VIEW */}
      {hasEntries && view === 'pod' && (
        <div className="space-y-4">
          {snapshot.pods
            .filter((p) => selectedPodId === 'ALL' || p.id === selectedPodId)
            .map((pod) => {
              const podEmps = filteredEmployees.filter((e) => e.podId === pod.id);
              const podLead = pod.leadEmployeeId ? employeeMap.get(pod.leadEmployeeId) : null;
              const podCriticals = criticalConflicts.filter(
                (c) => c.brandId && brandMap.get(c.brandId)?.podId === pod.id
              ).length;

              return (
                <div key={pod.id} className="bg-surface border border-line rounded-md overflow-hidden">
                  <div className="px-4 py-2.5 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">{pod.name}</h3>
                      <p className="text-xs text-ink-muted">
                        Lead: <strong className="text-ink">{podLead?.fullName ?? 'Unassigned'}</strong> ·{' '}
                        {podEmps.length} team members
                      </p>
                    </div>
                    {podCriticals > 0 ? (
                      <button
                        type="button"
                        onClick={onJumpToConflicts}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-800 text-xs font-medium"
                      >
                        <AlertCircle className="w-3.5 h-3.5" />
                        {podCriticals} gaps
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Fully Covered
                      </span>
                    )}
                  </div>
                  <EmployeeRosterMatrix
                    employees={podEmps}
                    monthDays={monthDays}
                    podMap={podMap}
                    holidayMap={holidayMap}
                    entryLookup={entryLookup}
                    groupByPod={false}
                    embedded
                    onCellClick={(emp, date, entry) =>
                      setEditingTarget({ employee: emp, workDate: date, entry })
                    }
                  />
                </div>
              );
            })}
        </div>
      )}

      {/* BY BRAND / BY PROCESS COVERAGE MATRIX */}
      {hasEntries && (view === 'brand' || view === 'process') && (
        <div className="bg-surface border border-line rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary">
                  <th className="sticky left-0 z-20 bg-surface-subtle text-left font-semibold px-3 py-2.5 border-r border-line min-w-[250px]">
                    Brand &amp; Process
                  </th>
                  {monthDays.map((date) => {
                    const dow = getDayOfWeek(date);
                    const holiday = holidayMap.get(date);
                    return (
                      <th
                        key={date}
                        title={holiday ? `Public Holiday: ${holiday.name}` : date}
                        className={`text-center font-medium px-1 py-1.5 border-r border-line min-w-[36px] tabular-nums ${
                          holiday ? 'bg-sky-50 text-sky-900' : dow === 0 ? 'bg-slate-100' : ''
                        }`}
                      >
                        <div className="text-[10px] text-ink-muted leading-none">
                          {DAY_NAMES_SHORT[dow].slice(0, 2)}
                        </div>
                        <div className="mt-0.5 font-semibold">{date.slice(8, 10)}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredRules.map((rule) => {
                  const brand = brandMap.get(rule.brandId)!;
                  const proc = processMap.get(rule.processId)!;
                  const assignedEmps = brandAssignmentCounts.get(brand.id)?.size ?? 0;

                  return (
                    <tr key={rule.id} className="border-b border-line hover:bg-surface-subtle/50">
                      <td className="sticky left-0 z-10 bg-surface px-3 py-2 border-r border-line">
                        <div className="font-medium text-ink">{brand.name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {proc.name} · {CALENDAR_MODE_SHORT[rule.calendarMode]} ·{' '}
                          {assignedEmps <= 1 ? 'Single owner' : `${assignedEmps} staff`}
                        </div>
                      </td>
                      {monthDays.map((date) => {
                        const cov = coverageLookup.get(`${brand.id}::${proc.id}::${date}`);
                        if (!cov || cov.status === 'NON_OPERATING') {
                          return (
                            <td
                              key={date}
                              title={cov?.nonOperatingReason ?? 'Closed'}
                              className="text-center px-0.5 py-1 border-r border-line bg-slate-50 text-ink-faint text-[10px]"
                            >
                              —
                            </td>
                          );
                        }

                        const conflict = conflictByRuleDate.get(`${brand.id}::${proc.id}::${date}`);
                        const isGap = cov.status === 'GAP' || cov.status === 'PARTIAL';
                        const coveringNames = cov.coveringEmployeeIds
                          .map((id) => employeeMap.get(id)?.fullName ?? id)
                          .join(', ');

                        return (
                          <td
                            key={date}
                            className="p-0.5 border-r border-line text-center align-middle"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                if (conflict) setInspectGap(conflict);
                              }}
                              title={
                                isGap
                                  ? `Needs coverage (${cov.actualCount}/${cov.requiredCount}) — Click to assign backup`
                                  : `Covered (${cov.actualCount}/${cov.requiredCount}): ${coveringNames}`
                              }
                              className={`w-full h-7 rounded border text-[10px] font-semibold tabular-nums transition-colors ${
                                isGap
                                  ? 'bg-red-50 text-red-800 border-red-300 hover:bg-red-100 cursor-pointer'
                                  : 'bg-emerald-50 text-emerald-900 border-emerald-200 cursor-default'
                              }`}
                            >
                              {cov.actualCount}/{cov.requiredCount}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* INDIVIDUAL EMPLOYEE CALENDAR VIEW */}
      {hasEntries && view === 'employee' && activeEmployeeForIndividualView && (
        <EmployeeIndividualView
          employee={activeEmployeeForIndividualView}
          monthDays={monthDays}
          pod={podMap.get(activeEmployeeForIndividualView.podId) ?? null}
          assignments={snapshot.assignments.filter(
            (a) => a.employeeId === activeEmployeeForIndividualView.id
          )}
          brandMap={brandMap}
          processMap={processMap}
          holidayMap={holidayMap}
          entryLookup={entryLookup}
          onCellClick={(date, entry) =>
            setEditingTarget({
              employee: activeEmployeeForIndividualView,
              workDate: date,
              entry,
            })
          }
        />
      )}

      {/* SIMPLE DAY EDIT MODAL */}
      {editingTarget && (
        <ManualCellEditModal
          target={editingTarget}
          monthKey={snapshot.activeMonth}
          brands={snapshot.brands}
          processes={snapshot.processes}
          brandProcessRules={snapshot.brandProcessRules}
          onClose={() => setEditingTarget(null)}
          onSave={async (payload) => {
            await onSaveCell(payload);
            setEditingTarget(null);
          }}
        />
      )}

      {/* SIMPLE GAP QUICK-FIX MODAL */}
      {inspectGap && (
        <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-red-50">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-700" />
                <h3 className="text-sm font-semibold text-ink">
                  {inspectGap.brandName} · {inspectGap.workDate}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectGap(null)}
                className="text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <p className="text-xs text-ink-secondary leading-relaxed">{inspectGap.message}</p>
              <div className="text-xs font-semibold text-ink">Quick Backup Options</div>
              {inspectGap.resolutions.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No automatic backups found. Click any employee cell to assign manually.
                </p>
              ) : (
                <div className="space-y-2">
                  {inspectGap.resolutions.map((res) => (
                    <div
                      key={res.id}
                      className="border border-line rounded p-2.5 flex items-center justify-between gap-3 bg-surface-subtle"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink">{res.title}</div>
                        <p className="text-[11px] text-ink-muted mt-0.5">{res.impactSummary}</p>
                      </div>
                      {res.targetEmployeeId && inspectGap.brandId && inspectGap.processId && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onResolveConflict({
                              monthKey: snapshot.activeMonth,
                              workDate: inspectGap.workDate,
                              targetEmployeeId: res.targetEmployeeId!,
                              brandId: inspectGap.brandId!,
                              processId: inspectGap.processId!,
                              strategy: res.strategy,
                              addPermanentBackupAssignment: false,
                            });
                            setInspectGap(null);
                          }}
                          className="shrink-0 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
                        >
                          Assign
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EmployeeRosterMatrix(props: {
  employees: Employee[];
  monthDays: string[];
  podMap: Map<string, WorkspaceSnapshot['pods'][number]>;
  holidayMap: Map<string, WorkspaceSnapshot['holidays'][number]>;
  entryLookup: Map<string, RosterEntry>;
  groupByPod: boolean;
  embedded?: boolean;
  onCellClick: (emp: Employee, date: string, entry: RosterEntry | null) => void;
}) {
  const { employees, monthDays, podMap, holidayMap, entryLookup, groupByPod, embedded, onCellClick } =
    props;

  return (
    <div
      className={
        embedded ? 'overflow-x-auto' : 'bg-surface border border-line rounded-md overflow-x-auto'
      }
    >
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary">
            <th className="sticky left-0 z-20 bg-surface-subtle text-left font-semibold px-3 py-2.5 border-r border-line min-w-[200px]">
              Employee
            </th>
            <th className="text-center font-semibold px-2 py-2.5 border-r border-line whitespace-nowrap">
              Work / Off
            </th>
            {monthDays.map((date) => {
              const dow = getDayOfWeek(date);
              const holiday = holidayMap.get(date);
              return (
                <th
                  key={date}
                  title={holiday ? `Public Holiday: ${holiday.name}` : date}
                  className={`text-center font-medium px-0.5 py-1.5 border-r border-line min-w-[34px] tabular-nums ${
                    holiday ? 'bg-sky-50 text-sky-900' : dow === 0 ? 'bg-slate-100' : ''
                  }`}
                >
                  <div className="text-[10px] text-ink-muted leading-none">
                    {DAY_NAMES_SHORT[dow].slice(0, 2)}
                  </div>
                  <div className="mt-0.5 font-semibold">{date.slice(8, 10)}</div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {employees.map((emp, idx) => {
            const prevEmp = idx > 0 ? employees[idx - 1] : null;
            const showPodHeader = groupByPod && (!prevEmp || prevEmp.podId !== emp.podId);
            const pod = podMap.get(emp.podId);

            let workCount = 0;
            let offCount = 0;

            for (const date of monthDays) {
              const e = entryLookup.get(`${emp.id}::${date}`);
              if (!e) continue;
              if (e.status === 'WORKING') workCount += 1;
              else offCount += 1;
            }

            return (
              <React.Fragment key={emp.id}>
                {showPodHeader && (
                  <tr className="bg-surface-muted border-b border-line">
                    <td
                      colSpan={monthDays.length + 2}
                      className="sticky left-0 px-3 py-1.5 text-[11px] font-semibold text-ink-secondary"
                    >
                      {pod?.name ?? emp.podId}
                    </td>
                  </tr>
                )}
                <tr className="border-b border-line hover:bg-surface-subtle/50">
                  <td className="sticky left-0 z-10 bg-surface px-3 py-1.5 border-r border-line">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-ink truncate">{emp.fullName}</span>
                      {emp.isPodLead && (
                        <span className="text-[10px] font-medium px-1.5 py-0.2 bg-blue-50 text-accent rounded">
                          Lead
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="text-center px-2 py-1 border-r border-line text-[11px] tabular-nums text-ink-secondary whitespace-nowrap">
                    {workCount}d / {offCount}d
                  </td>
                  {monthDays.map((date) => {
                    const entry = entryLookup.get(`${emp.id}::${date}`) ?? null;
                    const status = entry?.status ?? 'WORKING';
                    const dutySummary =
                      entry && entry.coveredDuties.length > 0
                        ? entry.coveredDuties.map((d) => `${d.brandName} (${d.processCode})`).join(', ')
                        : 'Standby';
                    const hasRisk = entry?.flags.some((f) => f.startsWith('COVERAGE_AT_RISK:'));

                    return (
                      <td key={date} className="p-0.5 border-r border-line text-center align-middle">
                        <button
                          type="button"
                          onClick={() => onCellClick(emp, date, entry)}
                          title={`${emp.fullName} · ${date} · ${STATUS_LABELS[status]}${
                            status === 'WORKING' ? ` · ${dutySummary}` : ''
                          }`}
                          className={`relative w-full h-7 rounded border text-[10px] font-medium transition-colors ${
                            STATUS_CELL_CLASS[status]
                          } ${hasRisk ? 'ring-1 ring-red-500' : ''}`}
                        >
                          {STATUS_SHORT[status]}
                          {entry?.isManualOverride && (
                            <span
                              title="Manually edited"
                              className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-accent"
                            />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EmployeeIndividualView(props: {
  employee: Employee;
  monthDays: string[];
  pod: WorkspaceSnapshot['pods'][number] | null;
  assignments: WorkspaceSnapshot['assignments'];
  brandMap: Map<string, Brand>;
  processMap: Map<string, WorkspaceSnapshot['processes'][number]>;
  holidayMap: Map<string, WorkspaceSnapshot['holidays'][number]>;
  entryLookup: Map<string, RosterEntry>;
  onCellClick: (date: string, entry: RosterEntry | null) => void;
}) {
  const {
    employee,
    monthDays,
    pod,
    assignments,
    brandMap,
    processMap,
    holidayMap,
    entryLookup,
    onCellClick,
  } = props;

  const firstDow = getDayOfWeek(monthDays[0]);
  const leadingBlanks = Array.from({ length: firstDow }, (_, i) => i);

  const summary = useMemo(() => {
    let working = 0;
    let off = 0;
    let leave = 0;
    for (const d of monthDays) {
      const e = entryLookup.get(`${employee.id}::${d}`);
      if (!e) continue;
      if (e.status === 'WORKING') working += 1;
      else if (e.status === 'WEEKLY_OFF' || e.status === 'PUBLIC_HOLIDAY') off += 1;
      else leave += 1;
    }
    return { working, off, leave };
  }, [monthDays, entryLookup, employee.id]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 bg-surface border border-line rounded-md p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line mb-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {employee.fullName} ({employee.employeeCode})
            </h3>
            <p className="text-xs text-ink-muted">
              {pod?.name ?? employee.podId} · {SHIFT_LABELS[employee.shiftType]} ·{' '}
              {WEEKLY_OFF_PATTERN_LABELS[employee.weeklyOffPattern]}
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <span>
              Working: <strong className="text-emerald-700">{summary.working} days</strong>
            </span>
            <span>
              Off / Holidays: <strong>{summary.off} days</strong>
            </span>
            <span>
              Leaves: <strong className="text-amber-700">{summary.leave} days</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-ink-secondary mb-1.5">
          {DAY_NAMES_SHORT.map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {leadingBlanks.map((b) => (
            <div key={`blank-${b}`} className="h-20 rounded border border-dashed border-line/60 bg-surface-subtle/40" />
          ))}
          {monthDays.map((date) => {
            const entry = entryLookup.get(`${employee.id}::${date}`) ?? null;
            const status = entry?.status ?? 'WORKING';
            const hol = holidayMap.get(date);
            return (
              <button
                key={date}
                type="button"
                onClick={() => onCellClick(date, entry)}
                className={`h-20 p-2 rounded border text-left flex flex-col justify-between transition-colors ${STATUS_CELL_CLASS[status]}`}
              >
                <div className="flex items-center justify-between w-full text-[11px]">
                  <span className="font-semibold tabular-nums">{date.slice(8, 10)}</span>
                  <span className="font-semibold">{STATUS_SHORT[status]}</span>
                </div>
                <div className="text-[10px] leading-tight truncate">
                  {status === 'WORKING' && entry && entry.coveredDuties.length > 0
                    ? entry.coveredDuties.map((d) => `${d.brandCode} (${d.processCode})`).join(', ')
                    : hol
                    ? hol.name
                    : STATUS_LABELS[status]}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bg-surface border border-line rounded-md p-4 space-y-3 h-fit">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          Assigned Brands ({assignments.length})
        </h4>
        {assignments.length === 0 ? (
          <p className="text-xs text-ink-muted">
            Backup / pod floater available to cover leaves and weekly offs.
          </p>
        ) : (
          <div className="space-y-2">
            {assignments.map((a) => {
              const brand = brandMap.get(a.brandId);
              const proc = processMap.get(a.processId);
              return (
                <div
                  key={a.id}
                  className="flex items-center justify-between px-3 py-2 rounded border border-line bg-surface-subtle text-xs"
                >
                  <div>
                    <div className="font-medium text-ink">{brand?.name ?? a.brandId}</div>
                    <div className="text-[11px] text-ink-muted">{proc?.name ?? a.processId}</div>
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-surface border border-line">
                    {a.allocationRole}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ManualCellEditModal(props: {
  target: { employee: Employee; workDate: string; entry: RosterEntry | null };
  monthKey: string;
  brands: Brand[];
  processes: WorkspaceSnapshot['processes'];
  brandProcessRules: WorkspaceSnapshot['brandProcessRules'];
  onClose: () => void;
  onSave: (payload: {
    monthKey: string;
    employeeId: string;
    workDate: string;
    status: RosterDayStatus;
    shiftType: ShiftType;
    coveredDuties: CoveredDuty[];
    overrideNote: string;
  }) => Promise<void>;
}) {
  const { target, monthKey, brands, processes, brandProcessRules, onClose, onSave } = props;

  const [status, setStatus] = useState<RosterDayStatus>(target.entry?.status ?? 'WORKING');
  const [shiftType, setShiftType] = useState<ShiftType>(
    target.entry?.shiftType ?? target.employee.shiftType
  );
  const [duties, setDuties] = useState<CoveredDuty[]>(target.entry?.coveredDuties ?? []);
  const [overrideNote, setOverrideNote] = useState<string>(target.entry?.overrideNote ?? '');

  const brandMap = useMemo(() => new Map(brands.map((b) => [b.id, b])), [brands]);
  const processMap = useMemo(() => new Map(processes.map((p) => [p.id, p])), [processes]);

  const toggleDuty = (brandId: string, processId: string) => {
    const exists = duties.some((d) => d.brandId === brandId && d.processId === processId);
    if (exists) {
      setDuties(duties.filter((d) => !(d.brandId === brandId && d.processId === processId)));
      return;
    }
    const brand = brandMap.get(brandId);
    const proc = processMap.get(processId);
    if (!brand || !proc) return;
    setDuties([
      ...duties,
      {
        brandId: brand.id,
        brandCode: brand.code,
        brandName: brand.name,
        processId: proc.id,
        processCode: proc.code,
        processName: proc.name,
        allocationRole: 'BACKUP',
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Edit Day · {target.employee.fullName}
            </h3>
            <p className="text-xs text-ink-muted">{target.workDate}</p>
          </div>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSave({
              monthKey,
              employeeId: target.employee.id,
              workDate: target.workDate,
              status,
              shiftType,
              coveredDuties: status === 'WORKING' ? duties : [],
              overrideNote: overrideNote.trim() || 'Manual schedule edit',
            });
          }}
          className="p-4 space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as RosterDayStatus)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                {(Object.keys(STATUS_LABELS) as RosterDayStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Shift</label>
              <select
                value={shiftType}
                onChange={(e) => setShiftType(e.target.value as ShiftType)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                {(Object.keys(SHIFT_LABELS) as ShiftType[]).map((s) => (
                  <option key={s} value={s}>
                    {SHIFT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {status === 'WORKING' && (
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Brands Covered ({duties.length} selected)
              </label>
              <div className="max-h-44 overflow-y-auto border border-line rounded p-2 space-y-1 bg-surface-subtle">
                {brandProcessRules
                  .filter((r) => r.isActive)
                  .map((r) => {
                    const b = brandMap.get(r.brandId);
                    const p = processMap.get(r.processId);
                    if (!b || !p) return null;
                    const checked = duties.some(
                      (d) => d.brandId === r.brandId && d.processId === r.processId
                    );
                    return (
                      <label
                        key={r.id}
                        className="flex items-center justify-between px-2 py-1 rounded hover:bg-surface cursor-pointer text-xs"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDuty(r.brandId, r.processId)}
                          />
                          <span className="text-ink">{b.name}</span>
                        </span>
                        <span className="text-[11px] font-medium text-accent">{p.code}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              placeholder="Reason for schedule change..."
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-ink-secondary border border-line rounded hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              Save Change
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
