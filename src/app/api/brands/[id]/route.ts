import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { updateBrand } from '@/lib/db/repository';
import { updateBrandSchema } from '@/lib/validation';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateBrandSchema.parse(body);
    await updateBrand(id, parsed);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}
