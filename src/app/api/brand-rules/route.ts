import { NextRequest } from 'next/server';
import { errorJson, okJson } from '@/lib/api-response';
import { upsertBrandProcessRule } from '@/lib/db/repository';
import { upsertBrandRuleSchema } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = upsertBrandRuleSchema.parse(body);
    const rule = await upsertBrandProcessRule(parsed);
    return okJson({ rule });
  } catch (err) {
    return errorJson(err);
  }
}
