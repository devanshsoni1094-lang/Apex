'use client';

import React, { useMemo, useState } from 'react';
import { CalendarOff, Edit2, Plus, Search, Trash2, Users, X } from 'lucide-react';
import type {
  AvailabilityStatus,
  AvailabilityType,
  Employee,
  Pod,
  ShiftType,
  WeeklyOffPattern,
  WorkspaceSnapshot,
} from '@/lib/types';
import { DAY_NAMES_SHORT } from '@/lib/engine/date-utils';
import {
  AVAILABILITY_TYPE_LABELS,
  DAY_OPTIONS,
  SHIFT_LABELS,
  WEEKLY_OFF_PATTERN_LABELS,
} from './types-ui';

interface PeopleLeavePanelProps {
  snapshot: WorkspaceSnapshot;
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

export function PeopleLeavePanel(props: PeopleLeavePanelProps) {
  const {
    snapshot,
    onCreateEmployee,
    onUpdateEmployee,
    onDeleteEmployee,
    onCreatePod,
    onUpdatePod,
    onAddAvailability,
    onDeleteAvailability,
    onCreateHoliday,
    onDeleteHoliday,
    onJumpToConflicts,
  } = props;

  const [section, setSection] = useState<'team' | 'leaves' | 'pods'>('team');
  const [search, setSearch] = useState('');
  const [podFilter, setPodFilter] = useState('ALL');

  const [empModal, setEmpModal] = useState<{ mode: 'create' | 'edit'; employee?: Employee } | null>(
    null
  );
  const [leaveModalEmpId, setLeaveModalEmpId] = useState<string | null>(null);
  const [podModal, setPodModal] = useState<{ mode: 'create' | 'edit'; pod?: Pod } | null>(null);
  const [lastImpact, setLastImpact] = useState<{
    employeeName: string;
    updatedEntriesCount: number;
    affectedBrands: string[];
    exposedCriticalConflicts: number;
  } | null>(null);

  // Holiday quick form
  const [holidayDate, setHolidayDate] = useState(`${snapshot.activeMonth}-20`);
  const [holidayName, setHolidayName] = useState('');

  const podMap = useMemo(() => new Map(snapshot.pods.map((p) => [p.id, p])), [snapshot.pods]);
  const empMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );
  const brandMap = useMemo(() => new Map(snapshot.brands.map((b) => [b.id, b])), [snapshot.brands]);

  const brandsByEmployee = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const a of snapshot.assignments) {
      const bName = brandMap.get(a.brandId)?.name ?? a.brandId;
      const list = map.get(a.employeeId) ?? [];
      if (!list.includes(bName)) list.push(bName);
      map.set(a.employeeId, list);
    }
    return map;
  }, [snapshot.assignments, brandMap]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.employees.filter((e) => {
      if (podFilter !== 'ALL' && e.podId !== podFilter) return false;
      if (q) {
        return (
          e.fullName.toLowerCase().includes(q) ||
          e.employeeCode.toLowerCase().includes(q) ||
          (brandsByEmployee.get(e.id)?.join(' ').toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });
  }, [snapshot.employees, podFilter, search, brandsByEmployee]);

  return (
    <div className="space-y-4">
      {/* Impact Banner after adding leave */}
      {lastImpact && (
        <div
          className={`rounded-md border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
            lastImpact.exposedCriticalConflicts > 0
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>
            <strong>{lastImpact.employeeName}:</strong> updated {lastImpact.updatedEntriesCount}{' '}
            schedule day(s).{' '}
            {lastImpact.exposedCriticalConflicts > 0
              ? `${lastImpact.exposedCriticalConflicts} coverage gap(s) detected on ${lastImpact.affectedBrands.join(', ')}.`
              : 'Remaining team kept all brands covered.'}
          </span>
          {lastImpact.exposedCriticalConflicts > 0 && (
            <button
              type="button"
              onClick={onJumpToConflicts}
              className="px-3 py-1 text-xs font-medium bg-red-700 text-white rounded hover:bg-red-800"
            >
              Fix Gaps Now
            </button>
          )}
        </div>
      )}

      {/* Clean Section Header */}
      <div className="bg-surface border border-line rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded border border-line">
          <button
            type="button"
            onClick={() => setSection('team')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              section === 'team'
                ? 'bg-surface text-ink border border-line shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Team ({snapshot.employees.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('leaves')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              section === 'leaves'
                ? 'bg-surface text-ink border border-line shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Leaves &amp; Holidays ({snapshot.availability.length + snapshot.holidays.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('pods')}
            className={`px-3 py-1 text-xs font-medium rounded ${
              section === 'pods'
                ? 'bg-surface text-ink border border-line shadow-sm'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Pods ({snapshot.pods.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLeaveModalEmpId(snapshot.employees[0]?.id ?? '')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle"
          >
            <CalendarOff className="w-3.5 h-3.5" />
            Log Leave / Unavailable
          </button>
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

      {/* TEAM DIRECTORY */}
      {section === 'team' && (
        <div className="bg-surface border border-line rounded-md overflow-hidden">
          <div className="px-4 py-2.5 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Users className="w-4 h-4 text-ink-secondary" />
              <span>Team Directory ({filteredEmployees.length})</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or brand..."
                  className="pl-8 pr-2.5 py-1 text-xs bg-surface border border-line rounded w-48 focus:outline-none focus:border-accent"
                />
              </div>
              <select
                value={podFilter}
                onChange={(e) => setPodFilter(e.target.value)}
                className="text-xs bg-surface border border-line rounded px-2.5 py-1"
              >
                <option value="ALL">All Pods</option>
                {snapshot.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name.split('·')[0].trim()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary text-left">
                  <th className="px-4 py-2.5 font-semibold">Employee</th>
                  <th className="px-4 py-2.5 font-semibold">Pod</th>
                  <th className="px-4 py-2.5 font-semibold">Schedule Rule</th>
                  <th className="px-4 py-2.5 font-semibold">Assigned Brands</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filteredEmployees.map((emp) => {
                  const pod = podMap.get(emp.podId);
                  const brands = brandsByEmployee.get(emp.id) ?? [];
                  return (
                    <tr key={emp.id} className="hover:bg-surface-subtle/50">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-ink">{emp.fullName}</span>
                          <span className="text-[11px] text-ink-muted">{emp.employeeCode}</span>
                          {emp.isPodLead && (
                            <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-blue-50 text-accent">
                              Pod Lead
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ink-muted">{emp.roleTitle}</div>
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {pod?.name.split('·')[0].trim() ?? emp.podId}
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">
                        {SHIFT_LABELS[emp.shiftType]} ·{' '}
                        {emp.weeklyOffPattern === '2_DAYS_OFF'
                          ? '2 days off'
                          : emp.weeklyOffPattern === 'ALTERNATE_SAT_SUN'
                          ? 'Alt Sat + Sun off'
                          : '1 day off'}{' '}
                        (
                        {emp.preferredWeeklyOffDay !== null
                          ? DAY_NAMES_SHORT[emp.preferredWeeklyOffDay]
                          : 'Flex'}
                        )
                      </td>
                      <td className="px-4 py-2.5 text-ink">
                        {brands.length > 0 ? (
                          brands.join(', ')
                        ) : (
                          <span className="text-ink-muted">Pod Backup / Floater</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setLeaveModalEmpId(emp.id)}
                            className="px-2 py-1 text-[11px] font-medium border border-line rounded bg-surface hover:bg-surface-subtle text-ink-secondary"
                          >
                            Log Leave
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
                            onClick={() => {
                              if (window.confirm(`Remove ${emp.fullName}?`)) {
                                void onDeleteEmployee(emp.id);
                              }
                            }}
                            title="Remove employee"
                            className="p-1 text-ink-secondary hover:text-red-700 border border-line rounded bg-surface"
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
      )}

      {/* LEAVES & PUBLIC HOLIDAYS */}
      {section === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-surface border border-line rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-surface-subtle border-b border-line flex items-center justify-between">
              <h3 className="text-xs font-semibold text-ink">
                Approved Leaves &amp; Unavailability ({snapshot.availability.length})
              </h3>
            </div>
            <div className="divide-y divide-line">
              {snapshot.availability.length === 0 ? (
                <p className="p-4 text-xs text-ink-muted">No leaves recorded.</p>
              ) : (
                snapshot.availability.map((av) => {
                  const emp = empMap.get(av.employeeId);
                  return (
                    <div
                      key={av.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-medium text-ink">
                          {emp?.fullName ?? av.employeeId} ·{' '}
                          <span className="text-amber-800">
                            {AVAILABILITY_TYPE_LABELS[av.entryType]}
                          </span>
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          {av.startDate} to {av.endDate}
                          {av.reason ? ` · ${av.reason}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteAvailability(av.id)}
                        className="p-1 text-ink-secondary hover:text-red-700"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-md p-4 space-y-3 h-fit">
            <h3 className="text-xs font-semibold text-ink">
              Public Holidays ({snapshot.holidays.length})
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await onCreateHoliday({
                  holidayDate,
                  name: holidayName,
                  scope: 'NATIONAL',
                  appliesTo365: false,
                });
                setHolidayName('');
              }}
              className="space-y-2"
            >
              <input
                type="date"
                required
                value={holidayDate}
                onChange={(e) => setHolidayDate(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
              <div className="flex gap-2">
                <input
                  required
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  placeholder="Holiday name..."
                  className="flex-1 text-xs border border-line rounded px-2.5 py-1.5"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium bg-surface border border-line rounded hover:bg-surface-subtle"
                >
                  Add
                </button>
              </div>
            </form>
            <div className="divide-y divide-line border-t border-line pt-1">
              {snapshot.holidays.map((h) => (
                <div key={h.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-medium text-ink">{h.name}</div>
                    <div className="text-[11px] text-ink-muted">{h.holidayDate}</div>
                  </div>
                  <button
                    type="button"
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
      )}

      {/* PODS */}
      {section === 'pods' && (
        <div className="bg-surface border border-line rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-ink">
              Operational Pods ({snapshot.pods.length})
            </h3>
            <button
              type="button"
              onClick={() => setPodModal({ mode: 'create' })}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-line rounded hover:bg-surface-subtle"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Pod
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.pods.map((pod) => {
              const lead = pod.leadEmployeeId ? empMap.get(pod.leadEmployeeId) : null;
              const staffCount = snapshot.employees.filter((e) => e.podId === pod.id).length;
              const brandCount = snapshot.brands.filter((b) => b.podId === pod.id).length;
              return (
                <div
                  key={pod.id}
                  className="border border-line rounded p-3 bg-surface-subtle flex items-start justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-ink">{pod.name}</div>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      Pod Lead: <strong className="text-ink">{lead?.fullName ?? 'Unassigned'}</strong> ·{' '}
                      {staffCount} staff · {brandCount} brands
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPodModal({ mode: 'edit', pod })}
                    className="p-1 text-ink-muted hover:text-ink"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ADD / EDIT EMPLOYEE MODAL */}
      {empModal && (
        <EmployeeFormModal
          mode={empModal.mode}
          employee={empModal.employee}
          pods={snapshot.pods}
          processes={snapshot.processes}
          nextCode={`AB-${101 + snapshot.employees.length}`}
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

      {/* LOG LEAVE / UNAVAILABILITY MODAL */}
      {leaveModalEmpId !== null && (
        <LogLeaveModal
          employees={snapshot.employees}
          defaultEmployeeId={leaveModalEmpId}
          defaultDate={`${snapshot.activeMonth}-15`}
          onClose={() => setLeaveModalEmpId(null)}
          onSubmit={async (payload) => {
            const impact = await onAddAvailability(payload);
            setLastImpact({
              employeeName: empMap.get(payload.employeeId)?.fullName ?? payload.employeeId,
              ...impact,
            });
            setLeaveModalEmpId(null);
          }}
        />
      )}

      {/* POD MODAL */}
      {podModal && (
        <PodFormModal
          mode={podModal.mode}
          pod={podModal.pod}
          employees={snapshot.employees}
          onClose={() => setPodModal(null)}
          onSubmit={async (payload) => {
            if (podModal.mode === 'create') await onCreatePod(payload);
            else if (podModal.pod) await onUpdatePod(podModal.pod.id, payload);
            setPodModal(null);
          }}
        />
      )}
    </div>
  );
}

function LogLeaveModal(props: {
  employees: Employee[];
  defaultEmployeeId: string;
  defaultDate: string;
  onClose: () => void;
  onSubmit: (payload: {
    employeeId: string;
    startDate: string;
    endDate: string;
    entryType: AvailabilityType;
    status: AvailabilityStatus;
    reason: string;
  }) => Promise<void>;
}) {
  const { employees, defaultEmployeeId, defaultDate, onClose, onSubmit } = props;
  const [employeeId, setEmployeeId] = useState(defaultEmployeeId || employees[0]?.id || '');
  const [entryType, setEntryType] = useState<AvailabilityType>('PLANNED_LEAVE');
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState(defaultDate);
  const [reason, setReason] = useState('');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Log Leave or Unavailability</h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              employeeId,
              startDate,
              endDate,
              entryType,
              status: 'APPROVED',
              reason,
            });
          }}
          className="p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Employee</label>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Type</label>
            <select
              value={entryType}
              onChange={(e) => setEntryType(e.target.value as AvailabilityType)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            >
              {(Object.keys(AVAILABILITY_TYPE_LABELS) as AvailabilityType[]).map((t) => (
                <option key={t} value={t}>
                  {AVAILABILITY_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">From</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">To</label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Reason (Optional)
            </label>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Sick leave, family trip..."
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
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              Save &amp; Check Coverage
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EmployeeFormModal(props: {
  mode: 'create' | 'edit';
  employee?: Employee;
  pods: Pod[];
  processes: WorkspaceSnapshot['processes'];
  nextCode: string;
  onClose: () => void;
  onSubmit: (payload: Omit<Employee, 'id'>) => Promise<void>;
}) {
  const { mode, employee, pods, processes, nextCode, onClose, onSubmit } = props;

  const [employeeCode, setEmployeeCode] = useState(employee?.employeeCode ?? nextCode);
  const [fullName, setFullName] = useState(employee?.fullName ?? '');
  const [email, setEmail] = useState(employee?.email ?? 'staff@apexblast.ops');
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
  const [skills, setSkills] = useState<string[]>(employee?.skills ?? ['CS']);

  const toggleSkill = (code: string) => {
    setSkills((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">
            {mode === 'create' ? 'Add Employee' : `Edit ${employee?.fullName}`}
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
              secondaryWeeklyOffDay: employee?.secondaryWeeklyOffDay ?? null,
              weeklyOffPattern,
              maxWeeklyHours: weeklyOffPattern === '2_DAYS_OFF' ? 40 : 48,
              maxConcurrentBrands: employee?.maxConcurrentBrands ?? 3,
              status: employee?.status ?? 'ACTIVE',
              skills: skills.length > 0 ? skills : ['CS'],
              notes: employee?.notes ?? '',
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
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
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
              <label className="block text-xs font-medium text-ink-secondary mb-1">Role</label>
              <input
                required
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Pod</label>
              <select
                value={podId}
                onChange={(e) => setPodId(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Weekly Off Pattern
              </label>
              <select
                value={weeklyOffPattern}
                onChange={(e) => setWeeklyOffPattern(e.target.value as WeeklyOffPattern)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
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
                Preferred Day Off
              </label>
              <select
                value={preferredWeeklyOffDay}
                onChange={(e) => setPreferredWeeklyOffDay(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                <option value="">Flexible</option>
                {DAY_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Qualified Processes
            </label>
            <div className="flex flex-wrap gap-1.5">
              {processes.map((p) => {
                const active = skills.includes(p.code);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleSkill(p.code)}
                    className={`px-2.5 py-1 text-xs rounded border ${
                      active
                        ? 'bg-accent-subtle text-accent border-accent-border font-medium'
                        : 'bg-surface text-ink-secondary border-line'
                    }`}
                  >
                    {p.name} ({p.code})
                  </button>
                );
              })}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={isPodLead}
              onChange={(e) => setIsPodLead(e.target.checked)}
            />
            Pod Lead for selected pod
          </label>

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
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              {mode === 'create' ? 'Add Employee' : 'Save Changes'}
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
  onClose: () => void;
  onSubmit: (payload: {
    code: string;
    name: string;
    leadEmployeeId: string | null;
    description: string;
  }) => Promise<void>;
}) {
  const { mode, pod, employees, onClose, onSubmit } = props;
  const [code, setCode] = useState(pod?.code ?? '');
  const [name, setName] = useState(pod?.name ?? '');
  const [leadEmployeeId, setLeadEmployeeId] = useState(pod?.leadEmployeeId ?? '');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">
            {mode === 'create' ? 'Add Pod' : `Edit ${pod?.name}`}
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
              description: pod?.description ?? '',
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
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">Pod Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Epsilon Pod"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Pod Lead</label>
            <select
              value={leadEmployeeId}
              onChange={(e) => setLeadEmployeeId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            >
              <option value="">Unassigned</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName} ({e.employeeCode})
                </option>
              ))}
            </select>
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
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
            >
              Save Pod
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
