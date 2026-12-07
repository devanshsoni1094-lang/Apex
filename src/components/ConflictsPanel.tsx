'use client';

import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, History, Info } from 'lucide-react';
import type { WorkspaceSnapshot } from '@/lib/types';
import { SEVERITY_BADGE_CLASS, SEVERITY_LABELS } from './types-ui';

interface ConflictsPanelProps {
  snapshot: WorkspaceSnapshot;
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

export function ConflictsPanel({ snapshot, onResolve }: ConflictsPanelProps) {
  const [showInfoNotes, setShowInfoNotes] = useState(false);

  const criticals = useMemo(
    () => snapshot.conflicts.filter((c) => c.severity === 'CRITICAL'),
    [snapshot.conflicts]
  );
  const warnings = useMemo(
    () => snapshot.conflicts.filter((c) => c.severity === 'WARNING'),
    [snapshot.conflicts]
  );
  const infoNotes = useMemo(
    () => snapshot.conflicts.filter((c) => c.severity === 'INFO'),
    [snapshot.conflicts]
  );

  const visibleConflicts = useMemo(() => {
    return showInfoNotes ? snapshot.conflicts : [...criticals, ...warnings];
  }, [showInfoNotes, snapshot.conflicts, criticals, warnings]);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      <div className="xl:col-span-2 space-y-3">
        <div className="bg-surface border border-line rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Coverage Gaps &amp; Schedule Alerts
            </h2>
            <p className="text-xs text-ink-muted">
              {criticals.length} gap{criticals.length === 1 ? '' : 's'} needing backup ·{' '}
              {warnings.length} warning{warnings.length === 1 ? '' : 's'}
            </p>
          </div>
          {infoNotes.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={showInfoNotes}
                onChange={(e) => setShowInfoNotes(e.target.checked)}
              />
              Show weekly-off rotation notes ({infoNotes.length})
            </label>
          )}
        </div>

        {visibleConflicts.length === 0 ? (
          <div className="bg-surface border border-line rounded-md p-6 flex items-center gap-3 text-emerald-800">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">All brands are covered</div>
              <p className="text-xs text-ink-secondary mt-0.5">
                Every brand and process meets its daily staffing requirements for{' '}
                {snapshot.activeMonth}.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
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
                  className="bg-surface border border-line rounded-md p-4 space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border mt-0.5 shrink-0 ${
                        SEVERITY_BADGE_CLASS[c.severity]
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {SEVERITY_LABELS[c.severity]}
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-ink">
                        {c.brandName ? `${c.brandName} · ${c.processCode} · ` : ''}
                        {c.workDate}
                      </div>
                      <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{c.message}</p>
                    </div>
                  </div>

                  {c.resolutions.length > 0 && (
                    <div className="pt-2.5 border-t border-line flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-secondary">
                        Assign available backup:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {c.resolutions.map((res) =>
                          res.targetEmployeeId && c.brandId && c.processId ? (
                            <button
                              key={res.id}
                              type="button"
                              onClick={() =>
                                onResolve({
                                  monthKey: snapshot.activeMonth,
                                  workDate: c.workDate,
                                  targetEmployeeId: res.targetEmployeeId!,
                                  brandId: c.brandId!,
                                  processId: c.processId!,
                                  strategy: res.strategy,
                                  addPermanentBackupAssignment: false,
                                })
                              }
                              title={res.impactSummary}
                              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
                            >
                              {res.title}
                            </button>
                          ) : null
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Changes History */}
      <div className="bg-surface border border-line rounded-md overflow-hidden h-fit">
        <div className="px-4 py-3 bg-surface-subtle border-b border-line flex items-center gap-2">
          <History className="w-4 h-4 text-ink-secondary" />
          <h3 className="text-xs font-semibold text-ink">Recent Activity</h3>
        </div>
        <div className="divide-y divide-line max-h-[540px] overflow-y-auto">
          {snapshot.changeLogs.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">No schedule updates logged yet.</p>
          ) : (
            snapshot.changeLogs.slice(0, 15).map((log) => (
              <div key={log.id} className="p-3 space-y-1">
                <p className="text-xs text-ink leading-snug">{log.summary}</p>
                <div className="text-[11px] text-ink-muted">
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
