import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { createProcess } from '@/lib/db/repository';
import { createProcessSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createProcessSchema.parse(body);
    const process = await createProcess(parsed);
    return okJson({ process }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
