import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      mode: 'standalone',
      persistence: 'browser-local-storage',
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
