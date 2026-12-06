import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { deleteAvailability } from '@/lib/db/repository';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteAvailability(id);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}
