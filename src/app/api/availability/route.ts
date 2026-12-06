import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { addAvailabilityAndEvaluateImpact } from '@/lib/db/repository';
import { createAvailabilitySchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createAvailabilitySchema.parse(body);
    const impact = await addAvailabilityAndEvaluateImpact(parsed);
    return okJson({ impact }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
