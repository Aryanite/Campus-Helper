import { NextRequest, NextResponse } from 'next/server';
import { fetchEduPageTimetable, parseEduPageLink, projectPublicTimetable } from '@/lib/edupage-fetch';
import { parseEduPageResponse } from '@/lib/edupage-parser';
import type { RawEduPageResponse } from '@/lib/types';

const ttl = 5 * 60_000;
type ImportResult = { link: string; fetchedAt: number; roomCoverage: boolean; raw: RawEduPageResponse };
const cache = new Map<string, ImportResult>();
const inProgress = new Map<string, Promise<ImportResult>>();

async function load(source: ReturnType<typeof parseEduPageLink>) {
  const original = await fetchEduPageTimetable(source.origin, source.edition, true, source.year);
  if (original.r.rights?.classes !== true) throw new Error('This school has not published its class timetable for guests.');
  const raw = projectPublicTimetable(original, new URL(source.origin).hostname);
  const fetchedAt = Date.now();
  const timetable = parseEduPageResponse(raw, false, fetchedAt);
  if (!timetable.days.length || !timetable.periods.length || !timetable.classSlots.size) {
    throw new Error('EduPage returned no usable classes with scheduled times.');
  }
  const data = { link: source.link, fetchedAt, roomCoverage: original.r.rights?.classrooms === true, raw };
  if (cache.size >= 24) cache.delete(cache.keys().next().value!);
  cache.set(source.link, data);
  return data;
}

export async function GET(request: NextRequest) {
  const link = request.nextUrl.searchParams.get('link') ?? '';
  let source: ReturnType<typeof parseEduPageLink>;
  try {
    if (link.length > 500) throw new Error('This EduPage link is too long.');
    source = parseEduPageLink(link);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }

  try {
    const cached = cache.get(source.link);
    if (cached && Date.now() - cached.fetchedAt < ttl) {
      return NextResponse.json(cached, { headers: { 'Cache-Control': 'no-store' } });
    }
    let pending = inProgress.get(source.link);
    if (!pending) {
      if (inProgress.size >= 8) {
        return NextResponse.json({ error: 'Timetable imports are busy. Please try again shortly.' }, { status: 503 });
      }
      pending = load(source).finally(() => inProgress.delete(source.link));
      inProgress.set(source.link, pending);
    }
    return NextResponse.json(await pending, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({
      error: 'Couldn’t load a public regular timetable from this link. Check that it opens without signing in, or try a PDF export.',
    }, { status: 422 });
  }
}
