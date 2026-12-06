import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { deleteHoliday } from '@/lib/db/repository';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteHoliday(id);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}
