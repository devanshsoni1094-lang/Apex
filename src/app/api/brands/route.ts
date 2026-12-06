import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { createBrand } from '@/lib/db/repository';
import { createBrandSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createBrandSchema.parse(body);
    const brand = await createBrand(parsed);
    return okJson({ brand }, 201);
  } catch (err) {
    return errorJson(err);
  }
}
