import { CAMPUS_TIME_ZONE, type getCampusSchedule } from '@/lib/campus-clock';
import { getClassAgenda } from '@/lib/class-agenda';
import type { ClassTimetableResult, Period } from '@/lib/types';

const campusDate = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

interface CampusCardProps {
  campus: ReturnType<typeof getCampusSchedule>;
  periods: Period[];
  now: number;
  timeZone?: string;
  sectionName?: string;
  schedule: ClassTimetableResult | null;
  incomplete: boolean;
  classError: boolean;
  onRetry: () => void;
  onOpenSetup: () => void;
  canSetUp: boolean;
}

export function CampusCard({ campus, periods, now, timeZone = CAMPUS_TIME_ZONE, sectionName, schedule,
  incomplete, classError, onRetry, onOpenSetup, canSetUp }: CampusCardProps) {
  const { clock, activePeriod, nextSlot, inPublishedRange } = campus;
  const zone = timeZone === CAMPUS_TIME_ZONE ? 'IST' : new Intl.DateTimeFormat('en-IN', { timeZone, timeZoneName: 'short' })
    .formatToParts(now).find(({ type }) => type === 'timeZoneName')?.value;
  const agenda = schedule ? getClassAgenda(schedule, campus) : null;
  const inClass = Boolean(agenda?.current.length);
  const lessons = agenda && (inClass ? agenda.current : agenda.next);

  const periodLabel = activePeriod ? `Period ${activePeriod.number}`
    : inPublishedRange ? 'Between periods' : 'Outside timetable dates';

  return (
    <section className="class-card" aria-label="Campus now">
      <div className="class-card-heading">
        <span>{inClass ? 'In class now' : lessons?.length ? `Up next · ${agenda?.nextOffset === 0 ? 'Today' : lessons[0].dayName}` : 'Campus now'}</span>
        {sectionName && <span>{sectionName}</span>}
      </div>
      {lessons?.length ? <>
        <ul className="class-card-lessons">{lessons.map((lesson) => <li key={lesson.cardId}>
          <h2>{lesson.subject.replace(/^\d{2}[A-Z]{2,}\d+[A-Z]?\s*[-–]\s*(?=\S)/, '')}</h2>
          <p><strong>{lesson.classrooms.join(', ') || 'Room not listed'}</strong><span>{lesson.startTime}–{lesson.endTime}</span></p>
          {(lessons.length > 1 || incomplete) && lesson.groups.length > 0 && <small>{lesson.groups.join(' / ')}</small>}
        </li>)}</ul>
        {activePeriod && !inClass && <small>No class this period</small>}
        {incomplete && <small>Includes groups you haven’t selected</small>}
      </> : <div className="class-card-empty">
        <h2>{!sectionName ? activePeriod ? `Period ${activePeriod.number} in progress` : periodLabel
          : classError ? 'Classes unavailable' : !agenda ? 'Loading your classes…' : 'No upcoming class'}</h2>
        {!sectionName && canSetUp && <button type="button" onClick={onOpenSetup} aria-haspopup="dialog">Set up my timetable</button>}
        {classError && <button type="button" onClick={onRetry}>Try again</button>}
      </div>}
      <div className="bell-clock">
        <span><time dateTime={clock.time}>{clock.time} {zone}</time> · {campusDate.format(clock.date)}</span>
        <span>{activePeriod ? `${sectionName ? periodLabel + ' · ' : ''}Ends at ${activePeriod.endTime}`
          : nextSlot ? `Next period ${nextSlot.offset ? nextSlot.day.name + ' ' : ''}at ${nextSlot.period.startTime}` : sectionName ? periodLabel : ''}</span>
      </div>
      {activePeriod && periods.length <= 12 && <div className="bell-strip" aria-hidden="true">
        {periods.map(({ number }) => <span key={number} data-current={number === activePeriod.number}>{number}</span>)}
      </div>}
    </section>
  );
}
