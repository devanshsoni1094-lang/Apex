import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { updatePod } from '@/lib/db/repository';
import { updatePodSchema } from '@/lib/validation';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updatePodSchema.parse(body);
    await updatePod(id, parsed);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}
