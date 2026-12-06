import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { generateAndSaveMonthlyRoster } from '@/lib/db/repository';
import { generateRosterSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = generateRosterSchema.parse(body);
    const result = await generateAndSaveMonthlyRoster(parsed);
    return okJson({ result });
  } catch (err) {
    return errorJson(err);
  }
}
