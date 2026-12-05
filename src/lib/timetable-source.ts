import type { RawEduPageResponse } from './types';

export type ImportedTimetable = {
  kind: 'edupage' | 'pdf';
  timeZone: string;
  link?: string;
  roomCoverage: boolean;
  fetchedAt: number;
  raw: RawEduPageResponse;
  reviewText?: string;
};

export const SOURCE_STORAGE_KEY = 'freeperiod_timetable';

export async function connectEduPage(link: string, timeZone: string, signal?: AbortSignal): Promise<ImportedTimetable> {
  const response = await fetch('/api/import-edupage?link=' + encodeURIComponent(link), { cache: 'no-store', signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Couldn’t connect to this EduPage timetable.');
  return { ...result, kind: 'edupage', timeZone, roomCoverage: Boolean(result.roomCoverage) };
}
