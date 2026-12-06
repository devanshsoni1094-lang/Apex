import { NextRequest, NextResponse } from 'next/server';
import { errorJson } from '@/lib/api-response';
import { loadWorkspaceSnapshot } from '@/lib/db/repository';
import { buildCoverageAndConflictsCsv, buildMonthlyRosterCsv } from '@/lib/engine/csv';
import { getCurrentMonthKey } from '@/lib/engine/date-utils';
import { monthKeySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const monthParam = request.nextUrl.searchParams.get('month');
    const typeParam = request.nextUrl.searchParams.get('type') || 'roster';
    const monthKey = monthParam ? monthKeySchema.parse(monthParam) : getCurrentMonthKey();

    const snapshot = await loadWorkspaceSnapshot(monthKey);
    if (!snapshot.dbHealth.connected) {
      return NextResponse.json(
        { ok: false, error: snapshot.dbHealth.error || 'Database not connected' },
        { status: 503 }
      );
    }

    const csv =
      typeParam === 'coverage'
        ? buildCoverageAndConflictsCsv({
            monthKey: snapshot.activeMonth,
            brands: snapshot.brands,
            coverageMatrix: snapshot.coverageMatrix,
            conflicts: snapshot.conflicts,
          })
        : buildMonthlyRosterCsv({
            monthKey: snapshot.activeMonth,
            employees: snapshot.employees,
            pods: snapshot.pods,
            entries: snapshot.rosterEntries,
          });

    const filename =
      typeParam === 'coverage'
        ? `apex-blast-coverage-${snapshot.activeMonth}.csv`
        : `apex-blast-roster-${snapshot.activeMonth}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return errorJson(err);
  }
}
