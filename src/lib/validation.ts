import { z } from 'zod';

export const shiftTypeSchema = z.enum(['DAY', 'AFTERNOON', 'NIGHT', 'GENERAL']);
export const weeklyOffPatternSchema = z.enum(['1_DAY_OFF', '2_DAYS_OFF', 'ALTERNATE_SAT_SUN']);
export const calendarModeSchema = z.enum([
  '365_DAYS',
  'DAILY_EXCEPT_HOLIDAYS',
  'SUNDAYS_AND_HOLIDAYS_OFF',
  'WEEKDAYS_ONLY',
]);
export const allocationRoleSchema = z.enum(['PRIMARY', 'SHARED', 'BACKUP']);
export const availabilityTypeSchema = z.enum([
  'PLANNED_LEAVE',
  'COMP_OFF',
  'UNAVAILABLE',
  'EMERGENCY_LEAVE',
  'AVAILABLE_OVERRIDE',
]);
export const availabilityStatusSchema = z.enum(['APPROVED', 'PENDING', 'REJECTED']);
export const rosterDayStatusSchema = z.enum([
  'WORKING',
  'WEEKLY_OFF',
  'PUBLIC_HOLIDAY',
  'PLANNED_LEAVE',
  'COMP_OFF',
  'UNAVAILABLE',
]);

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
export const monthKeySchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected YYYY-MM month');

export const createEmployeeSchema = z.object({
  employeeCode: z.string().min(2).max(20),
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  roleTitle: z.string().min(2).max(100),
  isPodLead: z.boolean().default(false),
  podId: z.string().min(1),
  shiftType: shiftTypeSchema.default('DAY'),
  preferredWeeklyOffDay: z.number().int().min(0).max(6).nullable().default(0),
  secondaryWeeklyOffDay: z.number().int().min(0).max(6).nullable().default(null),
  weeklyOffPattern: weeklyOffPatternSchema.default('1_DAY_OFF'),
  maxWeeklyHours: z.number().int().min(8).max(84).default(48),
  maxConcurrentBrands: z.number().int().min(1).max(10).default(3),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  skills: z.array(z.string().min(1)).default(['CS']),
  notes: z.string().max(500).default(''),
});

export const updateEmployeeSchema = createEmployeeSchema.partial();

export const createPodSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(100),
  leadEmployeeId: z.string().nullable().default(null),
  description: z.string().max(400).default(''),
});

export const updatePodSchema = createPodSchema.partial();

export const createProcessSchema = z.object({
  code: z.string().min(2).max(16),
  name: z.string().min(2).max(100),
  description: z.string().max(400).default(''),
  defaultShiftType: shiftTypeSchema.default('DAY'),
});

export const createBrandSchema = z.object({
  code: z.string().min(2).max(12),
  name: z.string().min(2).max(120),
  category: z.string().min(2).max(80).default('D2C Retail'),
  podId: z.string().min(1),
  tier: z.enum(['ENTERPRISE', 'GROWTH', 'CORE']).default('CORE'),
  defaultCalendarType: calendarModeSchema.default('SUNDAYS_AND_HOLIDAYS_OFF'),
  status: z.enum(['ACTIVE', 'PAUSED']).default('ACTIVE'),
  notes: z.string().max(500).default(''),
  initialRules: z
    .array(
      z.object({
        processId: z.string().min(1),
        calendarMode: calendarModeSchema,
        minCoverageWeekday: z.number().int().min(0).max(20).default(1),
        minCoverageWeekend: z.number().int().min(0).max(20).default(1),
        requiredShiftType: shiftTypeSchema.default('DAY'),
      })
    )
    .optional(),
});

export const updateBrandSchema = createBrandSchema.omit({ initialRules: true }).partial();

export const upsertBrandRuleSchema = z.object({
  id: z.string().optional(),
  brandId: z.string().min(1),
  processId: z.string().min(1),
  calendarMode: calendarModeSchema,
  minCoverageWeekday: z.number().int().min(0).max(30),
  minCoverageWeekend: z.number().int().min(0).max(30),
  dayOverrides: z.record(z.string(), z.number().int().min(0).max(30)).default({}),
  requiredShiftType: shiftTypeSchema.default('DAY'),
  isActive: z.boolean().default(true),
});

export const upsertAssignmentSchema = z.object({
  employeeId: z.string().min(1),
  brandId: z.string().min(1),
  processId: z.string().min(1),
  allocationRole: allocationRoleSchema.default('PRIMARY'),
  allocationPct: z.number().int().min(1).max(100).default(100),
  effectiveFrom: isoDateSchema.nullable().default(null),
  effectiveTo: isoDateSchema.nullable().default(null),
});

export const createHolidaySchema = z.object({
  holidayDate: isoDateSchema,
  name: z.string().min(2).max(120),
  scope: z.enum(['NATIONAL', 'REGIONAL']).default('NATIONAL'),
  appliesTo365: z.boolean().default(false),
});

export const createAvailabilitySchema = z
  .object({
    employeeId: z.string().min(1),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    entryType: availabilityTypeSchema,
    status: availabilityStatusSchema.default('APPROVED'),
    reason: z.string().max(400).default(''),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

export const generateRosterSchema = z.object({
  monthKey: monthKeySchema,
  preserveManualOverrides: z.boolean().default(false),
});

export const updateRosterCellSchema = z.object({
  monthKey: monthKeySchema,
  employeeId: z.string().min(1),
  workDate: isoDateSchema,
  status: rosterDayStatusSchema,
  shiftType: shiftTypeSchema.optional(),
  coveredDuties: z
    .array(
      z.object({
        brandId: z.string().min(1),
        brandCode: z.string().min(1),
        brandName: z.string().min(1),
        processId: z.string().min(1),
        processCode: z.string().min(1),
        processName: z.string().min(1),
        allocationRole: allocationRoleSchema,
      })
    )
    .optional(),
  overrideNote: z.string().max(300).nullable().optional(),
});

export const resolveConflictSchema = z.object({
  monthKey: monthKeySchema,
  workDate: isoDateSchema,
  targetEmployeeId: z.string().min(1),
  brandId: z.string().min(1),
  processId: z.string().min(1),
  strategy: z.string().min(1),
  addPermanentBackupAssignment: z.boolean().default(false),
});

export const publishRosterSchema = z.object({
  monthKey: monthKeySchema,
  force: z.boolean().default(false),
});
