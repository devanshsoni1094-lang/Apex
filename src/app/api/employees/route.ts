import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { createEmployee } from '@/lib/db/repository';
import { createEmployeeSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createEmployeeSchema.parse(body);
    const employee = await createEmployee(parsed);
    return okJson({ employee }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
