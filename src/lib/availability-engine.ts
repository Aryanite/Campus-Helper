import { getCampusSchedule } from './campus-clock';
import type { ParsedTimetable } from './edupage-parser';
import type {
  ApiResponseFreeRooms,
  AvailabilityResult,
  BootstrapData,
  ClassScheduleItem,
  ClassTimetableResult,
  CurrentStatusResult,
  Day,
  FreeRoom,
  OccupiedRoom,
  Period,
} from './types';

export interface AvailabilityOptions {
  dayIndex: number;
  periodNumber: number;
  searchQuery?: string;
  buildingFilter?: string;
}

export function getAvailability(timetable: ParsedTimetable, options: AvailabilityOptions): AvailabilityResult {
  const { dayIndex, periodNumber, searchQuery, buildingFilter } = options;
  const day = timetable.days.find((item) => item.index === dayIndex);
  const period = timetable.periods.find((item) => item.number === periodNumber);
  if (!day || !period) throw new RangeError('Unknown timetable day or period.');

  const freeRooms: FreeRoom[] = [];
  const occupiedRooms: OccupiedRoom[] = [];
  const query = searchQuery?.trim().toLowerCase() ?? '';
  const building = buildingFilter && buildingFilter !== 'all' ? buildingFilter.toLowerCase() : null;

  for (const room of timetable.classrooms) {
    if (query && !room.name.toLowerCase().includes(query)) continue;
    if (building && !room.buildingName?.toLowerCase().includes(building)) continue;

    const details = timetable.occupiedSlots.get(day.index + ':' + period.number + ':' + room.id);
    const listedRoom = { id: room.id, name: room.name, short: room.short, buildingName: room.buildingName || 'General' };
    if (details?.length) {
      occupiedRooms.push({ ...listedRoom, details });
    } else {
      freeRooms.push(listedRoom);
    }
  }
  return {
    day, period, freeRooms, occupiedRooms, metadata: timetable.metadata,
    totalClassrooms: freeRooms.length + occupiedRooms.length,
    freeCount: freeRooms.length,
    occupiedCount: occupiedRooms.length,
  };
}

export function serializeAvailability(availability: AvailabilityResult): ApiResponseFreeRooms {
  const { day, period, freeRooms, occupiedRooms, ...totals } = availability;
  return {
    ...totals,
    day: day.name,
    dayIndex: day.index,
    period: { number: period.number, name: period.name, start: period.startTime, end: period.endTime },
    freeRooms: freeRooms.map(({ buildingName, ...room }) => ({ ...room, building: buildingName })),
    occupiedRooms: occupiedRooms.map(({ buildingName, details, ...room }) => ({
      ...room,
      building: buildingName,
      details,
      class: details.map((item) => item.classes.join(', ')).filter(Boolean).join('; ') || 'General',
      subject: details.map((item) => item.subject).join('; '),
      subjectShort: details.map((item) => item.subjectShort).join('; '),
      teacher: details.map((item) => item.teachers.join(', ')).filter(Boolean).join('; ') || 'N/A',
      startPeriod: details[0]?.startPeriod,
      duration: details[0]?.duration,
    })),
  };
}

export function getCurrentPeriod(periods: Period[], days: Day[], refDate = new Date()) {
  const { clock, today, activePeriod } = getCampusSchedule(days, periods, refDate.getTime());
  return {
    day: today ?? null,
    period: activePeriod ?? null,
    currentTimeStr: clock.time,
    isOutsideSchedule: !activePeriod,
    message: activePeriod ? undefined : 'No active timetable period right now.',
  };
}

export function getCurrentAvailability(timetable: ParsedTimetable, refDate = new Date()): CurrentStatusResult {
  const { clock, today, activePeriod, nextSlot, inPublishedRange } = getCampusSchedule(
    timetable.days, timetable.periods, refDate.getTime(), timetable.metadata.validity, timetable.metadata.timeZone,
  );
  return {
    hasActivePeriod: Boolean(activePeriod),
    currentDay: today,
    currentPeriod: activePeriod,
    currentTimeString: clock.time,
    nextDay: nextSlot?.day,
    nextPeriod: nextSlot?.period,
    ...(today && activePeriod
      ? { availability: getAvailability(timetable, { dayIndex: today.index, periodNumber: activePeriod.number }) }
      : { message: inPublishedRange ? 'No active timetable period right now.' : 'Outside the published timetable dates.' }),
  };
}

export function getClassTimetable(timetable: ParsedTimetable, classId: string): ClassTimetableResult | null {
  const classInfo = timetable.classesById.get(classId);
  if (!classInfo) return null;

  const scheduleByDay: Record<number, ClassScheduleItem[]> = {};
  const periodByNumber = new Map(timetable.periods.map((period) => [period.number, period]));

  for (const day of timetable.days) {
    scheduleByDay[day.index] = timetable.periods.flatMap((period) => {
      const slots = timetable.classSlots.get([classId, day.index, period.number].join(':')) ?? [];
      return slots.map((slot) => ({
        cardId: slot.cardId,
        dayIndex: day.index,
        dayName: day.name,
        periodNumber: period.number,
        periodTime: period.startTime + ' - ' + period.endTime,
        subject: slot.subject,
        subjectShort: slot.subjectShort,
        classrooms: slot.classrooms,
        teachers: slot.teachers,
        groups: slot.groups,
        groupIds: slot.groupIds,
        duration: slot.duration,
        startPeriod: slot.startPeriod,
        endPeriod: slot.endPeriod,
        startTime: periodByNumber.get(slot.startPeriod)!.startTime,
        endTime: periodByNumber.get(slot.endPeriod)!.endTime,
      }));
    });
  }

  return { classInfo, scheduleByDay, allDays: timetable.days, allPeriods: timetable.periods,
    sectionGroups: timetable.sectionGroups.get(classId) ?? [] };
}

export function getBootstrapData(timetable: ParsedTimetable, batchId = '', now = Date.now()): BootstrapData {
  const { roomSlot } = getCampusSchedule(timetable.days, timetable.periods, now, timetable.metadata.validity, timetable.metadata.timeZone);
  const initialDayIndex = roomSlot.day.index;
  const initialPeriodNum = roomSlot.period.number;
  return {
    serverTime: now,
    days: timetable.days,
    periods: timetable.periods,
    classes: timetable.classes,
    metadata: timetable.metadata,
    diagnostics: timetable.diagnostics,
    currentStatus: getCurrentAvailability(timetable, new Date(now)),
    initialDayIndex,
    initialPeriodNum,
    initialAvailability: serializeAvailability(getAvailability(timetable, { dayIndex: initialDayIndex, periodNumber: initialPeriodNum })),
    initialBatchId: batchId,
    initialClassTimetable: batchId ? getClassTimetable(timetable, batchId) : null,
  };
}
