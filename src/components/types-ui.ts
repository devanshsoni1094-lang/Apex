import type {
  AvailabilityType,
  CalendarMode,
  ConflictSeverity,
  RosterDayStatus,
  ShiftType,
  WeeklyOffPattern,
} from '@/lib/types';

export const STATUS_SHORT: Record<RosterDayStatus, string> = {
  WORKING: 'W',
  WEEKLY_OFF: 'Off',
  PUBLIC_HOLIDAY: 'Hol',
  PLANNED_LEAVE: 'Lv',
  COMP_OFF: 'CO',
  UNAVAILABLE: 'Away',
};

export const STATUS_LABELS: Record<RosterDayStatus, string> = {
  WORKING: 'Working',
  WEEKLY_OFF: 'Weekly Off',
  PUBLIC_HOLIDAY: 'Public Holiday',
  PLANNED_LEAVE: 'Planned Leave',
  COMP_OFF: 'Comp-Off',
  UNAVAILABLE: 'Unavailable',
};

export const STATUS_CELL_CLASS: Record<RosterDayStatus, string> = {
  WORKING: 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100',
  WEEKLY_OFF: 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200',
  PUBLIC_HOLIDAY: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100',
  PLANNED_LEAVE: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100',
  COMP_OFF: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
  UNAVAILABLE: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100',
};

export const CALENDAR_MODE_LABELS: Record<CalendarMode, string> = {
  '365_DAYS': 'Every Day (365 Days)',
  DAILY_EXCEPT_HOLIDAYS: 'Daily (Except Holidays)',
  SUNDAYS_AND_HOLIDAYS_OFF: 'Mon–Sat (Sundays & Holidays Off)',
  WEEKDAYS_ONLY: 'Mon–Fri (Weekdays Only)',
};

export const CALENDAR_MODE_SHORT: Record<CalendarMode, string> = {
  '365_DAYS': '365 Days',
  DAILY_EXCEPT_HOLIDAYS: 'Daily ex. Holidays',
  SUNDAYS_AND_HOLIDAYS_OFF: 'Mon–Sat',
  WEEKDAYS_ONLY: 'Mon–Fri',
};

export const WEEKLY_OFF_PATTERN_LABELS: Record<WeeklyOffPattern, string> = {
  '1_DAY_OFF': '1 Day Off / Week',
  '2_DAYS_OFF': '2 Days Off / Week',
  ALTERNATE_SAT_SUN: 'Alt Saturday + Sunday Off',
};

export const SHIFT_LABELS: Record<ShiftType, string> = {
  DAY: 'Day Shift',
  AFTERNOON: 'Afternoon Shift',
  NIGHT: 'Night Shift',
  GENERAL: 'Flexible Shift',
};

export const AVAILABILITY_TYPE_LABELS: Record<AvailabilityType, string> = {
  PLANNED_LEAVE: 'Planned Leave',
  COMP_OFF: 'Comp-Off',
  UNAVAILABLE: 'Sick / Unavailable',
  EMERGENCY_LEAVE: 'Emergency Leave',
  AVAILABLE_OVERRIDE: 'Mark Available',
};

export const SEVERITY_LABELS: Record<ConflictSeverity, string> = {
  CRITICAL: 'Coverage Gap',
  WARNING: 'Warning',
  INFO: 'Schedule Note',
};

export const SEVERITY_BADGE_CLASS: Record<ConflictSeverity, string> = {
  CRITICAL: 'bg-red-50 text-red-800 border-red-200',
  WARNING: 'bg-amber-50 text-amber-800 border-amber-200',
  INFO: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const DAY_OPTIONS = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];
