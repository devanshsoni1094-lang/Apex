'use client';

import React, { useMemo, useState } from 'react';
import { CalendarOff, Edit2, Plus, Search, Trash2, Users, X } from 'lucide-react';
import type { Employee, Pod, ShiftType, WeeklyOffPattern, WorkspaceSnapshot } from '@/lib/types';
import { DAY_NAMES_SHORT } from '@/lib/engine/date-utils';
import { DAY_OPTIONS, SHIFT_LABELS, WEEKLY_OFF_PATTERN_LABELS } from './types-ui';

interface TeamPodsPanelProps {
  snapshot: WorkspaceSnapshot;
  busy: boolean;
  onCreateEmployee: (payload: Omit<Employee, 'id'>) => Promise<void>;
  onUpdateEmployee: (id: string, payload: Partial<Omit<Employee, 'id'>>) => Promise<void>;
  onDeleteEmployee: (id: string) => Promise<void>;
  onCreatePod: (payload: {
    code: string;
    name: string;
    leadEmployeeId: string | null;
    description: string;
  }) => Promise<void>;
  onUpdatePod: (
    id: string,
    payload: Partial<{ code: string; name: string; leadEmployeeId: string | null; description: string }>
  ) => Promise<void>;
  onQuickAddLeave: (employeeId: string) => void;
}

export function TeamPodsPanel({
  snapshot,
  busy,
  onCreateEmployee,
  onUpdateEmployee,
  onDeleteEmployee,
  onCreatePod,
  onUpdatePod,
  onQuickAddLeave,
}: TeamPodsPanelProps) {
  const [search, setSearch] = useState('');
  const [podFilter, setPodFilter] = useState('ALL');
  const [empModal, setEmpModal] = useState<{ mode: 'create' | 'edit'; employee?: Employee } | null>(
    null
  );
  const [podModal, setPodModal] = useState<{ mode: 'create' | 'edit'; pod?: Pod } | null>(null);

  const podMap = useMemo(() => new Map(snapshot.pods.map((p) => [p.id, p])), [snapshot.pods]);
  const empMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );

  const assignmentCountByEmp = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of snapshot.assignments) {
      const s = map.get(a.employeeId) ?? new Set<string>();
      s.add(a.brandId);
      map.set(a.employeeId, s);
    }
    return map;
  }, [snapshot.assignments]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.employees.filter((e) => {
      if (podFilter !== 'ALL' && e.podId !== podFilter) return false;
      if (q) {
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          e.roleTitle.toLowerCase().includes(q) ||
          e.email.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [snapshot.employees, podFilter, search]);

  return (
    <div className="space-y-4">
      {/* Pods Strip */}
      <div className="bg-surface border border-line rounded-md p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Operational Pods & Pod Leads ({snapshot.pods.length})
            </h2>
            <p className="text-xs text-ink-muted">
              Pods group brands and specialists under an operational Pod Lead.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPodModal({ mode: 'create' })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-surface border border-line rounded hover:bg-surface-subtle"
          >
            <Plus className="w-3.5 h-3.5" />
            New Pod
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {snapshot.pods.map((pod) => {
            const lead = pod.leadEmployeeId ? empMap.get(pod.leadEmployeeId) : null;
            const memberCount = snapshot.employees.filter((e) => e.podId === pod.id).length;
            const brandCount = snapshot.brands.filter((b) => b.podId === pod.id).length;
            return (
              <div
                key={pod.id}
                className="border border-line rounded p-3 bg-surface-subtle flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-surface border border-line">
                      {pod.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPodModal({ mode: 'edit', pod })}
                      className="text-ink-muted hover:text-ink"
                      title="Edit pod"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs font-semibold text-ink mt-1.5">{pod.name}</div>
                  <p className="text-[11px] text-ink-muted mt-0.5 line-clamp-2">
                    {pod.description}
                  </p>
                </div>
                <div className="pt-2 border-t border-line flex items-center justify-between text-[11px]">
                  <span className="text-ink-secondary">
                    Lead: <strong className="text-ink">{lead?.fullName ?? 'Unassigned'}</strong>
                  </span>
                  <span className="font-mono text-ink-muted tabular-nums">
                    {memberCount} staff · {brandCount} brands
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Employees Table */}
      <div className="bg-surface border border-line rounded-md overflow-hidden">
        <div className="px-4 py-3 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-ink-secondary" />
            <h2 className="text-sm font-semibold text-ink">
              Employees Directory ({filteredEmployees.length} of {snapshot.employees.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, code, role..."
                className="pl-7 pr-2.5 py-1 text-xs bg-surface border border-line rounded w-48 focus:outline-none focus:border-accent"
              />
            </div>

            <select
              value={podFilter}
              onChange={(e) => setPodFilter(e.target.value)}
              className="text-xs bg-surface border border-line rounded px-2 py-1"
            >
              <option value="ALL">All Pods</option>
              {snapshot.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setEmpModal({ mode: 'create' })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Employee
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary text-left">
                <th className="px-3 py-2 font-semibold">Code</th>
                <th className="px-3 py-2 font-semibold">Employee</th>
                <th className="px-3 py-2 font-semibold">Pod</th>
                <th className="px-3 py-2 font-semibold">Shift</th>
                <th className="px-3 py-2 font-semibold">Weekly Off Rule</th>
                <th className="px-3 py-2 font-semibold">Pref. Off</th>
                <th className="px-3 py-2 font-semibold">Skills</th>
                <th className="px-3 py-2 font-semibold text-center">Brands</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredEmployees.map((emp) => {
                const pod = podMap.get(emp.podId);
                const brandCount = assignmentCountByEmp.get(emp.id)?.size ?? 0;
                return (
                  <tr key={emp.id} className="hover:bg-surface-subtle/60">
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-ink">{emp.fullName}</span>
                        {emp.isPodLead && (
                          <span className="text-[9px] font-semibold uppercase px-1 py-0.2 rounded bg-blue-50 text-accent border border-accent-border">
                            Pod Lead
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted">
                        {emp.roleTitle} · {emp.email}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                      {pod?.code ?? emp.podId}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">{emp.shiftType}</td>
                    <td className="px-3 py-2 text-ink-secondary">
                      {WEEKLY_OFF_PATTERN_LABELS[emp.weeklyOffPattern]}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {emp.preferredWeeklyOffDay !== null
                        ? DAY_NAMES_SHORT[emp.preferredWeeklyOffDay]
                        : 'Flex'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-secondary">
                      {emp.skills.join(', ')}
                    </td>
                    <td className="px-3 py-2 text-center font-mono tabular-nums">
                      {brandCount}/{emp.maxConcurrentBrands}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                          emp.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onQuickAddLeave(emp.id)}
                          title="Add leave / mark unavailable"
                          className="p-1 text-ink-secondary hover:text-amber-700 border border-line rounded bg-surface"
                        >
                          <CalendarOff className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEmpModal({ mode: 'edit', employee: emp })}
                          title="Edit employee"
                          className="p-1 text-ink-secondary hover:text-ink border border-line rounded bg-surface"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Remove ${emp.fullName} (${emp.employeeCode})?`)) {
                              void onDeleteEmployee(emp.id);
                            }
                          }}
                          title="Delete employee"
                          className="p-1 text-ink-secondary hover:text-red-700 border border-line rounded bg-surface disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Create / Edit Modal */}
      {empModal && (
        <EmployeeFormModal
          mode={empModal.mode}
          employee={empModal.employee}
          pods={snapshot.pods}
          processes={snapshot.processes}
          nextCode={`AB-${101 + snapshot.employees.length}`}
          busy={busy}
          onClose={() => setEmpModal(null)}
          onSubmit={async (payload) => {
            if (empModal.mode === 'create') {
              await onCreateEmployee(payload);
            } else if (empModal.employee) {
              await onUpdateEmployee(empModal.employee.id, payload);
            }
            setEmpModal(null);
          }}
        />
      )}

      {/* Pod Create / Edit Modal */}
      {podModal && (
        <PodFormModal
          mode={podModal.mode}
          pod={podModal.pod}
          employees={snapshot.employees}
          busy={busy}
          onClose={() => setPodModal(null)}
          onSubmit={async (payload) => {
            if (podModal.mode === 'create') {
              await onCreatePod(payload);
            } else if (podModal.pod) {
              await onUpdatePod(podModal.pod.id, payload);
            }
            setPodModal(null);
          }}
        />
      )}
    </div>
  );
}

function EmployeeFormModal(props: {
  mode: 'create' | 'edit';
  employee?: Employee;
  pods: Pod[];
  processes: WorkspaceSnapshot['processes'];
  nextCode: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Omit<Employee, 'id'>) => Promise<void>;
}) {
  const { mode, employee, pods, processes, nextCode, busy, onClose, onSubmit } = props;

  const [employeeCode, setEmployeeCode] = useState(employee?.employeeCode ?? nextCode);
  const [fullName, setFullName] = useState(employee?.fullName ?? '');
  const [email, setEmail] = useState(employee?.email ?? '');
  const [roleTitle, setRoleTitle] = useState(
    employee?.roleTitle ?? 'Brand Operations Specialist'
  );
  const [podId, setPodId] = useState(employee?.podId ?? pods[0]?.id ?? 'pod-alpha');
  const [isPodLead, setIsPodLead] = useState(employee?.isPodLead ?? false);
  const [shiftType, setShiftType] = useState<ShiftType>(employee?.shiftType ?? 'DAY');
  const [weeklyOffPattern, setWeeklyOffPattern] = useState<WeeklyOffPattern>(
    employee?.weeklyOffPattern ?? '1_DAY_OFF'
  );
  const [preferredWeeklyOffDay, setPreferredWeeklyOffDay] = useState<string>(
    employee?.preferredWeeklyOffDay === null || employee?.preferredWeeklyOffDay === undefined
      ? '0'
      : String(employee.preferredWeeklyOffDay)
  );
  const [secondaryWeeklyOffDay, setSecondaryWeeklyOffDay] = useState<string>(
    employee?.secondaryWeeklyOffDay === null || employee?.secondaryWeeklyOffDay === undefined
      ? ''
      : String(employee.secondaryWeeklyOffDay)
  );
  const [maxConcurrentBrands, setMaxConcurrentBrands] = useState(
    employee?.maxConcurrentBrands ?? 3
  );
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>(employee?.status ?? 'ACTIVE');
  const [skills, setSkills] = useState<string[]>(employee?.skills ?? ['CS']);
  const [notes, setNotes] = useState(employee?.notes ?? '');

  const toggleSkill = (code: string) => {
    setSkills((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">
            {mode === 'create' ? 'Add New Employee' : `Edit Employee · ${employee?.employeeCode}`}
          </h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              employeeCode,
              fullName,
              email,
              roleTitle,
              isPodLead,
              podId,
              shiftType,
              preferredWeeklyOffDay:
                preferredWeeklyOffDay === '' ? null : Number(preferredWeeklyOffDay),
              secondaryWeeklyOffDay:
                secondaryWeeklyOffDay === '' ? null : Number(secondaryWeeklyOffDay),
              weeklyOffPattern,
              maxWeeklyHours: weeklyOffPattern === '2_DAYS_OFF' ? 40 : 48,
              maxConcurrentBrands: Number(maxConcurrentBrands),
              status,
              skills: skills.length > 0 ? skills : ['CS'],
              notes,
            });
          }}
          className="p-4 space-y-3"
        >
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Code</label>
              <input
                required
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Full Name
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Kavya Nair"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@apexblast.ops"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Role Title
              </label>
              <input
                required
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Pod</label>
              <select
                value={podId}
                onChange={(e) => setPodId(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name.split('·')[0].trim()}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Shift</label>
              <select
                value={shiftType}
                onChange={(e) => setShiftType(e.target.value as ShiftType)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {(Object.keys(SHIFT_LABELS) as ShiftType[]).map((s) => (
                  <option key={s} value={s}>
                    {SHIFT_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="INACTIVE">INACTIVE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Weekly Off Pattern
              </label>
              <select
                value={weeklyOffPattern}
                onChange={(e) => setWeeklyOffPattern(e.target.value as WeeklyOffPattern)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {(Object.keys(WEEKLY_OFF_PATTERN_LABELS) as WeeklyOffPattern[]).map((p) => (
                  <option key={p} value={p}>
                    {WEEKLY_OFF_PATTERN_LABELS[p]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Preferred Off Day
              </label>
              <select
                value={preferredWeeklyOffDay}
                onChange={(e) => setPreferredWeeklyOffDay(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                <option value="">Flexible</option>
                {DAY_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Max Concurrent Brands
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={maxConcurrentBrands}
                onChange={(e) => setMaxConcurrentBrands(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 tabular-nums"
              />
            </div>
          </div>

          {weeklyOffPattern === '2_DAYS_OFF' && (
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Secondary Weekly Off Day
              </label>
              <select
                value={secondaryWeeklyOffDay}
                onChange={(e) => setSecondaryWeeklyOffDay(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                <option value="">Auto-stagger</option>
                {DAY_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Qualified Processes
            </label>
            <div className="flex flex-wrap gap-2">
              {processes.map((p) => {
                const active = skills.includes(p.code);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleSkill(p.code)}
                    className={`px-2 py-1 text-xs font-mono rounded border ${
                      active
                        ? 'bg-accent-subtle text-accent border-accent-border font-semibold'
                        : 'bg-surface text-ink-secondary border-line'
                    }`}
                  >
                    {p.code} · {p.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={isPodLead}
                onChange={(e) => setIsPodLead(e.target.checked)}
              />
              Designate as Pod Lead for selected pod
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional scheduling notes..."
              className="w-full text-xs border border-line rounded px-2.5 py-1.5"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium border border-line rounded text-ink-secondary hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Create Employee' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PodFormModal(props: {
  mode: 'create' | 'edit';
  pod?: Pod;
  employees: Employee[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    code: string;
    name: string;
    leadEmployeeId: string | null;
    description: string;
  }) => Promise<void>;
}) {
  const { mode, pod, employees, busy, onClose, onSubmit } = props;
  const [code, setCode] = useState(pod?.code ?? '');
  const [name, setName] = useState(pod?.name ?? '');
  const [leadEmployeeId, setLeadEmployeeId] = useState(pod?.leadEmployeeId ?? '');
  const [description, setDescription] = useState(pod?.description ?? '');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">
            {mode === 'create' ? 'Create Operational Pod' : `Edit Pod · ${pod?.code}`}
          </h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              code,
              name,
              leadEmployeeId: leadEmployeeId || null,
              description,
            });
          }}
          className="p-4 space-y-3"
        >
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Code</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="EPSILON"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Pod Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Epsilon Pod · Health & Pet"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Pod Lead</label>
            <select
              value={leadEmployeeId}
              onChange={(e) => setLeadEmployeeId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
            >
              <option value="">Unassigned</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} · {emp.fullName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Description
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium border border-line rounded text-ink-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? 'Saving...' : mode === 'create' ? 'Create Pod' : 'Save Pod'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
