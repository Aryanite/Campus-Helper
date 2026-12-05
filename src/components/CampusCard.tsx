import type { ReactNode } from 'react';
import type { getCampusSchedule } from '@/lib/campus-clock';
import { getClassAgenda } from '@/lib/class-agenda';
import type { ClassTimetableResult, Period } from '@/lib/types';

interface CampusCardProps {
  campus: ReturnType<typeof getCampusSchedule>;
  periods: Period[];
  sectionName?: string;
  schedule: ClassTimetableResult | null;
  incomplete: boolean;
  classError: boolean;
  onRetry: () => void;
  onOpenSetup: () => void;
  canSetUp: boolean;
}

function TimelineRow({ time, selected = false, children }: { time: string; selected?: boolean; children: ReactNode }) {
  return <li className="agenda-row" data-selected={selected}>
    <time className="agenda-time" dateTime={time}>{time}</time>
    <span className="agenda-axis" aria-hidden="true"><i /></span>
    <div className={selected ? 'agenda-entry' : 'agenda-neighbor'}>{children}</div>
  </li>;
}

export function CampusCard({ campus, periods, sectionName, schedule, incomplete, classError,
  onRetry, onOpenSetup, canSetUp }: CampusCardProps) {
  const { activePeriod, nextSlot } = campus;
  const agenda = schedule ? getClassAgenda(schedule, campus) : null;
  const lessons = agenda?.current ?? [];
  const ordered = [...periods].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const index = ordered.findIndex(({ number }) => number === activePeriod?.number);
  const previous = ordered[index - 1];
  const following = ordered[index + 1];
  const nextLessons = agenda?.next ?? [];
  const nextLabel = agenda?.nextOffset === 0 ? 'Today' : nextLessons[0]?.dayName;

  const currentEntry = <>
    {activePeriod && <p className="agenda-period">Period {activePeriod.number}<span className="sr-only"> in progress</span></p>}
    {lessons.length ? <ul className="agenda-lessons">{lessons.map((lesson) => <li key={lesson.cardId}>
      <h3>{lesson.subject.replace(/^\d{2}[A-Z]{2,}\d+[A-Z]?\s*[-–]\s*(?=\S)/, '')}</h3>
      <div className="agenda-details">
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>{lesson.classrooms.join(', ') || 'Room not listed'}</span>
        <span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/></svg>{lesson.startTime}–{lesson.endTime}</span>
      </div>
      {(lessons.length > 1 || incomplete) && lesson.groups.length > 0 && <small>{lesson.groups.join(' / ')}</small>}
    </li>)}</ul> : <>
      <h3>{classError ? 'Classes unavailable' : !sectionName ? 'Your class timetable'
        : !agenda ? 'Loading your classes…' : activePeriod ? 'No class this period'
        : campus.inPublishedRange ? 'No period in progress' : 'Outside published timetable dates'}</h3>
      {!sectionName && canSetUp && <button onClick={onOpenSetup} type="button" aria-haspopup="dialog">Choose your section</button>}
      {classError && <button onClick={onRetry} type="button">Try again</button>}
    </>}
    {activePeriod && (!lessons.length || lessons.some((lesson) => lesson.endTime !== activePeriod.endTime)) &&
      <small>Period ends at {activePeriod.endTime}</small>}
    {lessons.length > 0 && incomplete && <small>Includes groups you haven’t selected</small>}
  </>;

  return <section className="student-agenda" aria-labelledby="agenda-section-name">
    <h2 id="agenda-section-name">{sectionName || 'Campus timetable'}</h2>
    {activePeriod ? <ol className="agenda-track" aria-label="Campus period timeline">
      {previous && <TimelineRow time={previous.startTime}>Period {previous.number}</TimelineRow>}
      <TimelineRow time={activePeriod.startTime} selected>{currentEntry}</TimelineRow>
      {following && <TimelineRow time={following.startTime}>Period {following.number}</TimelineRow>}
    </ol> : <div className="agenda-entry agenda-off-hours">{currentEntry}
      {nextSlot && <small>Next period · {nextSlot.day.name} at {nextSlot.period.startTime}</small>}
    </div>}
    {!lessons.length && nextLessons.length > 0 && <div className="agenda-upcoming">
      <h3>Up next · {nextLabel}</h3>
      {nextLessons.map((lesson) => <p key={lesson.cardId}><strong>{lesson.subject}</strong><span>{lesson.startTime}–{lesson.endTime} · {lesson.classrooms.join(', ') || 'Room not listed'}</span></p>)}
      {incomplete && <small>Includes groups you haven’t selected</small>}
    </div>}
  </section>;
}
