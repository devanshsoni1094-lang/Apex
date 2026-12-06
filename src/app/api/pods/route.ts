import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { createPod } from '@/lib/db/repository';
import { createPodSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createPodSchema.parse(body);
    const pod = await createPod(parsed);
    return okJson({ pod }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
