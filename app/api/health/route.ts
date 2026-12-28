import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ service: 'VITALS API', status: 'ok', database: 'ok' });
  } catch {
    return NextResponse.json({ service: 'VITALS API', status: 'degraded', database: 'unavailable' }, { status: 503 });
  }
}
