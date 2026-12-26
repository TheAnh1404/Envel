import { NextResponse } from 'next/server';

export function GET() {
  return NextResponse.json({
    status: 'HEALTHY',
    service: 'envel-web',
    timestamp: new Date().toISOString(),
  });
}
