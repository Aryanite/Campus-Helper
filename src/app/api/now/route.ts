import { NextRequest, NextResponse } from 'next/server';
import { getTimetableService } from '@/lib/timetable-service';
import { getCurrentAvailability } from '@/lib/availability-engine';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const timeParam = searchParams.get('time'); // Optional ISO or timestamp string

    const refDate = timeParam && /^-?\d+$/.test(timeParam) ? new Date(Number(timeParam))
      : timeParam ? new Date(timeParam) : new Date();
    if (Number.isNaN(refDate.getTime()) || (timeParam && !/^-?\d+$|(?:Z|[+-]\d{2}:\d{2})$/i.test(timeParam))) {
      return NextResponse.json({ error: 'Use epoch milliseconds or an ISO date and time with a timezone.' }, { status: 400 });
    }

    const timetable = await getTimetableService();
    const result = getCurrentAvailability(timetable, refDate);

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
