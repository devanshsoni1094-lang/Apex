'use client';

import React, { useMemo, useState } from 'react';
import { Link2, Plus, Trash2 } from 'lucide-react';
import type { AllocationRole, WorkspaceSnapshot } from '@/lib/types';

interface AssignmentsPanelProps {
  snapshot: WorkspaceSnapshot;
  busy: boolean;
  onUpsertAssignment: (payload: {
    employeeId: string;
    brandId: string;
    processId: string;
    allocationRole: AllocationRole;
    allocationPct: number;
    effectiveFrom: string | null;
    effectiveTo: string | null;
  }) => Promise<void>;
  onDeleteAssignment: (id: string) => Promise<void>;
}

export function AssignmentsPanel({
  snapshot,
  busy,
  onUpsertAssignment,
  onDeleteAssignment,
}: AssignmentsPanelProps) {
  const [employeeId, setEmployeeId] = useState(snapshot.employees[0]?.id ?? '');
  const [brandId, setBrandId] = useState(snapshot.brands[0]?.id ?? '');
  const [processId, setProcessId] = useState(snapshot.processes[0]?.id ?? '');
  const [allocationRole, setAllocationRole] = useState<AllocationRole>('PRIMARY');
  const [allocationPct, setAllocationPct] = useState(100);
  const [filterBrandId, setFilterBrandId] = useState('ALL');
  const [filterEmpId, setFilterEmpId] = useState('ALL');

  const empMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );
  const brandMap = useMemo(
    () => new Map(snapshot.brands.map((b) => [b.id, b])),
    [snapshot.brands]
  );
  const procMap = useMemo(
    () => new Map(snapshot.processes.map((p) => [p.id, p])),
    [snapshot.processes]
  );

  const staffingStats = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of snapshot.assignments) {
      if (a.allocationRole === 'BACKUP') continue;
      const s = map.get(a.brandId) ?? new Set<string>();
      s.add(a.employeeId);
      map.set(a.brandId, s);
    }
    let single = 0;
    let multi = 0;
    for (const b of snapshot.brands) {
      const cnt = map.get(b.id)?.size ?? 0;
      if (cnt <= 1) single += 1;
      else multi += 1;
    }
    const total = snapshot.brands.length || 1;
    return {
      single,
      multi,
      singlePct: Math.round((single / total) * 100),
      multiPct: Math.round((multi / total) * 100),
    };
  }, [snapshot.assignments, snapshot.brands]);

  const filteredAssignments = useMemo(() => {
    return snapshot.assignments.filter((a) => {
      if (filterBrandId !== 'ALL' && a.brandId !== filterBrandId) return false;
      if (filterEmpId !== 'ALL' && a.employeeId !== filterEmpId) return false;
      return true;
    });
  }, [snapshot.assignments, filterBrandId, filterEmpId]);

  return (
    <div className="space-y-4">
      {/* Add Assignment Form */}
      <div className="bg-surface border border-line rounded-md p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-ink-secondary" />
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Assign Employee to Brand & Process
              </h2>
              <p className="text-xs text-ink-muted">
                Current portfolio split: {staffingStats.single} single-resource brands (
                {staffingStats.singlePct}%) · {staffingStats.multi} multi-employee brands (
                {staffingStats.multiPct}%)
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onUpsertAssignment({
              employeeId,
              brandId,
              processId,
              allocationRole,
              allocationPct: Number(allocationPct),
              effectiveFrom: null,
              effectiveTo: null,
            });
          }}
          className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end"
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
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">Brand</label>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
            >
              {snapshot.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Process
            </label>
            <select
              value={processId}
              onChange={(e) => setProcessId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
            >
              {snapshot.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Role & %
            </label>
            <div className="flex gap-1.5">
              <select
                value={allocationRole}
                onChange={(e) => setAllocationRole(e.target.value as AllocationRole)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                <option value="PRIMARY">PRIMARY</option>
                <option value="SHARED">SHARED</option>
                <option value="BACKUP">BACKUP</option>
              </select>
              <input
                type="number"
                min={5}
                max={100}
                value={allocationPct}
                onChange={(e) => setAllocationPct(Number(e.target.value))}
                className="w-16 text-xs border border-line rounded px-2 py-1.5 tabular-nums"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Save Assignment
          </button>
        </form>
      </div>

      {/* Assignments Table */}
      <div className="bg-surface border border-line rounded-md overflow-hidden">
        <div className="px-4 py-2.5 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
            Active Resource Allocations ({filteredAssignments.length})
          </h3>
          <div className="flex items-center gap-2">
            <select
              value={filterBrandId}
              onChange={(e) => setFilterBrandId(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2 py-1"
            >
              <option value="ALL">All Brands</option>
              {snapshot.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code} · {b.name}
                </option>
              ))}
            </select>
            <select
              value={filterEmpId}
              onChange={(e) => setFilterEmpId(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2 py-1"
            >
              <option value="ALL">All Employees</option>
              {snapshot.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} · {e.fullName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary text-left">
                <th className="px-3 py-2 font-semibold">Brand</th>
                <th className="px-3 py-2 font-semibold">Process</th>
                <th className="px-3 py-2 font-semibold">Assigned Employee</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 font-semibold text-right">Allocation</th>
                <th className="px-3 py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredAssignments.map((a) => {
                const brand = brandMap.get(a.brandId);
                const proc = procMap.get(a.processId);
                const emp = empMap.get(a.employeeId);
                return (
                  <tr key={a.id} className="hover:bg-surface-subtle/50">
                    <td className="px-3 py-2">
                      <span className="font-mono text-[11px] px-1 py-0.5 rounded bg-surface-muted border border-line mr-1.5">
                        {brand?.code ?? a.brandId}
                      </span>
                      <span className="font-medium text-ink">{brand?.name ?? ''}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-mono font-semibold text-accent mr-1.5">
                        {proc?.code ?? a.processId}
                      </span>
                      <span className="text-ink-secondary">{proc?.name ?? ''}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-mono text-[11px] text-ink-muted mr-1.5">
                        {emp?.employeeCode ?? ''}
                      </span>
                      <span className="font-medium text-ink">{emp?.fullName ?? a.employeeId}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          a.allocationRole === 'PRIMARY'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : a.allocationRole === 'SHARED'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {a.allocationRole}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {a.allocationPct}%
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDeleteAssignment(a.id)}
                        className="p-1 text-ink-secondary hover:text-red-700 disabled:opacity-50"
                        title="Remove assignment"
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
  );
}
