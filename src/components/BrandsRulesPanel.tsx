'use client';

import React, { useMemo, useState } from 'react';
import { Building2, Edit2, Plus, Settings2, Trash2, X } from 'lucide-react';
import type {
  Brand,
  BrandProcessRule,
  CalendarMode,
  ProcessType,
  ShiftType,
  WorkspaceSnapshot,
} from '@/lib/types';
import { CALENDAR_MODE_LABELS, CALENDAR_MODE_SHORT, DAY_OPTIONS, SHIFT_LABELS } from './types-ui';

interface BrandsRulesPanelProps {
  snapshot: WorkspaceSnapshot;
  busy: boolean;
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
}

export function BrandsRulesPanel({
  snapshot,
  busy,
  onCreateBrand,
  onCreateProcess,
  onUpsertRule,
  onDeleteRule,
}: BrandsRulesPanelProps) {
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [processModalOpen, setProcessModalOpen] = useState(false);
  const [ruleModal, setRuleModal] = useState<{
    brandId: string;
    existing?: BrandProcessRule;
  } | null>(null);

  const podMap = useMemo(() => new Map(snapshot.pods.map((p) => [p.id, p])), [snapshot.pods]);
  const procMap = useMemo(
    () => new Map(snapshot.processes.map((p) => [p.id, p])),
    [snapshot.processes]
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

  const employeesByBrand = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const a of snapshot.assignments) {
      if (a.allocationRole === 'BACKUP') continue;
      const s = map.get(a.brandId) ?? new Set<string>();
      s.add(a.employeeId);
      map.set(a.brandId, s);
    }
    return map;
  }, [snapshot.assignments]);

  return (
    <div className="space-y-4">
      {/* Process Catalog Strip */}
      <div className="bg-surface border border-line rounded-md p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Operational Processes ({snapshot.processes.length})
            </h2>
            <p className="text-xs text-ink-muted">
              Configure standard or custom D2C workflows (Customer Support, ACC, NDR, Retention,
              etc.).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setProcessModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-surface border border-line rounded hover:bg-surface-subtle"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Process
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {snapshot.processes.map((proc) => (
            <div key={proc.id} className="border border-line rounded p-2.5 bg-surface-subtle">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-accent">{proc.code}</span>
                <span className="font-mono text-[10px] text-ink-muted">{proc.defaultShiftType}</span>
              </div>
              <div className="text-xs font-semibold text-ink mt-1">{proc.name}</div>
              <p className="text-[11px] text-ink-muted mt-0.5 line-clamp-2">{proc.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Brands & Client Operating Rules */}
      <div className="bg-surface border border-line rounded-md overflow-hidden">
        <div className="px-4 py-3 bg-surface-subtle border-b border-line flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-ink-secondary" />
            <div>
              <h2 className="text-sm font-semibold text-ink">
                D2C Brands & Client Working Rules ({snapshot.brands.length})
              </h2>
              <p className="text-xs text-ink-muted">
                Each brand defines independent operating calendars and minimum headcount per process.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setBrandModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Brand
          </button>
        </div>

        <div className="divide-y divide-line">
          {snapshot.brands.map((brand) => {
            const pod = podMap.get(brand.podId);
            const rules = rulesByBrand.get(brand.id) ?? [];
            const assignedCount = employeesByBrand.get(brand.id)?.size ?? 0;

            return (
              <div key={brand.id} className="p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-surface-muted border border-line">
                        {brand.code}
                      </span>
                      <span className="text-sm font-semibold text-ink">{brand.name}</span>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-line bg-surface-subtle text-ink-secondary">
                        {pod?.code ?? brand.podId}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                          assignedCount <= 1
                            ? 'bg-slate-50 text-slate-700 border-slate-200'
                            : 'bg-blue-50 text-blue-800 border-blue-200'
                        }`}
                      >
                        {assignedCount <= 1
                          ? `Single-Resource (${assignedCount} assigned)`
                          : `Multi-Employee (${assignedCount} assigned)`}
                      </span>
                      <span className="text-[10px] font-mono text-ink-muted">{brand.tier}</span>
                    </div>
                    <p className="text-xs text-ink-muted mt-0.5">
                      {brand.category} {brand.notes ? `· ${brand.notes}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRuleModal({ brandId: brand.id })}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-line rounded bg-surface hover:bg-surface-subtle"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    Configure Process Rule
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs border border-line rounded">
                    <thead>
                      <tr className="bg-surface-subtle border-b border-line text-[11px] text-ink-secondary text-left">
                        <th className="px-3 py-1.5 font-semibold">Process</th>
                        <th className="px-3 py-1.5 font-semibold">Operating Calendar</th>
                        <th className="px-3 py-1.5 font-semibold">Min Weekday</th>
                        <th className="px-3 py-1.5 font-semibold">Min Weekend</th>
                        <th className="px-3 py-1.5 font-semibold">Day Overrides</th>
                        <th className="px-3 py-1.5 font-semibold">Shift Req</th>
                        <th className="px-3 py-1.5 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {rules.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-3 py-2 text-ink-muted">
                            No active process rules configured for this brand yet.
                          </td>
                        </tr>
                      ) : (
                        rules.map((r) => {
                          const proc = procMap.get(r.processId);
                          const overridePairs = Object.entries(r.dayOverrides ?? {});
                          return (
                            <tr key={r.id}>
                              <td className="px-3 py-1.5 font-medium">
                                <span className="font-mono text-accent mr-1.5">
                                  {proc?.code ?? r.processId}
                                </span>
                                {proc?.name ?? ''}
                              </td>
                              <td className="px-3 py-1.5">
                                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-surface-muted border border-line mr-1.5">
                                  {CALENDAR_MODE_SHORT[r.calendarMode]}
                                </span>
                                <span className="text-ink-secondary">
                                  {CALENDAR_MODE_LABELS[r.calendarMode]}
                                </span>
                              </td>
                              <td className="px-3 py-1.5 font-mono tabular-nums">
                                {r.minCoverageWeekday}
                              </td>
                              <td className="px-3 py-1.5 font-mono tabular-nums">
                                {r.minCoverageWeekend}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-[11px] text-ink-secondary">
                                {overridePairs.length === 0
                                  ? '—'
                                  : overridePairs
                                      .map(
                                        ([dow, cnt]) =>
                                          `${DAY_OPTIONS.find((d) => String(d.value) === dow)?.label.slice(0, 3) ?? dow}:${cnt}`
                                      )
                                      .join(', ')}
                              </td>
                              <td className="px-3 py-1.5 font-mono text-[11px]">
                                {r.requiredShiftType}
                              </td>
                              <td className="px-3 py-1.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setRuleModal({ brandId: brand.id, existing: r })}
                                  className="p-1 text-ink-secondary hover:text-ink mr-1"
                                  title="Edit rule"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void onDeleteRule(r.id)}
                                  className="p-1 text-ink-secondary hover:text-red-700 disabled:opacity-50"
                                  title="Remove process rule"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create Brand Modal */}
      {brandModalOpen && (
        <CreateBrandModal
          pods={snapshot.pods}
          processes={snapshot.processes}
          busy={busy}
          onClose={() => setBrandModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateBrand(payload);
            setBrandModalOpen(false);
          }}
        />
      )}

      {/* Create Process Modal */}
      {processModalOpen && (
        <CreateProcessModal
          busy={busy}
          onClose={() => setProcessModalOpen(false)}
          onSubmit={async (payload) => {
            await onCreateProcess(payload);
            setProcessModalOpen(false);
          }}
        />
      )}

      {/* Upsert Brand Process Rule Modal */}
      {ruleModal && (
        <BrandRuleModal
          brandId={ruleModal.brandId}
          brandName={snapshot.brands.find((b) => b.id === ruleModal.brandId)?.name ?? ''}
          existing={ruleModal.existing}
          processes={snapshot.processes}
          busy={busy}
          onClose={() => setRuleModal(null)}
          onSubmit={async (payload) => {
            await onUpsertRule(payload);
            setRuleModal(null);
          }}
        />
      )}
    </div>
  );
}

function CreateBrandModal(props: {
  pods: WorkspaceSnapshot['pods'];
  processes: ProcessType[];
  busy: boolean;
  onClose: () => void;
  onSubmit: BrandsRulesPanelProps['onCreateBrand'];
}) {
  const { pods, processes, busy, onClose, onSubmit } = props;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('D2C Retail');
  const [podId, setPodId] = useState(pods[0]?.id ?? 'pod-alpha');
  const [tier, setTier] = useState<'ENTERPRISE' | 'GROWTH' | 'CORE'>('GROWTH');
  const [defaultCalendarType, setDefaultCalendarType] =
    useState<CalendarMode>('SUNDAYS_AND_HOLIDAYS_OFF');
  const [selectedProcesses, setSelectedProcesses] = useState<string[]>(
    processes[0] ? [processes[0].id] : []
  );
  const [minCoverageWeekday, setMinCoverageWeekday] = useState(1);
  const [notes, setNotes] = useState('');

  const toggleProc = (id: string) => {
    setSelectedProcesses((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Add New D2C Brand</h3>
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
              tier,
              defaultCalendarType,
              status: 'ACTIVE',
              notes,
              initialRules: selectedProcesses.map((pid) => ({
                processId: pid,
                calendarMode: defaultCalendarType,
                minCoverageWeekday,
                minCoverageWeekend:
                  defaultCalendarType === 'WEEKDAYS_ONLY' ? 0 : Math.min(1, minCoverageWeekday),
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
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 font-mono uppercase"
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

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Category</label>
              <input
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Pod</label>
              <select
                value={podId}
                onChange={(e) => setPodId(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Tier</label>
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as 'ENTERPRISE' | 'GROWTH' | 'CORE')}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                <option value="CORE">CORE</option>
                <option value="GROWTH">GROWTH</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Operating Calendar
              </label>
              <select
                value={defaultCalendarType}
                onChange={(e) => setDefaultCalendarType(e.target.value as CalendarMode)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {(Object.keys(CALENDAR_MODE_LABELS) as CalendarMode[]).map((m) => (
                  <option key={m} value={m}>
                    {CALENDAR_MODE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Min Staff / Process (Weekday)
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={minCoverageWeekday}
                onChange={(e) => setMinCoverageWeekday(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Initial Processes
            </label>
            <div className="flex flex-wrap gap-2">
              {processes.map((p) => {
                const active = selectedProcesses.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleProc(p.id)}
                    className={`px-2 py-1 text-xs font-mono rounded border ${
                      active
                        ? 'bg-accent-subtle text-accent border-accent-border font-semibold'
                        : 'bg-surface text-ink-secondary border-line'
                    }`}
                  >
                    {p.code}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Client SLA notes..."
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
              {busy ? 'Creating...' : 'Create Brand'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function CreateProcessModal(props: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: Omit<ProcessType, 'id'>) => Promise<void>;
}) {
  const { busy, onClose, onSubmit } = props;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultShiftType, setDefaultShiftType] = useState<ShiftType>('DAY');

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">Add New Process Type</h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({ code, name, description, defaultShiftType });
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
                placeholder="QA"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 font-mono uppercase"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Process Name
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Order Verification QA"
                className="w-full text-xs border border-line rounded px-2.5 py-1.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Default Shift
            </label>
            <select
              value={defaultShiftType}
              onChange={(e) => setDefaultShiftType(e.target.value as ShiftType)}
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
              {busy ? 'Creating...' : 'Create Process'}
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
  busy: boolean;
  onClose: () => void;
  onSubmit: BrandsRulesPanelProps['onUpsertRule'];
}) {
  const { brandId, brandName, existing, processes, busy, onClose, onSubmit } = props;

  const [processId, setProcessId] = useState(existing?.processId ?? processes[0]?.id ?? 'proc-cs');
  const [calendarMode, setCalendarMode] = useState<CalendarMode>(
    existing?.calendarMode ?? 'SUNDAYS_AND_HOLIDAYS_OFF'
  );
  const [minCoverageWeekday, setMinCoverageWeekday] = useState(existing?.minCoverageWeekday ?? 1);
  const [minCoverageWeekend, setMinCoverageWeekend] = useState(existing?.minCoverageWeekend ?? 1);
  const [requiredShiftType, setRequiredShiftType] = useState<ShiftType>(
    existing?.requiredShiftType ?? 'DAY'
  );
  const [overrideDay, setOverrideDay] = useState<string>(
    Object.keys(existing?.dayOverrides ?? {})[0] ?? ''
  );
  const [overrideCount, setOverrideCount] = useState<number>(
    overrideDay ? existing?.dayOverrides?.[overrideDay] ?? 2 : 2
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4">
      <div className="bg-surface border border-line rounded-md shadow-lg w-full max-w-md overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between bg-surface-subtle">
          <h3 className="text-sm font-semibold text-ink">
            Configure Process Rule · {brandName}
          </h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const dayOverrides: Record<string, number> = {};
            if (overrideDay !== '') {
              dayOverrides[overrideDay] = Number(overrideCount);
            }
            await onSubmit({
              id: existing?.id,
              brandId,
              processId,
              calendarMode,
              minCoverageWeekday: Number(minCoverageWeekday),
              minCoverageWeekend: Number(minCoverageWeekend),
              dayOverrides,
              requiredShiftType,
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
              className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface disabled:opacity-60"
            >
              {processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Operating Calendar
            </label>
            <select
              value={calendarMode}
              onChange={(e) => setCalendarMode(e.target.value as CalendarMode)}
              className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
            >
              {(Object.keys(CALENDAR_MODE_LABELS) as CalendarMode[]).map((m) => (
                <option key={m} value={m}>
                  {CALENDAR_MODE_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Min Weekday
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={minCoverageWeekday}
                onChange={(e) => setMinCoverageWeekday(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Min Weekend
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={minCoverageWeekend}
                onChange={(e) => setMinCoverageWeekend(Number(e.target.value))}
                className="w-full text-xs border border-line rounded px-2.5 py-1.5 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Shift</label>
              <select
                value={requiredShiftType}
                onChange={(e) => setRequiredShiftType(e.target.value as ShiftType)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
              >
                {(Object.keys(SHIFT_LABELS) as ShiftType[]).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Specific Day Override (Optional)
              </label>
              <select
                value={overrideDay}
                onChange={(e) => setOverrideDay(e.target.value)}
                className="w-full text-xs border border-line rounded px-2 py-1.5 bg-surface"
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
                  Override Min Staff
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={overrideCount}
                  onChange={(e) => setOverrideCount(Number(e.target.value))}
                  className="w-full text-xs border border-line rounded px-2.5 py-1.5 tabular-nums"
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
              disabled={busy}
              className="px-3 py-1.5 text-xs font-medium bg-accent text-white rounded hover:bg-accent-hover disabled:opacity-50"
            >
              {busy ? 'Saving...' : 'Save Rule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
