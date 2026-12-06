import { NextResponse } from 'next/server';
import { ensureDatabaseInitialized } from '@/lib/db/init';

export const dynamic = 'force-dynamic';

export async function GET() {
  const health = await ensureDatabaseInitialized();
  return NextResponse.json(
    {
      ok: health.connected,
      ...health,
      timestamp: new Date().toISOString(),
    },
    { status: health.connected ? 200 : 503 }
  );
}
