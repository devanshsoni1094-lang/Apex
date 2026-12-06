'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  HardDrive,
  Link2,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ZodError } from 'zod';
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from '@/lib/engine/date-utils';
import { buildCoverageAndConflictsCsv, buildMonthlyRosterCsv } from '@/lib/engine/csv';
import {
  addAvailabilityAndEvaluateImpactInState,
  applyConflictResolutionInState,
  buildWorkspaceSnapshot,
  createBrandInState,
  createEmployeeInState,
  createHolidayInState,
  createInitialPersistedState,
  createPodInState,
  createProcessInState,
  deleteAssignmentInState,
  deleteAvailabilityInState,
  deleteBrandRuleInState,
  deleteEmployeeInState,
  deleteHolidayInState,
  generateMonthlyRosterInState,
  type PersistedWorkspaceState,
  publishRosterRunInState,
  updateEmployeeInState,
  updatePodInState,
  updateRosterCellInState,
  upsertAssignmentInState,
  upsertBrandRuleInState,
} from '@/lib/store/workspace-store';
import { RosterViews } from './RosterViews';
import { ConflictsPanel } from './ConflictsPanel';
import { TeamPodsPanel } from './TeamPodsPanel';
import { BrandsRulesPanel } from './BrandsRulesPanel';
import { AssignmentsPanel } from './AssignmentsPanel';
import { AvailabilityHolidaysPanel } from './AvailabilityHolidaysPanel';

const STORAGE_KEY = 'apex-blast-workspace-v1';

type WorkspaceTab =
  | 'roster'
  | 'conflicts'
  | 'team'
  | 'brands'
  | 'assignments'
  | 'availability';

interface RosterWorkspaceProps {
  initialState: PersistedWorkspaceState;
}

function formatError(err: unknown): string {
  if (err instanceof ZodError) {
    return `Validation error — ${err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`;
  }
  return err instanceof Error ? err.message : 'Operation failed.';
}

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function RosterWorkspace({ initialState }: RosterWorkspaceProps) {
  const [persistedState, setPersistedState] = useState<PersistedWorkspaceState>(initialState);
  const [activeMonth, setActiveMonth] = useState<string>(
    initialState.rosterRuns[0]?.monthKey || getCurrentMonthKey()
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('roster');
  const [preserveManualOverrides, setPreserveManualOverrides] = useState(true);
  const [leavePreselectEmpId, setLeavePreselectEmpId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Hydrate saved browser state cleanly after initial render to avoid SSR hydration mismatches
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedWorkspaceState;
        if (
          parsed &&
          parsed.version === 1 &&
          Array.isArray(parsed.employees) &&
          Array.isArray(parsed.brands)
        ) {
          setPersistedState(parsed);
          return;
        }
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initialState));
    } catch {
      // Ignore storage quota / private mode errors safely
    }
  }, [initialState]);

  const snapshot = useMemo(
    () => buildWorkspaceSnapshot(persistedState, activeMonth),
    [persistedState, activeMonth]
  );

  const activeRun = useMemo(
    () => snapshot.rosterRuns.find((r) => r.monthKey === snapshot.activeMonth) ?? null,
    [snapshot.rosterRuns, snapshot.activeMonth]
  );

  const stats = useMemo(() => {
    const activeEmps = snapshot.employees.filter((e) => e.status === 'ACTIVE').length;
    const activeBrands = snapshot.brands.filter((b) => b.status === 'ACTIVE').length;

    const empSetByBrand = new Map<string, Set<string>>();
    for (const a of snapshot.assignments) {
      if (a.allocationRole === 'BACKUP') continue;
      const s = empSetByBrand.get(a.brandId) ?? new Set<string>();
      s.add(a.employeeId);
      empSetByBrand.set(a.brandId, s);
    }
    let singleBrands = 0;
    let multiBrands = 0;
    for (const b of snapshot.brands) {
      const cnt = empSetByBrand.get(b.id)?.size ?? 0;
      if (cnt <= 1) singleBrands += 1;
      else multiBrands += 1;
    }

    const opDays = snapshot.coverageMatrix.filter((c) => c.isOperatingDay);
    const coveredDays = opDays.filter((c) => c.status === 'COVERED').length;
    const coveragePct =
      opDays.length > 0 ? Math.round((coveredDays / opDays.length) * 1000) / 10 : 100;

    const criticalCount = snapshot.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    const warningCount = snapshot.conflicts.filter((c) => c.severity === 'WARNING').length;

    return {
      activeEmps,
      activeBrands,
      singleBrands,
      multiBrands,
      coveragePct,
      criticalCount,
      warningCount,
    };
  }, [snapshot]);

  function commitState(next: PersistedWorkspaceState) {
    setPersistedState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues safely
    }
  }

  async function applyMutation<T = void>(
    label: string,
    fn: (current: PersistedWorkspaceState) => { nextState: PersistedWorkspaceState; result?: T }
  ): Promise<T | null> {
    setNotice(null);
    try {
      const { nextState, result } = fn(persistedState);
      commitState(nextState);
      setNotice({ type: 'success', message: label });
      return (result ?? null) as T | null;
    } catch (err) {
      setNotice({ type: 'error', message: formatError(err) });
      return null;
    }
  }

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'roster', label: 'Roster Matrix', icon: CalendarDays },
    {
      id: 'conflicts',
      label: 'Conflicts & Changes',
      icon: ShieldAlert,
      badge: stats.criticalCount,
    },
    { id: 'team', label: 'Team & Pods', icon: Users },
    { id: 'brands', label: 'Brands & Rules', icon: Building2 },
    { id: 'assignments', label: 'Assignments', icon: Link2 },
    { id: 'availability', label: 'Leave & Holidays', icon: CalendarOff },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface-subtle text-ink">
      {/* Left Navigation Sidebar */}
      <aside className="lg:w-56 shrink-0 bg-surface border-b lg:border-b-0 lg:border-r border-line flex flex-col justify-between">
        <div>
          <div className="px-4 py-3.5 border-b border-line flex items-center justify-between lg:block">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-sm bg-accent" />
              <span className="text-sm font-bold tracking-tight text-ink">APEX BLAST</span>
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              Smart Workforce Roster Ops
            </div>
          </div>

          <nav className="p-2 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-accent-subtle text-accent border border-accent-border'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.2 rounded bg-red-100 text-red-800 border border-red-200 tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-3 border-t border-line text-[11px] space-y-2 bg-surface-subtle/50">
          <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
            <HardDrive className="w-3.5 h-3.5" />
            <span>Browser Auto-Save Active</span>
          </div>
          <div className="text-ink-muted tabular-nums">
            {snapshot.employees.length} staff · {snapshot.brands.length} brands ·{' '}
            {snapshot.pods.length} pods
          </div>
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  'Reset all changes back to the default 32-employee sample dataset?'
                )
              ) {
                const fresh = createInitialPersistedState(activeMonth);
                commitState(fresh);
                setNotice({
                  type: 'success',
                  message: 'Reset workspace to fresh 32-employee sample dataset.',
                });
              }
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-medium border border-line rounded bg-surface hover:bg-surface-subtle text-ink-secondary"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Sample Data
          </button>
        </div>
      </aside>

      {/* Main Operational Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Operational Command Bar */}
        <header className="sticky top-0 z-30 bg-surface border-b border-line px-4 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Month Switcher + Roster Status */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center border border-line rounded bg-surface-subtle">
                <button
                  type="button"
                  onClick={() => {
                    const prev = shiftMonthKey(snapshot.activeMonth, -1);
                    setActiveMonth(prev);
                    setNotice({ type: 'success', message: `Loaded ${formatMonthLabel(prev)}` });
                  }}
                  className="p-1.5 hover:bg-surface border-r border-line text-ink-secondary"
                  title="Previous month"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-3 py-1 text-xs font-semibold text-ink tabular-nums min-w-[128px] text-center">
                  {formatMonthLabel(snapshot.activeMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = shiftMonthKey(snapshot.activeMonth, 1);
                    setActiveMonth(next);
                    setNotice({ type: 'success', message: `Loaded ${formatMonthLabel(next)}` });
                  }}
                  className="p-1.5 hover:bg-surface border-l border-line text-ink-secondary"
                  title="Next month"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <span
                className={`font-mono text-[10px] font-semibold px-2 py-0.5 rounded border ${
                  !activeRun
                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                    : activeRun.status === 'PUBLISHED'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : activeRun.status === 'NEEDS_REVIEW'
                    ? 'bg-red-50 text-red-800 border-red-200'
                    : 'bg-blue-50 text-blue-800 border-blue-200'
                }`}
              >
                {activeRun ? activeRun.status.replace('_', ' ') : 'UNSCHEDULED'}
              </span>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer mr-1">
                <input
                  type="checkbox"
                  checked={preserveManualOverrides}
                  onChange={(e) => setPreserveManualOverrides(e.target.checked)}
                />
                Preserve manual edits
              </label>

              <button
                type="button"
                onClick={() =>
                  void applyMutation(
                    `Generated roster for ${formatMonthLabel(snapshot.activeMonth)}.`,
                    (curr) => ({
                      nextState: generateMonthlyRosterInState(curr, {
                        monthKey: snapshot.activeMonth,
                        preserveManualOverrides,
                      }),
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
              >
                <Play className="w-3.5 h-3.5" />
                Generate Roster
              </button>

              <button
                type="button"
                disabled={!activeRun}
                onClick={() => {
                  setNotice(null);
                  try {
                    const res = publishRosterRunInState(persistedState, {
                      monthKey: snapshot.activeMonth,
                      force: false,
                    });
                    if (!res.published) {
                      setNotice({
                        type: 'error',
                        message: res.message || 'Cannot publish with unresolved critical conflicts.',
                      });
                      setActiveTab('conflicts');
                      return;
                    }
                    commitState(res.state);
                    setNotice({
                      type: 'success',
                      message: `Published ${formatMonthLabel(snapshot.activeMonth)} roster.`,
                    });
                  } catch (err) {
                    setNotice({ type: 'error', message: formatError(err) });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Publish
              </button>

              <button
                type="button"
                onClick={() => {
                  const csv = buildMonthlyRosterCsv({
                    monthKey: snapshot.activeMonth,
                    employees: snapshot.employees,
                    pods: snapshot.pods,
                    entries: snapshot.rosterEntries,
                  });
                  downloadCsvFile(`apex-blast-roster-${snapshot.activeMonth}.csv`, csv);
                  setNotice({
                    type: 'success',
                    message: `Exported apex-blast-roster-${snapshot.activeMonth}.csv`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle text-ink"
              >
                <Download className="w-3.5 h-3.5" />
                Roster CSV
              </button>

              <button
                type="button"
                onClick={() => {
                  const csv = buildCoverageAndConflictsCsv({
                    monthKey: snapshot.activeMonth,
                    brands: snapshot.brands,
                    coverageMatrix: snapshot.coverageMatrix,
                    conflicts: snapshot.conflicts,
                  });
                  downloadCsvFile(`apex-blast-coverage-${snapshot.activeMonth}.csv`, csv);
                  setNotice({
                    type: 'success',
                    message: `Exported apex-blast-coverage-${snapshot.activeMonth}.csv`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle text-ink"
              >
                <Download className="w-3.5 h-3.5" />
                Coverage CSV
              </button>
            </div>
          </div>

          {/* Operational Metrics Strip */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1.5 border-t border-line text-xs tabular-nums">
            <div>
              <span className="text-ink-muted">Active Staff:</span>{' '}
              <strong className="font-semibold text-ink">{stats.activeEmps}</strong>
            </div>
            <div>
              <span className="text-ink-muted">Brands:</span>{' '}
              <strong className="font-semibold text-ink">{stats.activeBrands}</strong>{' '}
              <span className="text-ink-muted text-[11px]">
                ({stats.singleBrands} single · {stats.multiBrands} multi)
              </span>
            </div>
            <div>
              <span className="text-ink-muted">SLA Coverage:</span>{' '}
              <strong
                className={`font-semibold ${
                  stats.coveragePct === 100 ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {stats.coveragePct}%
              </strong>
            </div>
            <div>
              <span className="text-ink-muted">Critical Gaps:</span>{' '}
              <button
                type="button"
                onClick={() => setActiveTab('conflicts')}
                className={`font-semibold underline-offset-2 hover:underline ${
                  stats.criticalCount > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {stats.criticalCount}
              </button>
            </div>
            <div>
              <span className="text-ink-muted">Warnings:</span>{' '}
              <strong className="font-semibold text-ink">{stats.warningCount}</strong>
            </div>
          </div>
        </header>

        {/* Operation Feedback Notice */}
        {notice && (
          <div
            className={`mx-4 mt-3 px-3.5 py-2 rounded border text-xs flex items-center justify-between gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {notice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{notice.message}</span>
            </div>
            <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Active View Panel */}
        <main className="flex-1 p-4">
          {activeTab === 'roster' && (
            <RosterViews
              snapshot={snapshot}
              busy={false}
              onSaveCell={async (payload) => {
                await applyMutation(
                  `Updated schedule cell for ${payload.workDate} and re-validated coverage.`,
                  (curr) => ({ nextState: updateRosterCellInState(curr, payload) })
                );
              }}
              onResolveConflict={async (payload) => {
                await applyMutation(
                  `Applied resolution on ${payload.workDate} and updated roster.`,
                  (curr) => ({ nextState: applyConflictResolutionInState(curr, payload) })
                );
              }}
              onJumpToConflicts={() => setActiveTab('conflicts')}
            />
          )}

          {activeTab === 'conflicts' && (
            <ConflictsPanel
              snapshot={snapshot}
              busy={false}
              onResolve={async (payload) => {
                await applyMutation(`Resolved coverage gap on ${payload.workDate}.`, (curr) => ({
                  nextState: applyConflictResolutionInState(curr, payload),
                }));
              }}
            />
          )}

          {activeTab === 'team' && (
            <TeamPodsPanel
              snapshot={snapshot}
              busy={false}
              onCreateEmployee={async (payload) => {
                await applyMutation(`Created employee ${payload.fullName}.`, (curr) => ({
                  nextState: createEmployeeInState(curr, payload).state,
                }));
              }}
              onUpdateEmployee={async (id, payload) => {
                await applyMutation(`Updated employee profile.`, (curr) => ({
                  nextState: updateEmployeeInState(curr, id, payload),
                }));
              }}
              onDeleteEmployee={async (id) => {
                await applyMutation(`Deleted employee.`, (curr) => ({
                  nextState: deleteEmployeeInState(curr, id),
                }));
              }}
              onCreatePod={async (payload) => {
                await applyMutation(`Created pod ${payload.name}.`, (curr) => ({
                  nextState: createPodInState(curr, payload),
                }));
              }}
              onUpdatePod={async (id, payload) => {
                await applyMutation(`Updated pod settings.`, (curr) => ({
                  nextState: updatePodInState(curr, id, payload),
                }));
              }}
              onQuickAddLeave={(empId) => {
                setLeavePreselectEmpId(empId);
                setActiveTab('availability');
              }}
            />
          )}

          {activeTab === 'brands' && (
            <BrandsRulesPanel
              snapshot={snapshot}
              busy={false}
              onCreateBrand={async (payload) => {
                await applyMutation(`Created brand ${payload.name}.`, (curr) => ({
                  nextState: createBrandInState(curr, payload).state,
                }));
              }}
              onCreateProcess={async (payload) => {
                await applyMutation(
                  `Created process ${payload.code} · ${payload.name}.`,
                  (curr) => ({
                    nextState: createProcessInState(curr, payload),
                  })
                );
              }}
              onUpsertRule={async (payload) => {
                await applyMutation(`Saved brand process operating rule.`, (curr) => ({
                  nextState: upsertBrandRuleInState(curr, payload),
                }));
              }}
              onDeleteRule={async (id) => {
                await applyMutation(`Removed brand process rule.`, (curr) => ({
                  nextState: deleteBrandRuleInState(curr, id),
                }));
              }}
            />
          )}

          {activeTab === 'assignments' && (
            <AssignmentsPanel
              snapshot={snapshot}
              busy={false}
              onUpsertAssignment={async (payload) => {
                await applyMutation(`Saved resource allocation.`, (curr) => ({
                  nextState: upsertAssignmentInState(curr, payload),
                }));
              }}
              onDeleteAssignment={async (id) => {
                await applyMutation(`Removed assignment.`, (curr) => ({
                  nextState: deleteAssignmentInState(curr, id),
                }));
              }}
            />
          )}

          {activeTab === 'availability' && (
            <AvailabilityHolidaysPanel
              snapshot={snapshot}
              busy={false}
              preselectedEmployeeId={leavePreselectEmpId}
              onAddAvailability={async (payload) => {
                const impact = await applyMutation(
                  `Logged ${payload.entryType.replace(/_/g, ' ')} and evaluated roster impact.`,
                  (curr) => {
                    const res = addAvailabilityAndEvaluateImpactInState(curr, payload);
                    return { nextState: res.state, result: res.impact };
                  }
                );
                return (
                  impact ?? {
                    updatedEntriesCount: 0,
                    affectedBrands: [],
                    exposedCriticalConflicts: 0,
                  }
                );
              }}
              onDeleteAvailability={async (id) => {
                await applyMutation(`Removed availability entry.`, (curr) => ({
                  nextState: deleteAvailabilityInState(curr, id),
                }));
              }}
              onCreateHoliday={async (payload) => {
                await applyMutation(`Added public holiday ${payload.name}.`, (curr) => ({
                  nextState: createHolidayInState(curr, payload),
                }));
              }}
              onDeleteHoliday={async (id) => {
                await applyMutation(`Removed public holiday.`, (curr) => ({
                  nextState: deleteHolidayInState(curr, id),
                }));
              }}
              onJumpToConflicts={() => setActiveTab('conflicts')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
