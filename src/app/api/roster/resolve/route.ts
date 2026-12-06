import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { applyConflictResolution } from '@/lib/db/repository';
import { resolveConflictSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = resolveConflictSchema.parse(body);
    const result = await applyConflictResolution(parsed);
    return okJson({ result });
  } catch (err) {
    return errorJson(err);
  }
}
