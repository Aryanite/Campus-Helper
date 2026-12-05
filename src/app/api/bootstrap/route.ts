import { NextRequest, NextResponse } from 'next/server';
import { getTimetableService } from '@/lib/timetable-service';
import { getBootstrapData } from '@/lib/availability-engine';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const timetable = await getTimetableService();
    const requested = req.nextUrl.searchParams.get('batchId');
    const batch = (requested && timetable.classesById.get(requested))
      || timetable.classes.find((item) => item.name === '2CSE13')
      || timetable.classes[0];
    return NextResponse.json(getBootstrapData(timetable, requested === '' ? '' : batch?.id), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
