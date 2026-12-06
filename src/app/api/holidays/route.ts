import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { createHoliday } from '@/lib/db/repository';
import { createHolidaySchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createHolidaySchema.parse(body);
    const holiday = await createHoliday(parsed);
    return okJson({ holiday }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
