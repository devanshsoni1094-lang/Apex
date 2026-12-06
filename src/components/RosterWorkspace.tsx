'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  Link2,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/types';
import { formatMonthLabel, shiftMonthKey } from '@/lib/engine/date-utils';
import { RosterViews } from './RosterViews';
import { ConflictsPanel } from './ConflictsPanel';
import { TeamPodsPanel } from './TeamPodsPanel';
import { BrandsRulesPanel } from './BrandsRulesPanel';
import { AssignmentsPanel } from './AssignmentsPanel';
import { AvailabilityHolidaysPanel } from './AvailabilityHolidaysPanel';

type WorkspaceTab =
  | 'roster'
  | 'conflicts'
  | 'team'
  | 'brands'
  | 'assignments'
  | 'availability';

interface RosterWorkspaceProps {
  initialSnapshot: WorkspaceSnapshot;
}

export function RosterWorkspace({ initialSnapshot }: RosterWorkspaceProps) {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot>(initialSnapshot);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('roster');
  const [busy, setBusy] = useState(false);
  const [preserveManualOverrides, setPreserveManualOverrides] = useState(true);
  const [leavePreselectEmpId, setLeavePreselectEmpId] = useState<string | undefined>(undefined);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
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

  async function refreshSnapshot(monthKey: string = snapshot.activeMonth) {
    const res = await fetch(`/api/workspace?month=${encodeURIComponent(monthKey)}`, {
      cache: 'no-store',
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Failed to refresh workspace snapshot.');
    }
    setSnapshot(data.snapshot);
  }

  async function runAction<T>(
    label: string,
    fn: () => Promise<T>,
    monthOverride?: string
  ): Promise<T | null> {
    setBusy(true);
    setNotice(null);
    try {
      const result = await fn();
      await refreshSnapshot(monthOverride ?? snapshot.activeMonth);
      setNotice({ type: 'success', message: label });
      return result;
    } catch (err) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Operation failed.',
      });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function apiCall<T = Record<string, unknown>>(
    url: string,
    method: string,
    body?: unknown
  ): Promise<T> {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
  }

  if (!snapshot.dbHealth.connected) {
    return (
      <div className="min-h-screen bg-surface-subtle flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-surface border border-line rounded-md p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-red-700">
            <Database className="w-5 h-5" />
            <h1 className="text-base font-semibold text-ink">
              APEX BLAST · PostgreSQL Connection Required
            </h1>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            This deployment requires a persistent PostgreSQL database (auto-detects{' '}
            <code className="font-mono">DATABASE_URL</code>,{' '}
            <code className="font-mono">POSTGRES_URL</code>, or any Vercel Storage prefixed{' '}
            <code className="font-mono">*_DATABASE_URL</code>). In-memory and temporary file
            storage are disabled so roster changes always persist across reloads.
          </p>
          <div className="bg-red-50 border border-red-200 rounded p-3 text-xs text-red-800 font-mono break-words">
            {snapshot.dbHealth.error || 'DATABASE_URL environment variable not detected.'}
            {snapshot.dbHealth.matchedEnvKey && (
              <div className="mt-1 text-[11px] text-red-700">
                Detected env key: {snapshot.dbHealth.matchedEnvKey}
              </div>
            )}
          </div>
          <div className="text-xs text-ink-secondary space-y-1.5 bg-surface-subtle border border-line rounded p-3">
            <p className="font-semibold text-ink">If deployed on Vercel:</p>
            <p>1. Open your Vercel project → <strong>Storage</strong> tab → <strong>Create Database</strong> → select <strong>Neon Serverless Postgres</strong> (or Supabase).</p>
            <p>2. Connect the database to <strong>Production</strong> &amp; <strong>Preview</strong>, then go to <strong>Deployments</strong> → <strong>Redeploy</strong>.</p>
            <p className="font-semibold text-ink pt-1.5">If running locally:</p>
            <p>Add <code className="font-mono">DATABASE_URL=&quot;postgresql://...&quot;</code> to <code className="font-mono">.env.local</code> and restart <code className="font-mono">npm run dev</code>.</p>
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-ink-muted">
              Tables and the 32-employee sample dataset seed automatically once connected.
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Connection
            </button>
          </div>
        </div>
      </div>
    );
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

        <div className="hidden lg:block p-3 border-t border-line text-[11px] space-y-1.5 bg-surface-subtle/50">
          <div className="flex items-center gap-1.5 text-emerald-800 font-medium">
            <Database className="w-3.5 h-3.5" />
            <span>{snapshot.dbHealth.provider}</span>
          </div>
          <div className="text-ink-muted tabular-nums">
            {snapshot.employees.length} staff · {snapshot.brands.length} brands ·{' '}
            {snapshot.pods.length} pods
          </div>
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
                  disabled={busy}
                  onClick={() => {
                    const prev = shiftMonthKey(snapshot.activeMonth, -1);
                    void runAction(`Loaded ${formatMonthLabel(prev)}`, async () => prev, prev);
                  }}
                  className="p-1.5 hover:bg-surface border-r border-line text-ink-secondary disabled:opacity-50"
                  title="Previous month"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="px-3 py-1 text-xs font-semibold text-ink tabular-nums min-w-[128px] text-center">
                  {formatMonthLabel(snapshot.activeMonth)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const next = shiftMonthKey(snapshot.activeMonth, 1);
                    void runAction(`Loaded ${formatMonthLabel(next)}`, async () => next, next);
                  }}
                  className="p-1.5 hover:bg-surface border-l border-line text-ink-secondary disabled:opacity-50"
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
                disabled={busy}
                onClick={() =>
                  void runAction(
                    `Generated roster for ${formatMonthLabel(snapshot.activeMonth)}`,
                    () =>
                      apiCall('/api/roster/generate', 'POST', {
                        monthKey: snapshot.activeMonth,
                        preserveManualOverrides,
                      })
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
              >
                {busy ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                Generate Roster
              </button>

              <button
                type="button"
                disabled={busy || !activeRun}
                onClick={async () => {
                  setBusy(true);
                  setNotice(null);
                  try {
                    await apiCall('/api/roster/publish', 'POST', {
                      monthKey: snapshot.activeMonth,
                      force: false,
                    });
                    await refreshSnapshot();
                    setNotice({
                      type: 'success',
                      message: `Published ${formatMonthLabel(snapshot.activeMonth)} roster.`,
                    });
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'Cannot publish roster.';
                    setNotice({ type: 'error', message: msg });
                    setActiveTab('conflicts');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                Publish
              </button>

              <a
                href={`/api/roster/export?month=${encodeURIComponent(snapshot.activeMonth)}&type=roster`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle text-ink"
              >
                <Download className="w-3.5 h-3.5" />
                Roster CSV
              </a>

              <a
                href={`/api/roster/export?month=${encodeURIComponent(snapshot.activeMonth)}&type=coverage`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle text-ink"
              >
                <Download className="w-3.5 h-3.5" />
                Coverage CSV
              </a>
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
              busy={busy}
              onSaveCell={async (payload) => {
                await runAction(
                  `Updated schedule cell for ${payload.workDate} and re-validated coverage.`,
                  () => apiCall('/api/roster/cell', 'PATCH', payload)
                );
              }}
              onResolveConflict={async (payload) => {
                await runAction(
                  `Applied resolution on ${payload.workDate} and persisted to PostgreSQL.`,
                  () => apiCall('/api/roster/resolve', 'POST', payload)
                );
              }}
              onJumpToConflicts={() => setActiveTab('conflicts')}
            />
          )}

          {activeTab === 'conflicts' && (
            <ConflictsPanel
              snapshot={snapshot}
              busy={busy}
              onResolve={async (payload) => {
                await runAction(
                  `Resolved coverage gap on ${payload.workDate}.`,
                  () => apiCall('/api/roster/resolve', 'POST', payload)
                );
              }}
            />
          )}

          {activeTab === 'team' && (
            <TeamPodsPanel
              snapshot={snapshot}
              busy={busy}
              onCreateEmployee={async (payload) => {
                await runAction(`Created employee ${payload.fullName}.`, () =>
                  apiCall('/api/employees', 'POST', payload)
                );
              }}
              onUpdateEmployee={async (id, payload) => {
                await runAction(`Updated employee profile.`, () =>
                  apiCall(`/api/employees/${id}`, 'PATCH', payload)
                );
              }}
              onDeleteEmployee={async (id) => {
                await runAction(`Deleted employee.`, () =>
                  apiCall(`/api/employees/${id}`, 'DELETE')
                );
              }}
              onCreatePod={async (payload) => {
                await runAction(`Created pod ${payload.name}.`, () =>
                  apiCall('/api/pods', 'POST', payload)
                );
              }}
              onUpdatePod={async (id, payload) => {
                await runAction(`Updated pod settings.`, () =>
                  apiCall(`/api/pods/${id}`, 'PATCH', payload)
                );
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
              busy={busy}
              onCreateBrand={async (payload) => {
                await runAction(`Created brand ${payload.name}.`, () =>
                  apiCall('/api/brands', 'POST', payload)
                );
              }}
              onCreateProcess={async (payload) => {
                await runAction(`Created process ${payload.code} · ${payload.name}.`, () =>
                  apiCall('/api/processes', 'POST', payload)
                );
              }}
              onUpsertRule={async (payload) => {
                await runAction(`Saved brand process operating rule.`, () =>
                  apiCall('/api/brand-rules', 'POST', payload)
                );
              }}
              onDeleteRule={async (id) => {
                await runAction(`Removed brand process rule.`, () =>
                  apiCall(`/api/brand-rules/${id}`, 'DELETE')
                );
              }}
            />
          )}

          {activeTab === 'assignments' && (
            <AssignmentsPanel
              snapshot={snapshot}
              busy={busy}
              onUpsertAssignment={async (payload) => {
                await runAction(`Saved resource allocation.`, () =>
                  apiCall('/api/assignments', 'POST', payload)
                );
              }}
              onDeleteAssignment={async (id) => {
                await runAction(`Removed assignment.`, () =>
                  apiCall(`/api/assignments/${id}`, 'DELETE')
                );
              }}
            />
          )}

          {activeTab === 'availability' && (
            <AvailabilityHolidaysPanel
              snapshot={snapshot}
              busy={busy}
              preselectedEmployeeId={leavePreselectEmpId}
              onAddAvailability={async (payload) => {
                const res = await runAction<{
                  ok: boolean;
                  impact: {
                    updatedEntriesCount: number;
                    affectedBrands: string[];
                    exposedCriticalConflicts: number;
                  };
                }>(
                  `Logged ${payload.entryType.replace(/_/g, ' ')} and evaluated roster impact.`,
                  () => apiCall('/api/availability', 'POST', payload)
                );
                return (
                  res?.impact ?? {
                    updatedEntriesCount: 0,
                    affectedBrands: [],
                    exposedCriticalConflicts: 0,
                  }
                );
              }}
              onDeleteAvailability={async (id) => {
                await runAction(`Removed availability entry.`, () =>
                  apiCall(`/api/availability/${id}`, 'DELETE')
                );
              }}
              onCreateHoliday={async (payload) => {
                await runAction(`Added public holiday ${payload.name}.`, () =>
                  apiCall('/api/holidays', 'POST', payload)
                );
              }}
              onDeleteHoliday={async (id) => {
                await runAction(`Removed public holiday.`, () =>
                  apiCall(`/api/holidays/${id}`, 'DELETE')
                );
              }}
              onJumpToConflicts={() => setActiveTab('conflicts')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
