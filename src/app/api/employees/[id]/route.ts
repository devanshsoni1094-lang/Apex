import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { deleteEmployee, updateEmployee } from '@/lib/db/repository';
import { updateEmployeeSchema } from '@/lib/validation';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateEmployeeSchema.parse(body);
    await updateEmployee(id, parsed);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await deleteEmployee(id);
    return okJson({ id });
  } catch (err) {
    return errorJson(err);
  }
}
