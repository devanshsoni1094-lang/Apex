import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { upsertAssignment } from '@/lib/db/repository';
import { upsertAssignmentSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = upsertAssignmentSchema.parse(body);
    const assignment = await upsertAssignment(parsed);
    return okJson({ assignment }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
