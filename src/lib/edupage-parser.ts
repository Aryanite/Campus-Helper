import {
  RawEduPageResponse,
  RawTable,
  Day,
  Period,
  Classroom,
  SchoolClass,
  Subject,
  Teacher,
  TimetableMetadata,
  OccupiedRoomDetail,
  ClassSlot,
  SectionGroup,
  TimetableDiagnostics,
} from './types';
import { CAMPUS_TIME_ZONE } from './campus-clock';

export interface ParsedTimetable {
  metadata: TimetableMetadata;
  days: Day[];
  periods: Period[];
  classrooms: Classroom[];
  classroomsById: Map<string, Classroom>;
  classes: SchoolClass[];
  classesById: Map<string, SchoolClass>;
  subjectsById: Map<string, Subject>;
  teachersById: Map<string, Teacher>;
  // Map key: `${dayIndex}:${periodNumber}:${classroomId}`
  occupiedSlots: Map<string, OccupiedRoomDetail[]>;
  // Map key: `${classId}:${dayIndex}:${periodNumber}`
  classSlots: Map<string, ClassSlot[]>;
  sectionGroups: Map<string, SectionGroup[]>;
  diagnostics: TimetableDiagnostics;
}

function getBuildingName(roomName: string): string {
  const trimmed = roomName.trim();
  if (/^(?:LAB )?EB\b/i.test(trimmed)) return 'Engineering Block (EB)';
  if (/^(?:LAB )?SVH\b/i.test(trimmed)) return 'SVH';
  if (trimmed.toLowerCase().includes('foundation')) return 'Foundation Block';
  if (trimmed.toLowerCase().includes('law')) return 'Law Block';
  if (trimmed.toLowerCase().includes('lab')) return 'Specialized Labs';
  return 'Campus / Other';
}

function normalizeTime(value: unknown): string {
  const match = /^(\d{1,2}):(\d{2})(?::00)?$/.exec(String(value ?? '').trim());
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function parseEduPageResponse(
  raw: RawEduPageResponse,
  isFallback = false,
  cacheTimestamp = Date.now()
): ParsedTimetable {
  const tablesMap = new Map<string, RawTable>();
  const tables = raw?.r?.dbiAccessorRes?.tables || [];
  for (const t of tables) {
    tablesMap.set(t.id, t);
  }

  // 1. Metadata
  const globalsRow = tablesMap.get('globals')?.data_rows?.[0] || {};
  const metadata: TimetableMetadata = {
    schoolName: globalsRow.settings?.m_strPrintHeaderText || 'School of Computer Science and Engineering',
    institution: globalsRow.reg_name || 'IILM University, Greater Noida',
    validity: globalsRow.settings?.m_strDateBellowTimeTable || '',
    year: globalsRow.edupage_year || 2026,
    lastUpdated: new Date(cacheTimestamp).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: CAMPUS_TIME_ZONE,
    }),
    fetchedAt: cacheTimestamp,
    isFallback,
  };

  // 2. Days
  const rawDays = tablesMap.get('days')?.data_rows || [];
  const days: Day[] = rawDays.map((d, index) => ({
    id: String(d.id),
    name: String(d.name),
    short: String(d.short || d.name.slice(0, 2)),
    index: /^\d$/.test(String(d.id)) ? Number(d.id) : index,
  })).sort((a, b) => a.index - b.index);

  // Fallback days if empty
  if (days.length === 0) {
    const fallbackDayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    fallbackDayNames.forEach((name, i) => {
      days.push({
        id: String(i),
        name,
        short: name.slice(0, 2),
        index: i,
      });
    });
  }

  // 3. Periods
  const rawPeriods = tablesMap.get('periods')?.data_rows || [];
  const periods: Period[] = rawPeriods
    .map((p) => ({
      id: String(p.id),
      period: String(p.period || p.id),
      number: Number(p.period ?? p.id),
      name: String(p.name || p.period || p.id),
      short: String(p.short || p.name || p.period),
      startTime: normalizeTime(p.starttime),
      endTime: normalizeTime(p.endtime),
    }))
    .filter((period) => Number.isInteger(period.number) && period.startTime && period.endTime > period.startTime)
    .sort((a, b) => a.number - b.number);

  const periodIndices = new Map(periods.map((period, index) => [period.number, index]));

  // 4. Classrooms
  const rawClassrooms = tablesMap.get('classrooms')?.data_rows || [];
  const classrooms: Classroom[] = rawClassrooms.map((c) => {
    const name = String(c.name || c.short || c.id);
    return {
      id: String(c.id),
      name,
      short: String(c.short || name),
      buildingId: c.buildingid ? String(c.buildingid) : undefined,
      buildingName: getBuildingName(name),
    };
  });
  // Sort classrooms logically by name
  classrooms.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  const classroomsById = new Map<string, Classroom>();
  for (const c of classrooms) {
    classroomsById.set(c.id, c);
  }

  // 5. Classes
  const rawClasses = tablesMap.get('classes')?.data_rows || [];
  const classes: SchoolClass[] = rawClasses.map((c) => ({
    id: String(c.id),
    name: String(c.name || c.short || c.id),
    short: String(c.short || c.name || c.id),
    teacherId: c.teacherid ? String(c.teacherid) : undefined,
  }));
  classes.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  const classesById = new Map<string, SchoolClass>();
  for (const c of classes) {
    classesById.set(c.id, c);
  }

  // 6. Subjects
  const rawSubjects = tablesMap.get('subjects')?.data_rows || [];
  const subjectsById = new Map<string, Subject>();
  for (const s of rawSubjects) {
    subjectsById.set(String(s.id), {
      id: String(s.id),
      name: String(s.name || s.short || s.id),
      short: String(s.short || s.name || s.id),
      color: s.color ? String(s.color) : undefined,
    });
  }

  // 7. Teachers
  const rawTeachers = tablesMap.get('teachers')?.data_rows || [];
  const teachersById = new Map<string, Teacher>();
  for (const t of rawTeachers) {
    const fullName = [t.nameprefix, t.name, t.namesuffix].filter(Boolean).join(' ').trim() || String(t.short || t.id);
    teachersById.set(String(t.id), {
      id: String(t.id),
      name: fullName,
      short: String(t.short || fullName),
    });
  }

  // 8. Lessons
  const rawLessons = tablesMap.get('lessons')?.data_rows || [];
  const rawGroups = tablesMap.get('groups')?.data_rows ?? [];
  const divisions = tablesMap.get('divisions')?.data_rows ?? [];
  const divisionByGroup = new Map<string, string>();
  const divisionGroups = new Map<string, string[]>();
  for (const division of divisions) {
    if (!Array.isArray(division.groupids)) continue;
    const ids = division.groupids.map(String);
    divisionGroups.set(String(division.id), ids);
    for (const id of ids) divisionByGroup.set(id, String(division.ascttdivision || division.id));
  }
  const groupsById = new Map(rawGroups.map((group) => [String(group.id), group]));
  const sectionGroups = new Map<string, SectionGroup[]>();
  for (const group of rawGroups) {
    if (group.entireclass || !group.classid || !group.name || /^(all|entire class)$/i.test(String(group.name).trim())) continue;
    const id = String(group.id);
    const division = String(group.ascttdivision || divisionByGroup.get(id) || group.divisionid || '');
    if (!division) continue;
    const sectionId = String(group.classid);
    const groups = sectionGroups.get(sectionId) ?? [];
    groups.push({ id, name: String(group.name).trim(), division });
    sectionGroups.set(sectionId, groups);
  }
  const lessonsById = new Map<string, any>();
  let multiPeriodLessonsCount = 0;
  for (const l of rawLessons) {
    lessonsById.set(String(l.id), l);
    if ((l.durationperiods || 1) > 1) {
      multiPeriodLessonsCount++;
    }
  }

  // 9. Cards and Placements
  const rawCards = tablesMap.get('cards')?.data_rows || [];
  const occupiedSlots = new Map<string, OccupiedRoomDetail[]>();
  const classSlots = new Map<string, ClassSlot[]>();

  let placedCardsCount = 0;
  let unplacedCardsCount = 0;
  let unresolvedClassroomIds = 0;
  let unresolvedSubjectIds = 0;
  let unresolvedClassIds = 0;
  let unresolvedTeacherIds = 0;
  let unresolvedPeriodIds = 0;

  for (const card of rawCards) {
    const periodStr = String(card.period ?? '').trim();
    const daysMask = card.days ? String(card.days).trim() : '';
    const roomIds: string[] = Array.isArray(card.classroomids)
      ? card.classroomids.map(String)
      : card.classroomids
      ? [String(card.classroomids)]
      : [];

    const placedDays = days.filter(({ index }) => daysMask[index] === '1');
    if (!periodStr || placedDays.length === 0) {
      unplacedCardsCount++;
      continue;
    }

    const startPeriodNum = Number(periodStr);
    const startIndex = periodIndices.get(startPeriodNum);
    if (startIndex === undefined) {
      unresolvedPeriodIds++;
      continue;
    }

    placedCardsCount++;

    const lesson = lessonsById.get(String(card.lessonid));
    const rawDuration = Number(lesson?.durationperiods);
    const duration = Number.isInteger(rawDuration) && rawDuration > 0 ? rawDuration : 1;
    const span = periods.slice(startIndex, startIndex + duration);

    // Resolve subject
    let subjectName = 'Scheduled activity';
    let subjectShort = 'Activity';
    if (lesson?.subjectid) {
      const subj = subjectsById.get(String(lesson.subjectid));
      if (subj) {
        subjectName = subj.name;
        subjectShort = subj.short;
      } else {
        unresolvedSubjectIds++;
        subjectName = String(lesson.subjectid);
      }
    }

    // Resolve classes
    const classNames: string[] = [];
    const classIdList: string[] = Array.isArray(lesson?.classids) ? lesson.classids.map(String) : [];
    for (const cid of classIdList) {
      const cl = classesById.get(cid);
      if (cl) {
        classNames.push(cl.name);
      } else {
        unresolvedClassIds++;
        classNames.push(cid);
      }
    }

    // Resolve teachers
    const teacherNames: string[] = [];
    const teacherIdList: string[] = Array.isArray(lesson?.teacherids) ? lesson.teacherids.map(String) : [];
    for (const tid of teacherIdList) {
      const t = teachersById.get(tid);
      if (t) {
        teacherNames.push(t.name);
      } else {
        unresolvedTeacherIds++;
        teacherNames.push(tid);
      }
    }

    const detail: OccupiedRoomDetail = {
      cardId: String(card.id), lessonId: String(card.lessonid), subject: subjectName, subjectShort,
      classes: classNames, teachers: teacherNames, startPeriod: startPeriodNum,
      duration: span.length, endPeriod: span[span.length - 1].number,
    };
    const rooms = [...new Set(roomIds)].flatMap((id) => {
      const room = classroomsById.get(id);
      if (!room) unresolvedClassroomIds++;
      return room ? [room] : [];
    });
    const classrooms = rooms.map((room) => room.name);
    const lessonGroups = Array.isArray(lesson?.groupids)
      ? lesson.groupids.map((id: unknown) => groupsById.get(String(id)))
      : [];
    const classDetails = [...new Set(classIdList)].map((id) => {
      const groupsForSection = lessonGroups.filter((group: Record<string, unknown> | undefined) => group && String(group.classid) === id);
      const classData = lesson?.classdata?.[id];
      const inferred = !groupsForSection.length && typeof classData?.groups === 'string'
        ? (divisionGroups.get(String(classData.divisionid)) ?? [])
          .filter((_, index) => classData.groups[index] === '1').map((groupId) => groupsById.get(groupId))
        : [];
      const specific = [...groupsForSection, ...inferred].flatMap((group) =>
        group && String(group.classid) === id && !group.entireclass && group.name ? [{ name: String(group.name).trim(), id: String(group.id) }] : [],
      );
      return {
        id,
        slot: { ...detail, classrooms, groups: [...new Set(specific.map((group) => group.name))],
          groupIds: [...new Set(specific.map((group) => group.id))] },
      };
    });

    for (const { index } of placedDays) {
      for (const { number } of span) {
        for (const room of rooms) {
          const key = `${index}:${number}:${room.id}`;
          if (!occupiedSlots.has(key)) occupiedSlots.set(key, []);
          occupiedSlots.get(key)!.push(detail);
        }
        for (const { id, slot } of classDetails) {
          const key = `${id}:${index}:${number}`;
          if (!classSlots.has(key)) classSlots.set(key, []);
          classSlots.get(key)!.push(slot);
        }
      }
    }
  }

  const diagnostics: TimetableDiagnostics = {
    totalTables: tables.length,
    daysCount: days.length,
    periodsCount: periods.length,
    classroomsCount: classrooms.length,
    classesCount: classes.length,
    subjectsCount: subjectsById.size,
    teachersCount: teachersById.size,
    lessonsCount: rawLessons.length,
    cardsCount: rawCards.length,
    placedCardsCount,
    unplacedCardsCount,
    multiPeriodLessonsCount,
    unresolvedClassroomIds,
    unresolvedSubjectIds,
    unresolvedClassIds,
    unresolvedTeacherIds,
    unresolvedPeriodIds,
    lastUpdated: metadata.lastUpdated,
    isFallback,
  };

  return {
    metadata,
    days,
    periods,
    classrooms,
    classroomsById,
    classes,
    classesById,
    subjectsById,
    teachersById,
    occupiedSlots,
    classSlots,
    sectionGroups,
    diagnostics,
  };
}
