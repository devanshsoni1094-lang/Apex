'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ZodError } from 'zod';
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from '@/lib/engine/date-utils';
import { buildMonthlyRosterCsv } from '@/lib/engine/csv';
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
import { PeopleLeavePanel } from './PeopleLeavePanel';
import { BrandsStaffingPanel } from './BrandsStaffingPanel';

const STORAGE_KEY = 'apex-blast-workspace-v1';

type WorkspaceTab = 'roster' | 'conflicts' | 'people' | 'brands';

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
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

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
      // Ignore storage errors cleanly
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
    const opDays = snapshot.coverageMatrix.filter((c) => c.isOperatingDay);
    const coveredDays = opDays.filter((c) => c.status === 'COVERED').length;
    const coveragePct =
      opDays.length > 0 ? Math.round((coveredDays / opDays.length) * 1000) / 10 : 100;
    const criticalCount = snapshot.conflicts.filter((c) => c.severity === 'CRITICAL').length;
    return { activeEmps, activeBrands, coveragePct, criticalCount };
  }, [snapshot]);

  function commitState(next: PersistedWorkspaceState) {
    setPersistedState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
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

  const tabs: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'roster', label: 'Schedule', icon: CalendarDays },
    {
      id: 'conflicts',
      label: 'Coverage & Gaps',
      icon: ShieldAlert,
      badge: stats.criticalCount,
    },
    { id: 'people', label: 'People & Leave', icon: Users },
    { id: 'brands', label: 'Brands & Staffing', icon: Building2 },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-surface-subtle text-ink">
      {/* Single Calm Header */}
      <header className="sticky top-0 z-30 bg-surface border-b border-line">
        <div className="max-w-[1440px] mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Title + Primary 4 Tabs */}
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-sm bg-accent" />
              <span className="text-sm font-bold tracking-tight text-ink">APEX BLAST</span>
            </div>

            <nav className="flex flex-wrap items-center gap-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                      active
                        ? 'bg-accent-subtle text-accent border border-accent-border'
                        : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    {typeof tab.badge === 'number' && tab.badge > 0 && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-red-100 text-red-800 tabular-nums">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Month & Core Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center border border-line rounded bg-surface-subtle">
              <button
                type="button"
                onClick={() => {
                  const prev = shiftMonthKey(snapshot.activeMonth, -1);
                  setActiveMonth(prev);
                }}
                className="p-1.5 hover:bg-surface border-r border-line text-ink-secondary"
                title="Previous month"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-3 py-1 text-xs font-semibold text-ink tabular-nums min-w-[120px] text-center">
                {formatMonthLabel(snapshot.activeMonth)}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = shiftMonthKey(snapshot.activeMonth, 1);
                  setActiveMonth(next);
                }}
                className="p-1.5 hover:bg-surface border-l border-line text-ink-secondary"
                title="Next month"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                void applyMutation(
                  `Generated schedule for ${formatMonthLabel(snapshot.activeMonth)}.`,
                  (curr) => ({
                    nextState: generateMonthlyRosterInState(curr, {
                      monthKey: snapshot.activeMonth,
                      preserveManualOverrides: true,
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
                      message: res.message || 'Resolve coverage gaps before publishing.',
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
                  message: `Downloaded apex-blast-roster-${snapshot.activeMonth}.csv`,
                });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle text-ink"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.confirm('Reset to the default 32-employee sample dataset?')) {
                  commitState(createInitialPersistedState(activeMonth));
                  setNotice({ type: 'success', message: 'Restored sample dataset.' });
                }
              }}
              title="Reset sample data"
              className="p-1.5 text-ink-muted hover:text-ink border border-line rounded bg-surface"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Minimal Summary Line */}
        <div className="bg-surface-subtle border-t border-line">
          <div className="max-w-[1440px] mx-auto px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-ink-secondary">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Team: <strong className="text-ink">{stats.activeEmps}</strong>
              </span>
              <span>
                Brands: <strong className="text-ink">{stats.activeBrands}</strong>
              </span>
              <span>
                Coverage:{' '}
                <strong
                  className={stats.coveragePct === 100 ? 'text-emerald-700' : 'text-amber-700'}
                >
                  {stats.coveragePct}%
                </strong>
              </span>
              <span>
                Status:{' '}
                <strong
                  className={
                    activeRun?.status === 'PUBLISHED'
                      ? 'text-emerald-700'
                      : stats.criticalCount > 0
                      ? 'text-red-700'
                      : 'text-ink'
                  }
                >
                  {!activeRun
                    ? 'Not generated'
                    : activeRun.status === 'PUBLISHED'
                    ? 'Published'
                    : stats.criticalCount > 0
                    ? `${stats.criticalCount} gaps to review`
                    : 'Ready to publish'}
                </strong>
              </span>
            </div>
            <span className="text-[11px] text-ink-muted">Changes auto-save in your browser</span>
          </div>
        </div>
      </header>

      {/* Action Feedback Banner */}
      {notice && (
        <div className="max-w-[1440px] w-full mx-auto px-4 pt-3">
          <div
            className={`px-3.5 py-2 rounded border text-xs flex items-center justify-between gap-2 ${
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
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4">
        {activeTab === 'roster' && (
          <RosterViews
            snapshot={snapshot}
            onSaveCell={async (payload) => {
              await applyMutation(`Saved edit for ${payload.workDate}.`, (curr) => ({
                nextState: updateRosterCellInState(curr, payload),
              }));
            }}
            onResolveConflict={async (payload) => {
              await applyMutation(`Assigned backup for ${payload.workDate}.`, (curr) => ({
                nextState: applyConflictResolutionInState(curr, payload),
              }));
            }}
            onJumpToConflicts={() => setActiveTab('conflicts')}
          />
        )}

        {activeTab === 'conflicts' && (
          <ConflictsPanel
            snapshot={snapshot}
            onResolve={async (payload) => {
              await applyMutation(`Assigned backup for ${payload.workDate}.`, (curr) => ({
                nextState: applyConflictResolutionInState(curr, payload),
              }));
            }}
          />
        )}

        {activeTab === 'people' && (
          <PeopleLeavePanel
            snapshot={snapshot}
            onCreateEmployee={async (payload) => {
              await applyMutation(`Added ${payload.fullName}.`, (curr) => ({
                nextState: createEmployeeInState(curr, payload).state,
              }));
            }}
            onUpdateEmployee={async (id, payload) => {
              await applyMutation(`Updated employee.`, (curr) => ({
                nextState: updateEmployeeInState(curr, id, payload),
              }));
            }}
            onDeleteEmployee={async (id) => {
              await applyMutation(`Removed employee.`, (curr) => ({
                nextState: deleteEmployeeInState(curr, id),
              }));
            }}
            onCreatePod={async (payload) => {
              await applyMutation(`Added pod ${payload.name}.`, (curr) => ({
                nextState: createPodInState(curr, payload),
              }));
            }}
            onUpdatePod={async (id, payload) => {
              await applyMutation(`Updated pod.`, (curr) => ({
                nextState: updatePodInState(curr, id, payload),
              }));
            }}
            onAddAvailability={async (payload) => {
              const impact = await applyMutation(
                `Saved ${payload.entryType.toLowerCase().replace(/_/g, ' ')} and updated schedule.`,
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
              await applyMutation(`Removed leave entry.`, (curr) => ({
                nextState: deleteAvailabilityInState(curr, id),
              }));
            }}
            onCreateHoliday={async (payload) => {
              await applyMutation(`Added holiday ${payload.name}.`, (curr) => ({
                nextState: createHolidayInState(curr, payload),
              }));
            }}
            onDeleteHoliday={async (id) => {
              await applyMutation(`Removed holiday.`, (curr) => ({
                nextState: deleteHolidayInState(curr, id),
              }));
            }}
            onJumpToConflicts={() => setActiveTab('conflicts')}
          />
        )}

        {activeTab === 'brands' && (
          <BrandsStaffingPanel
            snapshot={snapshot}
            onCreateBrand={async (payload) => {
              await applyMutation(`Added brand ${payload.name}.`, (curr) => ({
                nextState: createBrandInState(curr, payload).state,
              }));
            }}
            onCreateProcess={async (payload) => {
              await applyMutation(`Added process ${payload.name}.`, (curr) => ({
                nextState: createProcessInState(curr, payload),
              }));
            }}
            onUpsertRule={async (payload) => {
              await applyMutation(`Saved operating rule.`, (curr) => ({
                nextState: upsertBrandRuleInState(curr, payload),
              }));
            }}
            onDeleteRule={async (id) => {
              await applyMutation(`Removed operating rule.`, (curr) => ({
                nextState: deleteBrandRuleInState(curr, id),
              }));
            }}
            onUpsertAssignment={async (payload) => {
              await applyMutation(`Assigned employee.`, (curr) => ({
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
      </main>
    </div>
  );
}
