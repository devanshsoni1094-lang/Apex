import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DatabaseNotConfiguredError } from './db/client';

export function okJson<T>(data: T, status: number = 200) {
  return NextResponse.json({ ok: true, ...data }, { status });
}

export function errorJson(error: unknown, fallbackStatus: number = 500) {
  if (error instanceof ZodError) {
    const details = error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
    return NextResponse.json({ ok: false, error: `Validation error — ${details}` }, { status: 400 });
  }
  if (error instanceof DatabaseNotConfiguredError) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 503 });
  }
  const message = error instanceof Error ? error.message : 'Unexpected server error';
  const status = message.toLowerCase().includes('not found') ? 404 : fallbackStatus;
  return NextResponse.json({ ok: false, error: message }, { status });
}
