import { NextRequest, NextResponse } from 'next/server';
import { getTimetableService } from '@/lib/timetable-service';
import { getAvailability, serializeAvailability } from '@/lib/availability-engine';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const dayParam = searchParams.get('day');
    const periodParam = searchParams.get('period');
    const timetable = await getTimetableService();
    const day = dayParam === null ? timetable.days[0] : timetable.days.find((item) =>
      [String(item.index), item.name.toLowerCase(), item.short.toLowerCase()].includes(dayParam.trim().toLowerCase()),
    );
    const period = periodParam === null ? timetable.periods[0]
      : timetable.periods.find((item) => String(item.number) === periodParam.trim());
    if (!day || !period) {
      return NextResponse.json({ error: 'Unknown timetable day or period.' }, { status: 400 });
    }

    const availability = getAvailability(timetable, {
      dayIndex: day.index,
      periodNumber: period.number,
      searchQuery: searchParams.get('search') || undefined,
      buildingFilter: searchParams.get('building') || undefined,
    });
    return NextResponse.json(serializeAvailability(availability), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
