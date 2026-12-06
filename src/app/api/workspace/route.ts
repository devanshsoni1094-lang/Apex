import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { loadWorkspaceSnapshot } from '@/lib/db/repository';
import { monthKeySchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const monthParam = request.nextUrl.searchParams.get('month');
    const monthKey = monthParam ? monthKeySchema.parse(monthParam) : undefined;
    const snapshot = await loadWorkspaceSnapshot(monthKey);
    return okJson({ snapshot });
  } catch (err) {
    return errorJson(err);
  }
}
