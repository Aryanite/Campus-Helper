import { CAMPUS_TIME_ZONE, type getCampusSchedule } from '@/lib/campus-clock';
import { getClassAgenda } from '@/lib/class-agenda';
import type { ClassTimetableResult, Period } from '@/lib/types';

const campusDate = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

interface MobileCampusCardProps {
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
  savedSource: boolean;
}

export function MobileCampusCard({ campus, periods, now, timeZone = CAMPUS_TIME_ZONE, sectionName, schedule,
  incomplete, classError, onRetry, onOpenSetup, canSetUp, savedSource }: MobileCampusCardProps) {
  const { clock, activePeriod, nextSlot, inPublishedRange } = campus;
  const zone = timeZone === CAMPUS_TIME_ZONE ? 'IST' : new Intl.DateTimeFormat('en-IN', { timeZone, timeZoneName: 'short' })
    .formatToParts(now).find(({ type }) => type === 'timeZoneName')?.value;
  const agenda = schedule ? getClassAgenda(schedule, campus) : null;
  const inClass = Boolean(agenda?.current.length);
  const lessons = agenda && (inClass ? agenda.current : agenda.next);

  return (
    <section className="mobile-campus-card" aria-label="Campus now">
      <div className="mobile-campus-clock">
        <time dateTime={clock.time}>{clock.time} <small>{zone}</small></time>
        <span>{campusDate.format(clock.date)}</span>
      </div>
      <div>
        <h2>{activePeriod ? `Period ${activePeriod.number} in progress`
          : inPublishedRange ? 'No period in progress' : 'Outside published timetable dates'}</h2>
        {activePeriod ? <p>Ends at {activePeriod.endTime}</p>
          : nextSlot && <p>Next period {nextSlot.offset ? `${nextSlot.day.name} at ` : 'at '}{nextSlot.period.startTime}</p>}
      </div>
      {activePeriod && periods.length <= 12 && <div className="mobile-period-track" aria-hidden="true">
        {periods.map(({ number }) => <span key={number} data-current={number === activePeriod.number}>{number}</span>)}
      </div>}
      <div className="mobile-campus-classes">
        {!sectionName ? <>
          <p>See your class and room here.</p>
          {canSetUp && <button type="button" onClick={onOpenSetup} aria-haspopup="dialog">Set up my timetable</button>}
        </> : classError ? <>
          <p>Couldn’t load classes for {sectionName}.</p>
          <button type="button" onClick={onRetry}>Try again</button>
        </> : !agenda ? <p role="status">Loading classes for {sectionName}…</p>
          : <>
            {activePeriod && !inClass && <p>No class scheduled for {sectionName} this period.</p>}
            {lessons?.length ? <>
              <h3>{inClass ? `In class now · ${sectionName}` : `Up next · ${agenda.nextOffset === 0 ? 'Today' : lessons[0].dayName}`}</h3>
              <ul>{lessons.map((lesson) => <li key={lesson.cardId}>
                <strong>{lesson.subject}</strong>
                <span>{lesson.classrooms.join(', ') || 'Room not listed'} · {lesson.startTime}–{lesson.endTime}</span>
                {lesson.groups.length > 0 && <small>{lesson.groups.join(' / ')}</small>}
              </li>)}</ul>
              {incomplete && <p>Includes classes for groups you haven’t selected.</p>}
            </> : <p>No upcoming class in the published timetable.</p>}
          </>}
      </div>
      {savedSource && <small className="mobile-campus-saved">From the saved timetable</small>}
    </section>
  );
}
