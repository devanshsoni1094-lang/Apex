'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, History, Info, Wrench } from 'lucide-react';
import type { ConflictSeverity, WorkspaceSnapshot } from '@/lib/types';
import { SEVERITY_BADGE_CLASS } from './types-ui';

interface ConflictsPanelProps {
  snapshot: WorkspaceSnapshot;
  busy: boolean;
  onResolve: (payload: {
    monthKey: string;
    workDate: string;
    targetEmployeeId: string;
    brandId: string;
    processId: string;
    strategy: string;
    addPermanentBackupAssignment: boolean;
  }) => Promise<void>;
}

export function ConflictsPanel({ snapshot, busy, onResolve }: ConflictsPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | ConflictSeverity>('ALL');
  const [makeBackupPermanent, setMakeBackupPermanent] = useState(false);

  const counts = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let info = 0;
    for (const c of snapshot.conflicts) {
      if (c.severity === 'CRITICAL') critical += 1;
      else if (c.severity === 'WARNING') warning += 1;
      else info += 1;
    }
    return { critical, warning, info };
  }, [snapshot.conflicts]);

  const visibleConflicts = useMemo(() => {
    return snapshot.conflicts.filter(
      (c) => severityFilter === 'ALL' || c.severity === severityFilter
    );
  }, [snapshot.conflicts, severityFilter]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div className="xl:col-span-2 space-y-3">
        <div className="bg-surface border border-line rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Conflict Detection & Coverage Validation ({snapshot.activeMonth})
            </h2>
            <p className="text-xs text-ink-muted">
              Distinguishes mandatory client SLA coverage gaps from preference rotations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer mr-2">
              <input
                type="checkbox"
                checked={makeBackupPermanent}
                onChange={(e) => setMakeBackupPermanent(e.target.checked)}
              />
              Also add permanent backup role
            </label>
            {(
              [
                { id: 'ALL', label: `All (${snapshot.conflicts.length})` },
                { id: 'CRITICAL', label: `Critical (${counts.critical})` },
                { id: 'WARNING', label: `Warnings (${counts.warning})` },
                { id: 'INFO', label: `Preferences (${counts.info})` },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setSeverityFilter(btn.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors ${
                  severityFilter === btn.id
                    ? 'bg-ink text-white border-ink'
                    : 'bg-surface text-ink-secondary border-line hover:bg-surface-subtle'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {visibleConflicts.length === 0 ? (
          <div className="bg-surface border border-line rounded-md p-6 flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">No conflicts in this filter view</div>
              <p className="text-xs text-ink-secondary mt-0.5">
                All active brands and processes meet minimum required coverage for{' '}
                {snapshot.activeMonth}.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleConflicts.map((c) => {
              const Icon =
                c.severity === 'CRITICAL'
                  ? AlertCircle
                  : c.severity === 'WARNING'
                  ? AlertTriangle
                  : Info;

              return (
                <div
                  key={c.id}
                  className="bg-surface border border-line rounded-md p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border mt-0.5 ${
                          SEVERITY_BADGE_CLASS[c.severity]
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {c.severity}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink">
                          <span className="font-mono">{c.workDate}</span>
                          {c.brandName && (
                            <>
                              <span className="text-ink-faint">·</span>
                              <span>{c.brandName}</span>
                            </>
                          )}
                          {c.processCode && (
                            <span className="font-mono text-accent">{c.processCode}</span>
                          )}
                          <span className="text-[11px] font-mono font-normal text-ink-muted">
                            [{c.type}]
                          </span>
                        </div>
                        <p className="text-xs text-ink-secondary mt-1">{c.message}</p>
                      </div>
                    </div>
                  </div>

                  {c.resolutions.length > 0 && (
                    <div className="pt-2 border-t border-line space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                        <Wrench className="w-3 h-3" />
                        Suggested Resolutions
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {c.resolutions.map((res) => (
                          <div
                            key={res.id}
                            className="border border-line rounded p-2 bg-surface-subtle flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-ink truncate">
                                {res.title}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate">
                                {res.impactSummary}
                              </div>
                            </div>
                            {res.targetEmployeeId && c.brandId && c.processId && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  onResolve({
                                    monthKey: snapshot.activeMonth,
                                    workDate: c.workDate,
                                    targetEmployeeId: res.targetEmployeeId!,
                                    brandId: c.brandId!,
                                    processId: c.processId!,
                                    strategy: res.strategy,
                                    addPermanentBackupAssignment: makeBackupPermanent,
                                  })
                                }
                                className="shrink-0 px-2.5 py-1 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
                              >
                                Apply
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Post-Generation Change & Resolution Audit Log */}
      <div className="bg-surface border border-line rounded-md overflow-hidden h-fit">
        <div className="px-4 py-2.5 bg-surface-subtle border-b border-line flex items-center gap-2">
          <History className="w-4 h-4 text-ink-secondary" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Post-Generation Change Log
          </h3>
        </div>
        <div className="divide-y divide-line max-h-[600px] overflow-y-auto">
          {snapshot.changeLogs.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">No schedule change logs recorded yet.</p>
          ) : (
            snapshot.changeLogs.map((log) => (
              <div key={log.id} className="p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-surface-muted border border-line text-ink-secondary">
                    {log.changeType}
                  </span>
                  <span className="text-[11px] font-mono text-ink-muted">{log.monthKey}</span>
                </div>
                <p className="text-xs text-ink leading-snug">{log.summary}</p>
                <div className="text-[10px] text-ink-muted">
                  {new Date(log.createdAt).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
