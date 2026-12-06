import { NextRequest, NextResponse } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { publishRosterRun } from '@/lib/db/repository';
import { publishRosterSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = publishRosterSchema.parse(body);
    const result = await publishRosterRun(parsed);
    if (!result.published) {
      return NextResponse.json(
        { ok: false, error: result.message, criticalCount: result.criticalCount },
        { status: 409 }
      );
    }
    return okJson({ result });
  } catch (err) {
    return errorJson(err);
  }
}
