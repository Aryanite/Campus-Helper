import type { RawEduPageResponse } from './types';

const maxResponseBytes = 8 * 1024 * 1024;
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36';

export function isTimetableResponse(value: unknown): value is RawEduPageResponse {
  const tables = (value as RawEduPageResponse | null)?.r?.dbiAccessorRes?.tables;
  return Array.isArray(tables) && ['periods', 'days', 'classrooms', 'classes', 'lessons', 'cards'].every((id) =>
    tables.some((table) => table?.id === id && Array.isArray(table.data_rows)
      && ((id !== 'periods' && id !== 'days') || table.data_rows.length > 0)),
  );
}

async function readJson(response: Response) {
  if (!response.ok || !response.body) throw new Error('EduPage did not return timetable data.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxResponseBytes) throw new Error('This timetable exceeds the import size limit.');
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function parseEduPageLink(input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('Paste the full public EduPage link, including https://.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
    !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.edupage\.org$/i.test(url.hostname)) {
    throw new Error('Use a public HTTPS link on your school’s edupage.org domain.');
  }
  const edition = url.searchParams.get('num') || undefined;
  const year = url.searchParams.get('year') || undefined;
  if ((edition && !/^\d{1,8}$/.test(edition)) || (year && !/^20\d\d$/.test(year))) {
    throw new Error('This EduPage link contains an invalid timetable number or year.');
  }
  const link = new URL('/timetable/', url.origin);
  if (edition) link.searchParams.set('num', edition);
  if (year) link.searchParams.set('year', year);
  return { origin: url.origin, edition, year: year ? Number(year) : undefined, link: link.href };
}

export async function fetchEduPageTimetable(
  origin: string, edition?: string, publicOnly = false, schoolYear?: number,
): Promise<RawEduPageResponse> {
  const timetableUrl = origin + '/timetable/';
  const signal = AbortSignal.timeout(15_000);
  const page = await fetch(timetableUrl, {
    headers: { 'User-Agent': userAgent, Accept: 'text/html' }, signal, redirect: 'error', cache: 'no-store',
  });
  if (!page.ok) throw new Error('Couldn’t reach the public EduPage timetable.');
  const cookies = page.headers.getSetCookie?.() ?? [page.headers.get('set-cookie')].filter(Boolean) as string[];
  const cookie = cookies.map((value) => value.split(';')[0]).join('; ');
  await page.body?.cancel();

  async function rpc(module: string, method: string, value: string | number) {
    const response = await fetch(timetableUrl + 'server/' + module + '.js?__func=' + method, {
      method: 'POST', signal, redirect: 'error', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'User-Agent': userAgent, Referer: timetableUrl },
      body: JSON.stringify({ __args: [null, value], __gsh: '00000000' }),
    });
    return readJson(response);
  }

  if (publicOnly) {
    const year = schoolYear ?? new Date().getUTCFullYear();
    let selected: string | undefined;
    for (const candidateYear of schoolYear ? [year] : [year, year - 1]) {
      const viewer = await rpc('ttviewer', 'getTTViewerData', candidateYear);
      const regular = viewer?.r?.regular;
      const choices = Array.isArray(regular?.timetables) ? regular.timetables : [];
      const requested = edition ?? String(regular?.default_num ?? '');
      if (/^\d{1,8}$/.test(requested) && choices.some((choice: { tt_num?: string | number; hidden?: boolean }) =>
        String(choice?.tt_num) === requested && !choice.hidden)) {
        selected = requested;
        break;
      }
    }
    if (!selected) throw new Error('No matching public regular timetable was found. Try the link to a published edition.');
    edition = selected;
  }

  if (!edition) throw new Error('This timetable has no published edition.');
  const raw: unknown = await rpc('regulartt', 'regularttGetData', edition);
  if (!isTimetableResponse(raw)) throw new Error('This EduPage timetable is unavailable to guests.');
  return raw;
}

const timetableColumns: Record<string, string[]> = {
  days: ['id', 'name', 'short'],
  periods: ['id', 'period', 'name', 'short', 'starttime', 'endtime'],
  classrooms: ['id', 'name', 'short', 'buildingid'],
  classes: ['id', 'name', 'short'],
  subjects: ['id', 'name', 'short', 'color'],
  teachers: ['id', 'name', 'short', 'nameprefix', 'namesuffix'],
  groups: ['id', 'name', 'classid', 'entireclass', 'ascttdivision', 'divisionid'],
  lessons: ['id', 'classids', 'subjectid', 'teacherids', 'groupids', 'durationperiods'],
  cards: ['id', 'lessonid', 'classroomids', 'period', 'days'],
};

export function projectPublicTimetable(raw: RawEduPageResponse, fallbackName: string): RawEduPageResponse {
  const tables = raw.r.dbiAccessorRes.tables;
  const globals = tables.find((table) => table.id === 'globals')?.data_rows?.[0];
  const rows = (id: string) => tables.find((table) => table.id === id)?.data_rows ?? [];
  const roomsArePublic = raw.r.rights?.classrooms === true;
  const fullNamesArePublic = raw.r.rights?.teachers === true && globals?.settings?.m_bShowTeacherFullNameInMainView === true;
  const lessons = rows('lessons').filter((row) => roomsArePublic || row.classids?.length);
  const lessonIds = new Set(lessons.map((lesson) => String(lesson.id)));
  const cards = rows('cards').filter((card) => lessonIds.has(String(card.lessonid)));
  const usedRoomIds = new Set(cards.flatMap((card) => card.classroomids ?? []).map(String));
  const classrooms = rows('classrooms').filter((room) => roomsArePublic || usedRoomIds.has(String(room.id)));
  const teachers = rows('teachers').filter((teacher) => fullNamesArePublic || teacher.short)
    .map((teacher) => fullNamesArePublic ? teacher : { id: teacher.id, name: teacher.short, short: teacher.short });
  const visibleTeachers = new Set(teachers.map((teacher) => String(teacher.id)));
  const publicRows: Record<string, ReturnType<typeof rows>> = {
    cards, classrooms, teachers,
    lessons: lessons.map((lesson) => ({ ...lesson, teacherids: Array.isArray(lesson.teacherids)
      ? lesson.teacherids.filter((id: string) => visibleTeachers.has(String(id))) : [] })),
  };
  return {
    r: { dbiAccessorRes: { type: 'timetable', tables: [
      {
        id: 'globals', data_rows: [{ reg_name: globals?.reg_name || fallbackName, settings: {
          m_strDateBellowTimeTable: globals?.settings?.m_strDateBellowTimeTable,
        } }],
      },
      ...tables.filter((table) => Object.hasOwn(timetableColumns, table.id)).map((table) => ({
        id: table.id,
        data_rows: (publicRows[table.id] ?? table.data_rows).map((row) => Object.fromEntries(timetableColumns[table.id]
          .filter((column) => Object.hasOwn(row, column)).map((column) => [column, row[column]]))),
      })),
    ] } },
  };
}
