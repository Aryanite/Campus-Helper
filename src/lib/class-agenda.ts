import type { ClassScheduleItem, ClassTimetableResult } from './types';
import type { getCampusSchedule } from './campus-clock';

export function getDailyClasses(schedule: ClassTimetableResult, dayIndex: number) {
  return (schedule.scheduleByDay[dayIndex] ?? [])
    .filter((item) => item.periodNumber === item.startPeriod)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function getCurrentClasses(timetable: ClassTimetableResult, campus: ReturnType<typeof getCampusSchedule>) {
  return campus.today && campus.activePeriod
    ? (timetable.scheduleByDay[campus.today.index] ?? []).filter((item) => item.periodNumber === campus.activePeriod?.number)
    : [];
}

export function getClassAgenda(timetable: ClassTimetableResult, campus: ReturnType<typeof getCampusSchedule>) {
  const current = getCurrentClasses(timetable, campus);

  let next: ClassScheduleItem[] = [];
  let nextOffset = 0;
  for (const { day, offset } of campus.upcomingDays) {
    const candidates = getDailyClasses(timetable, day.index);
    const first = candidates.find((item) => offset > 0 || item.startTime > campus.clock.time);
    if (first) {
      next = candidates.filter((item) => item.startTime === first.startTime);
      nextOffset = offset;
      break;
    }
  }
  return { current, next, nextOffset, hasClasses: Object.values(timetable.scheduleByDay).some((items) => items.length > 0) };
}
