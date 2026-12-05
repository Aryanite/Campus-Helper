import type { Day, Period } from './types';

export const CAMPUS_TIME_ZONE = 'Asia/Kolkata';
const DAY_MS = 86_400_000;
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const formatters = new Map<string, Intl.DateTimeFormat>();

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return Boolean(timeZone);
  } catch {
    return false;
  }
}

export function getCampusDate(now: number, timeZone = CAMPUS_TIME_ZONE) {
  let clockFormat = formatters.get(timeZone);
  if (!clockFormat) {
    clockFormat = new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, clockFormat);
  }
  const parts = Object.fromEntries(clockFormat.formatToParts(now).map(({ type, value }) => [type, value]));
  const date = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  const weekday = (new Date(date).getUTCDay() + 6) % 7;
  return { date, weekday, dayName: WEEKDAYS[weekday], time: `${parts.hour}:${parts.minute}` };
}

function getValidityRange(validity: string) {
  const dates = [...validity.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)].map(([, day, month, year]) => {
    const date = Date.UTC(Number(year), Number(month) - 1, Number(day));
    const parsed = new Date(date);
    return parsed.getUTCDate() === Number(day) && parsed.getUTCMonth() + 1 === Number(month) ? date : NaN;
  });
  return dates.length === 2 && dates[0] <= dates[1] ? dates : [-Infinity, Infinity];
}

export function getCampusSchedule(days: Day[], periods: Period[], now: number, validity = '', timeZone = CAMPUS_TIME_ZONE) {
  const clock = getCampusDate(now, timeZone);
  const today = days.find((day) => day.index === clock.weekday);
  const [firstDate, lastDate] = getValidityRange(validity);
  const inPublishedRange = clock.date >= firstDate && clock.date <= lastDate;
  const byTime = [...periods].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const activePeriod = inPublishedRange && today
    ? byTime.find((period) => clock.time >= period.startTime && clock.time < period.endTime)
    : undefined;

  const upcomingDays = Array.from({ length: 8 }, (_, offset) => ({
    date: clock.date + offset * DAY_MS,
    day: days.find((day) => day.index === (clock.weekday + offset) % 7),
  })).flatMap(({ date, day }, offset) => day && date >= firstDate && date <= lastDate ? [{ day, offset }] : []);

  let nextSlot: { day: Day; period: Period; offset: number } | undefined;
  for (const { day, offset } of upcomingDays) {
    const period = byTime.find((candidate) => offset > 0 || candidate.startTime > clock.time);
    if (period) {
      nextSlot = { day, period, offset };
      break;
    }
  }

  const roomSlot = today && activePeriod ? { day: today, period: activePeriod } : nextSlot ?? { day: today ?? days[0], period: byTime[0] };
  return { clock, today, activePeriod, nextSlot, roomSlot, upcomingDays, inPublishedRange };
}
