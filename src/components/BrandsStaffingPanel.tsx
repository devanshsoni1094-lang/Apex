'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Edit2, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import type {
  AllocationRole,
  Brand,
  BrandProcessRule,
  CalendarMode,
  ProcessType,
  ShiftType,
  WorkspaceSnapshot,
} from '@/lib/types';
import { CALENDAR_MODE_LABELS, CALENDAR_MODE_SHORT, DAY_OPTIONS } from './types-ui';

interface BrandsStaffingPanelProps {
  snapshot: WorkspaceSnapshot;
  onCreateBrand: (payload: Omit<Brand, 'id'> & {
    initialRules: Array<{
      processId: string;
      calendarMode: CalendarMode;
      minCoverageWeekday: number;
      minCoverageWeekend: number;
      requiredShiftType: ShiftType;
    }>;
  }) => Promise<void>;
  onCreateProcess: (payload: Omit<ProcessType, 'id'>) => Promise<void>;
  onUpsertRule: (payload: Omit<BrandProcessRule, 'id'> & { id?: string }) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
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

export function BrandsStaffingPanel(props: BrandsStaffingPanelProps) {
  const {
    snapshot,
    onCreateBrand,
    onCreateProcess,
    onUpsertRule,
    onDeleteRule,
    onUpsertAssignment,
    onDeleteAssignment,
  } = props;

  const [search, setSearch] = useState('');
  const [staffFilter, setStaffFilter] = useState<'ALL' | 'SINGLE' | 'MULTI'>('ALL');
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [processModalOpen, setProcessModalOpen] = useState(false);
  const [ruleModal, setRuleModal] = useState<{
    brandId: string;
    existing?: BrandProcessRule;
  } | null>(null);
  const [assignModalBrandId, setAssignModalBrandId] = useState<string | null>(null);

  const podMap = useMemo(() => new Map(snapshot.pods.map((p) => [p.id, p])), [snapshot.pods]);
  const procMap = useMemo(
    () => new Map(snapshot.processes.map((p) => [p.id, p])),
    [snapshot.processes]
  );
  const empMap = useMemo(
    () => new Map(snapshot.employees.map((e) => [e.id, e])),
    [snapshot.employees]
  );

  const rulesByBrand = useMemo(() => {
    const map = new Map<string, BrandProcessRule[]>();
    for (const r of snapshot.brandProcessRules) {
      const list = map.get(r.brandId) ?? [];
      list.push(r);
      map.set(r.brandId, list);
    }
    return map;
  }, [snapshot.brandProcessRules]);

  const assignmentsByBrand = useMemo(() => {
    const map = new Map<string, typeof snapshot.assignments>();
    for (const a of snapshot.assignments) {
      const list = map.get(a.brandId) ?? [];
      list.push(a);
      map.set(a.brandId, list);
    }
    return map;
  }, [snapshot.assignments]);

  const primaryCountByBrand = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of snapshot.brands) {
      const set = new Set(
        (assignmentsByBrand.get(b.id) ?? [])
          .filter((a) => a.allocationRole !== 'BACKUP')
          .map((a) => a.employeeId)
      );
      map.set(b.id, set.size);
    }
    return map;
  }, [snapshot.brands, assignmentsByBrand]);

  const visibleBrands = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.brands.filter((b) => {
      const cnt = primaryCountByBrand.get(b.id) ?? 0;
      if (staffFilter === 'SINGLE' && cnt > 1) return false;
      if (staffFilter === 'MULTI' && cnt <= 1) return false;
      if (q) {
        return b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q);
      }
      return true;
    });
  }, [snapshot.brands, primaryCountByBrand, staffFilter, search]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search brand..."
              className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-line rounded w-48 focus:outline-none focus:border-accent"
            />
          </div>
          <select
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value as 'ALL' | 'SINGLE' | 'MULTI')}
            className="text-xs bg-surface border border-line rounded px-2.5 py-1.5"
          >
            <option value="ALL">All Brands ({snapshot.brands.length})</option>
            <option value="SINGLE">Single Owner</option>
            <option value="MULTI">Multi-Employee Team</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setProcessModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-line bg-surface rounded hover:bg-surface-subtle"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Process
          </button>
          <button
            type="button"
            onClick={() => setBrandModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Brand
          </button>
        </div>
      </div>

      {/* Unified Brand + Rules + Staff Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {visibleBrands.map((brand) => {
          const pod = podMap.get(brand.podId);
          const rules = rulesByBrand.get(brand.id) ?? [];
          const asgns = assignmentsByBrand.get(brand.id) ?? [];
          const primaryCount = primaryCountByBrand.get(brand.id) ?? 0;

          return (
            <div
              key={brand.id}
              className="bg-surface border border-line rounded-md p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-ink-secondary" />
                    <h3 className="text-sm font-semibold text-ink">{brand.name}</h3>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                        primaryCount <= 1
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-blue-50 text-blue-800'
                      }`}
                    >
                      {primaryCount <= 1 ? 'Single Owner' : `${primaryCount}-Person Team`}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {pod?.name.split('·')[0].trim() ?? brand.podId} · {brand.category}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRuleModal({ brandId: brand.id })}
                    className="px-2 py-1 text-[11px] font-medium border border-line rounded bg-surface hover:bg-surface-subtle"
                  >
                    + Rule
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssignModalBrandId(brand.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-line rounded bg-surface hover:bg-surface-subtle"
                  >
                    <UserPlus className="w-3 h-3" />
                    Assign
                  </button>
                </div>
              </div>

              {/* Operating Rules */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                  Processes &amp; Calendars
                </div>
                <div className="space-y-1">
                  {rules.map((r) => {
                    const proc = procMap.get(r.processId);
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-surface-subtle border border-line text-xs"
                      >
                        <div>
                          <span className="font-medium text-ink">
                            {proc?.name ?? r.processId}
                          </span>
                          <span className="text-ink-muted ml-2">
                            {CALENDAR_MODE_SHORT[r.calendarMode]} · Min {r.minCoverageWeekday}
                            {r.minCoverageWeekend !== r.minCoverageWeekday
                              ? ` (Wknd ${r.minCoverageWeekend})`
                              : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setRuleModal({ brandId: brand.id, existing: r })}
                            className="p-1 text-ink-muted hover:text-ink"
                            title="Edit rule"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteRule(r.id)}
                            className="p-1 text-ink-muted hover:text-red-700"
                            title="Remove rule"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Assigned People */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-ink-secondary uppercase tracking-wide">
                  Assigned Team
                </div>
                {asgns.length === 0 ? (
                  <p className="text-xs text-ink-muted">No one assigned yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {asgns.map((a) => {
                      const emp = empMap.get(a.employeeId);
                      const proc = procMap.get(a.processId);
                      return (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-line bg-surface text-[11px]"
                        >
                          <span className="font-medium text-ink">
                            {emp?.fullName ?? a.employeeId}
                          </span>
                          <span className="text-ink-muted">
                            {proc?.code} · {a.allocationRole}
                          </span>
                          <button
                            type="button"
                            onClick={() => void onDeleteAssignment(a.id)}
                            className="text-ink-muted hover:text-red-700"
                            title="Unassign"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {brandModalOpen && (
        <CreateBrandModal
          pods={snapshot.pods}
          processes={snapshot.processes}
          onClose={() => setBrandModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateBrand(payload);
            setBrandModalOpen(false);
          }}
        />
      )}

      {processModalOpen && (
        <CreateProcessModal
          onClose={() => setProcessModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateProcess(payload);
            setProcessModalOpen(false);
          }}
        />
      )}

      {ruleModal && (
        <BrandRuleModal
          brandId={ruleModal.brandId}
          brandName={snapshot.brands.find((b) => b.id === ruleModal.brandId)?.name ?? ''}
          existing={ruleModal.existing}
          processes={snapshot.processes}
          onClose={() => setRuleModal(null)}
          onSubmit={async (payload) => {
            await onUpsertRule(payload);
            setRuleModal(null);
          }}
        />
      )}

      {assignModalBrandId && (
        <AssignStaffModal
          brandName={snapshot.brands.find((b) => b.id === assignModalBrandId)?.name ?? ''}
          brandId={assignModalBrandId}
          employees={snapshot.employees}
          processes={snapshot.processes}
          onClose={() => setAssignModalBrandId(null)}
          onSubmit={async (payload) => {
            await onUpsertAssignment(payload);
            setAssignModalBrandId(null);
          }}
        />
      )}
    </div>
  );
}

function AssignStaffModal(props: {
  brandId: string;
  brandName: string;
  employees: WorkspaceSnapshot['employees'];
  processes: ProcessType[];
  onClose: () => void;
  onSubmit: BrandsStaffingPanelProps['onUpsertAssignment'];
}) {
  const { brandId, brandName, employees, processes, onClose, onSubmit } = props;
  const [employeeId, setEmployeeId] = useState(employees[0]?.id ?? '');
  const [processId, setProcessId] = useState(processes[0]?.id ?? '');
  const [allocationRole, setAllocationRole] = useState<AllocationRole>('PRIMARY');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Assign Staff · {brandName}</h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              employeeId,
              brandId,
              processId,
              allocationRole,
              allocationPct: allocationRole === 'BACKUP' ? 25 : 100,
              effectiveFrom: null,
              effectiveTo: null,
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Process</label>
              <select
                value={processId}
                onChange={(e) => setProcessId(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Role</label>
              <select
                value={allocationRole}
                onChange={(e) => setAllocationRole(e.target.value as AllocationRole)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                <option value="PRIMARY">Primary Owner</option>
                <option value="SHARED">Shared Team</option>
                <option value="BACKUP">Backup</option>
              </select>
            </div>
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
              Save Assignment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateBrandModal(props: {
  pods: WorkspaceSnapshot['pods'];
  processes: ProcessType[];
  onClose: () => void;
  onSubmit: BrandsStaffingPanelProps['onCreateBrand'];
}) {
  const { pods, processes, onClose, onSubmit } = props;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('D2C Retail');
  const [podId, setPodId] = useState(pods[0]?.id ?? 'pod-alpha');
  const [defaultCalendarType, setDefaultCalendarType] =
    useState<CalendarMode>('SUNDAYS_AND_HOLIDAYS_OFF');
  const [selectedProcesses, setSelectedProcesses] = useState<string[]>(
    processes[0] ? [processes[0].id] : []
  );

  const toggleProc = (id: string) => {
    setSelectedProcesses((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Add Brand</h3>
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
              category,
              podId,
              tier: 'GROWTH',
              defaultCalendarType,
              status: 'ACTIVE',
              notes: '',
              initialRules: selectedProcesses.map((pid) => ({
                processId: pid,
                calendarMode: defaultCalendarType,
                minCoverageWeekday: 1,
                minCoverageWeekend: defaultCalendarType === 'WEEKDAYS_ONLY' ? 0 : 1,
                requiredShiftType: 'DAY',
              })),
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
                placeholder="NOVA"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 uppercase"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Brand Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nova Nutrition"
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
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Category
              </label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Operating Calendar
            </label>
            <select
              value={defaultCalendarType}
              onChange={(e) => setDefaultCalendarType(e.target.value as CalendarMode)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            >
              {(Object.keys(CALENDAR_MODE_LABELS) as CalendarMode[]).map((m) => (
                <option key={m} value={m}>
                  {CALENDAR_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Processes</label>
            <div className="flex flex-wrap gap-1.5">
              {processes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => toggleProc(p.id)}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    selectedProcesses.includes(p.id)
                      ? 'bg-accent-subtle text-accent border-accent-border font-medium'
                      : 'bg-surface text-ink-secondary border-line'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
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
              Create Brand
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateProcessModal(props: {
  onClose: () => void;
  onSubmit: (payload: Omit<ProcessType, 'id'>) => Promise<void>;
}) {
  const { onClose, onSubmit } = props;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Add Process Type</h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({ code, name, description: '', defaultShiftType: 'DAY' });
          }}
          className="p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Short Code</label>
            <input
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="QA"
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Process Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Order QA"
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
              Add Process
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BrandRuleModal(props: {
  brandId: string;
  brandName: string;
  existing?: BrandProcessRule;
  processes: ProcessType[];
  onClose: () => void;
  onSubmit: BrandsStaffingPanelProps['onUpsertRule'];
}) {
  const { brandId, brandName, existing, processes, onClose, onSubmit } = props;
  const [processId, setProcessId] = useState(existing?.processId ?? processes[0]?.id ?? '');
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(
    existing?.calendarMode ?? 'SUNDAYS_AND_HOLIDAYS_OFF'
  );
  const [minCoverageWeekday, setMinCoverageWeekday] = useState(existing?.minCoverageWeekday ?? 1);
  const [minCoverageWeekend, setMinCoverageWeekend] = useState(existing?.minCoverageWeekend ?? 1);
  const [overrideDay, setOverrideDay] = useState(
    Object.keys(existing?.dayOverrides ?? {})[0] ?? ''
  );
  const [overrideCount, setOverrideCount] = useState(
    overrideDay ? existing?.dayOverrides?.[overrideDay] ?? 2 : 2
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Operating Rule · {brandName}</h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const dayOverrides: Record<string, number> = {};
            if (overrideDay !== '') dayOverrides[overrideDay] = Number(overrideCount);
            await onSubmit({
              id: existing?.id,
              brandId,
              processId,
              calendarMode,
              minCoverageWeekday: Number(minCoverageWeekday),
              minCoverageWeekend: Number(minCoverageWeekend),
              dayOverrides,
              requiredShiftType: existing?.requiredShiftType ?? 'DAY',
              isActive: true,
            });
          }}
          className="p-4 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Process</label>
            <select
              value={processId}
              disabled={Boolean(existing)}
              onChange={(e) => setProcessId(e.target.value)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface disabled:opacity-60"
            >
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Working Calendar
            </label>
            <select
              value={calendarMode}
              onChange={(e) => setCalendarMode(e.target.value as CalendarMode)}
              className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
            >
              {(Object.keys(CALENDAR_MODE_LABELS) as CalendarMode[]).map((m) => (
                <option key={m} value={m}>
                  {CALENDAR_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Min Staff (Weekday)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={minCoverageWeekday}
                onChange={(e) => setMinCoverageWeekday(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Min Staff (Weekend)
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={minCoverageWeekend}
                onChange={(e) => setMinCoverageWeekend(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Special Day Override
              </label>
              <select
                value={overrideDay}
                onChange={(e) => setOverrideDay(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 bg-surface"
              >
                <option value="">None</option>
                {DAY_OPTIONS.map((d) => (
                  <option key={d.value} value={String(d.value)}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            {overrideDay !== '' && (
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Required Staff
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={overrideCount}
                  onChange={(e) => setOverrideCount(Number(e.target.value))}
                  className="w-full text-xs border border-line rounded px-2.5 py-1.5"
                />
              </div>
            )}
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
              Save Rule
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
