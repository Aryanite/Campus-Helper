import { useState } from 'react';
import type { getCampusSchedule } from '@/lib/campus-clock';
import { getClassAgenda, getDailyClasses } from '@/lib/class-agenda';
import type { ClassScheduleItem, ClassTimetableResult, Day, SchoolClass } from '@/lib/types';

interface BatchScheduleProps {
  campus: ReturnType<typeof getCampusSchedule>;
  days: Day[];
  classes: SchoolClass[];
  section?: SchoolClass;
  onOpenSetup: () => void;
  schedule: ClassTimetableResult | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  savedSource: boolean;
  incomplete: boolean;
  onOpenSource: () => void;
}

function ClassItems({ items, currentPeriod }: { items: ClassScheduleItem[]; currentPeriod?: number }) {
  return (
    <ul className="lesson-list">
      {items.map((item) => (
        <li key={item.cardId}>
          <div className="lesson-time">
            <span>{item.startTime}–{item.endTime}</span>
            {currentPeriod !== undefined && currentPeriod >= item.startPeriod && currentPeriod <= item.endPeriod && (
              <span className="lesson-current">In progress</span>
            )}
          </div>
          <strong className="lesson-subject">{item.subject}</strong>
          {item.groups.length > 0 && <span className="lesson-group">{item.groups.join(' / ')}</span>}
          <span className="lesson-room">{item.classrooms.join(', ') || 'Room not listed'}</span>
          {item.teachers.length > 0 && <span className="lesson-teachers">{item.teachers.join(', ')}</span>}
        </li>
      ))}
    </ul>
  );
}

export function TimetableGlance({ campus, schedule, incomplete }: {
  campus: BatchScheduleProps['campus']; schedule: ClassTimetableResult; incomplete: boolean;
}) {
  const { current, next, nextOffset, hasClasses } = getClassAgenda(schedule, campus);
  if (!hasClasses) return <p className="companion-hint">No classes are listed for this section.</p>;

  return (
    <div className="timetable-glance">
      {(campus.activePeriod || !campus.inPublishedRange) && <div className="glance-block">
        <h3>Now</h3>
        {current.length ? <ClassItems items={current} /> : <p>
          {campus.inPublishedRange ? 'No class this period.' : 'Outside published timetable dates.'}
        </p>}
      </div>}
      <div className="glance-block">
        <h3>Up next{next.length > 0 && <span> · {nextOffset === 0 ? 'Today' : next[0].dayName}</span>}</h3>
        {next.length ? <ClassItems items={next} /> : <p>No upcoming class in the published timetable.</p>}
      </div>
      {incomplete && <p className="glance-note">Includes classes for groups you haven’t selected.</p>}
    </div>
  );
}

export function BatchSchedule({ campus, days, classes, section, onOpenSetup, schedule, loading, error, onRetry, savedSource,
  incomplete, onOpenSource }: BatchScheduleProps) {
  const [weekDayIndex, setWeekDayIndex] = useState<number | null>(null);
  const weeklyDay = days.find((day) => day.index === weekDayIndex) ?? campus.today ?? campus.roomSlot.day;
  const daily = schedule ? getDailyClasses(schedule, weeklyDay.index) : [];

  return (
    <section className="timetable-view" id="my-timetable" aria-labelledby="my-timetable-title" tabIndex={-1}>
      <div className="timetable-title">
        <div>
          <h1 id="my-timetable-title">My timetable</h1>
          {section && <p>{section.name}{savedSource && ' · Saved timetable'}</p>}
        </div>
        {section && <button type="button" className="quiet-button" onClick={onOpenSetup} aria-haspopup="dialog">Edit setup</button>}
      </div>
      {!section && <div className="timetable-welcome">
        <h2>{classes.length ? 'See your classes' : 'No sections available'}</h2>
        <p>{classes.length ? 'Choose your section to see your class times and rooms. You can add any electives or groups your section has.'
          : 'This timetable has no sections to choose from.'}</p>
        {classes.length > 0 && <button type="button" className="source-apply" onClick={onOpenSetup} aria-haspopup="dialog">Set up my timetable</button>}
        <button type="button" className="quiet-button" onClick={onOpenSource} aria-haspopup="dialog">Use another timetable</button>
      </div>}
      {loading && <p role="status" className="timetable-message">Loading {section?.name} timetable…</p>}
      {error && <div className="timetable-message"><p role="alert">Couldn’t load your timetable.</p>
        <button className="quiet-button" type="button" onClick={onRetry}>Try again</button></div>}
      {schedule && (
        <>
        <button type="button" className="quiet-button weekly-jump" onClick={() => {
          const week = document.getElementById('weekly-title');
          week?.focus({ preventScroll: true });
          week?.scrollIntoView({ block: 'start' });
        }}>Choose a day <span aria-hidden="true">↓</span></button>
        <div className="timetable-columns">
          <TimetableGlance campus={campus} schedule={schedule} incomplete={incomplete} />
          <section className="timetable-week" aria-labelledby="weekly-title">
            <h2 id="weekly-title" tabIndex={-1}>Weekly timetable</h2>
            <div className="week-days" role="group" aria-label="Timetable day">
              {days.map((day) => (
                <button type="button" key={day.index} aria-pressed={weeklyDay.index === day.index}
                  aria-label={day.name} onClick={() => setWeekDayIndex(day.index)}>{day.name.slice(0, 3)}</button>
              ))}
            </div>
            <h3 className="weekly-day-label">{weeklyDay.name}{weeklyDay.index === campus.today?.index && ' · Today'}</h3>
            <p className="sr-only" role="status">{weeklyDay.name}, {daily.length} {daily.length === 1 ? 'class' : 'classes'} listed.</p>
            {daily.length > 0 ? <ClassItems items={daily} currentPeriod={weeklyDay.index === campus.today?.index ? campus.activePeriod?.number : undefined} />
              : <p className="timetable-message">No classes scheduled for {weeklyDay.name}.</p>}
          </section>
        </div>
        </>
      )}
    </section>
  );
}
