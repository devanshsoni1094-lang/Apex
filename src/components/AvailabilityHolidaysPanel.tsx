'use client';

import React, { useMemo, useState } from 'react';
import { CalendarOff, CalendarPlus, Plus, Trash2 } from 'lucide-react';
import type { AvailabilityStatus, AvailabilityType, WorkspaceSnapshot } from '@/lib/types';
import { AVAILABILITY_TYPE_LABELS } from './types-ui';

interface AvailabilityHolidaysPanelProps {
  snapshot: WorkspaceSnapshot;
  busy: boolean;
  preselectedEmployeeId?: string;
  onAddAvailability: (payload: {
    employeeId: string;
    startDate: string;
    endDate: string;
    entryType: AvailabilityType;
    status: AvailabilityStatus;
    reason: string;
  }) => Promise<{
    updatedEntriesCount: number;
    affectedBrands: string[];
    exposedCriticalConflicts: number;
  }>;
  onDeleteAvailability: (id: string) => Promise<void>;
  onCreateHoliday: (payload: {
    holidayDate: string;
    name: string;
    scope: 'NATIONAL' | 'REGIONAL';
    appliesTo365: boolean;
  }) => Promise<void>;
  onDeleteHoliday: (id: string) => Promise<void>;
  onJumpToConflicts: () => void;
}

export function AvailabilityHolidaysPanel({
  snapshot,
  busy,
  preselectedEmployeeId,
  onAddAvailability,
  onDeleteAvailability,
  onCreateHoliday,
  onDeleteHoliday,
  onJumpToConflicts,
}: AvailabilityHolidaysPanelProps) {
  const defaultDate = `${snapshot.activeMonth}-15`;
  const [employeeId, setEmployeeId] = useState(
    preselectedEmployeeId || snapshot.employees[0]?.id || ''
  );
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [entryType, setEntryType] = useState<AvailabilityType>('UNAVAILABLE');
  const [reason, setReason] = useState('');

  const [lastImpact, setLastImpact] = useState<{
    employeeName: string;
    updatedEntriesCount: number;
    affectedBrands: string[];
    exposedCriticalConflicts: number;
  } | null>(null);

  // Holiday form state
  const [holidayDate, setHolidayDate] = useState(`${snapshot.activeMonth}-20`);
  const [holidayName, setHolidayName] = useState('');
  const [holidayScope, setHolidayScope] = useState<'NATIONAL' | 'REGIONAL'>('NATIONAL');
  const [appliesTo365, setAppliesTo365] = useState(false);

  const empMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {/* Left 2 cols: Leave & Unavailability + Live Post-Generation Impact */}
      <div className="xl:col-span-2 space-y-4">
        <div className="bg-surface border border-line rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarOff className="w-4 h-4 text-ink-secondary" />
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Log Leave, Comp-Off, or Unplanned Unavailability
              </h2>
              <p className="text-xs text-ink-muted">
                Automatically updates already-generated rosters for the affected dates and flags any
                newly exposed brand coverage gaps without rebuilding unrelated schedules.
              </p>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await onAddAvailability({
                employeeId,
                startDate,
                endDate,
                entryType,
                status: 'APPROVED',
                reason,
              });
              setLastImpact({
                employeeName: empMap.get(employeeId)?.fullName ?? employeeId,
                ...res,
              });
              setReason('');
            }}
            className="grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end"
          >
            <div className="md:col-span-2">
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Employee
              </label>
              <select
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {snapshot.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employeeCode} · {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Type
              </label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as AvailabilityType)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {(Object.keys(AVAILABILITY_TYPE_LABELS) as AvailabilityType[]).map((t) => (
                  <option key={t} value={t}>
                    {AVAILABILITY_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Start Date
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full text-xs border border-line rounded px-2 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                End Date
              </label>
              <input
                type="date"
                required
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 font-mono"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Reason / Operational Context
              </label>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Unplanned sick leave, approved comp-off, etc."
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Save & Validate Impact
            </button>
          </form>

          {lastImpact && (
            <div
              className={`rounded border px-3 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                lastImpact.exposedCriticalConflicts > 0
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div>
                <strong>Impact evaluated for {lastImpact.employeeName}:</strong> Updated{' '}
                {lastImpact.updatedEntriesCount} generated roster cell(s).{' '}
                {lastImpact.exposedCriticalConflicts > 0
                  ? `Exposed ${lastImpact.exposedCriticalConflicts} critical coverage gap(s) on ${lastImpact.affectedBrands.join(', ')}.`
                  : 'Remaining team maintained 100% required coverage.'}
              </div>
              {lastImpact.exposedCriticalConflicts > 0 && (
                <button
                  type="button"
                  onClick={onJumpToConflicts}
                  className="px-2.5 py-1 text-xs font-semibold bg-red-700 text-white rounded hover:bg-red-800"
                >
                  Resolve Gaps
                </button>
              )}
            </div>
          )}
        </div>

        {/* Availability Ledger */}
        <div className="bg-surface border border-line rounded-md overflow-hidden">
          <div className="px-4 py-2.5 bg-surface-subtle border-b border-line">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
              Availability, Planned Leaves & Comp-Offs ({snapshot.availability.length})
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary text-left">
                  <th className="px-3 py-2 font-semibold">Employee</th>
                  <th className="px-3 py-2 font-semibold">Type</th>
                  <th className="px-3 py-2 font-semibold">Dates</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Reason</th>
                  <th className="px-3 py-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {snapshot.availability.map((av) => {
                  const emp = empMap.get(av.employeeId);
                  return (
                    <tr key={av.id} className="hover:bg-surface-subtle/50">
                      <td className="px-3 py-2">
                        <span className="font-mono text-[11px] text-ink-muted mr-1.5">
                          {emp?.employeeCode ?? ''}
                        </span>
                        <span className="font-medium text-ink">
                          {emp?.fullName ?? av.employeeId}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]">
                        {AVAILABILITY_TYPE_LABELS[av.entryType]}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] tabular-nums">
                        {av.startDate} → {av.endDate}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-200">
                          {av.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-ink-secondary">{av.reason || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onDeleteAvailability(av.id)}
                          className="p-1 text-ink-secondary hover:text-red-700 disabled:opacity-50"
                          title="Delete availability entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right col: Public Holidays */}
      <div className="space-y-4">
        <div className="bg-surface border border-line rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-ink-secondary" />
            <div>
              <h2 className="text-sm font-semibold text-ink">Public Holidays</h2>
              <p className="text-xs text-ink-muted">
                365-day processes remain operating unless marked otherwise.
              </p>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onCreateHoliday({
                holidayDate,
                name: holidayName,
                scope: holidayScope,
                appliesTo365,
              });
              setHolidayName('');
            }}
            className="space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="w-full text-xs border border-line rounded px-2 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Scope
                </label>
                <select
                  value={holidayScope}
                  onChange={(e) => setHolidayScope(e.target.value as 'NATIONAL' | 'REGIONAL')}
                  className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
                >
                  <option value="NATIONAL">NATIONAL</option>
                  <option value="REGIONAL">REGIONAL</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Holiday Name
              </label>
              <input
                required
                value={holidayName}
                onChange={(e) => setHolidayName(e.target.value)}
                placeholder="e.g., Republic Day"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={appliesTo365}
                onChange={(e) => setAppliesTo365(e.target.checked)}
              />
              Also close 365-day operations on this holiday
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded hover:bg-surface-subtle disabled:opacity-50"
            >
              Add Holiday
            </button>
          </form>

          <div className="divide-y divide-line border-t border-line pt-2">
            {snapshot.holidays.map((h) => (
              <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-medium text-ink">{h.name}</div>
                  <div className="font-mono text-[11px] text-ink-muted">
                    {h.holidayDate} · {h.scope}
                    {h.appliesTo365 ? ' · Closes 365d' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDeleteHoliday(h.id)}
                  className="p-1 text-ink-secondary hover:text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
