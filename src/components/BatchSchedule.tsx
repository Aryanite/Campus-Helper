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
    <ul className="week-lessons">
      {items.map((item) => {
        const current = currentPeriod !== undefined && currentPeriod >= item.startPeriod && currentPeriod <= item.endPeriod;
        return <li key={item.cardId} data-current={current}>
          <span className="week-lesson-time">
            <time>{item.startTime}</time>
            <span className="sr-only"> to </span>
            <time>{item.endTime}</time>
          </span>
          <div className="week-lesson-body">
            {current && <span className="week-lesson-state">In progress</span>}
            <strong className="week-lesson-subject">{item.subject}</strong>
            <span className="week-lesson-room">{item.classrooms.join(', ') || 'Room not listed'}</span>
            {item.groups.length > 0 && <span className="week-lesson-detail">{item.groups.join(' / ')}</span>}
            {item.teachers.length > 0 && <span className="week-lesson-detail">{item.teachers.join(', ')}</span>}
          </div>
        </li>;
      })}
    </ul>
  );
}

function TimetableGlance({ campus, schedule }: {
  campus: BatchScheduleProps['campus']; schedule: ClassTimetableResult;
}) {
  const { current, next, nextOffset, hasClasses } = getClassAgenda(schedule, campus);
  if (!hasClasses) return null;

  return (
    <aside className="timetable-glance" aria-label="Current and next classes">
      {(campus.activePeriod || !campus.inPublishedRange) && <div className="glance-block">
        <h2>Now</h2>
        {current.length ? <ClassItems items={current} /> : <p>
          {campus.inPublishedRange ? 'No class this period.' : 'Outside published timetable dates.'}
        </p>}
      </div>}
      <div className="glance-block">
        <h2>Up next{next.length > 0 && <span> · {nextOffset === 0 ? 'Today' : next[0].dayName}</span>}</h2>
        {next.length ? <ClassItems items={next} /> : <p>No upcoming class in the published timetable.</p>}
      </div>
    </aside>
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
        {section && <button type="button" className="quiet-button" onClick={onOpenSetup} aria-haspopup="dialog">Edit preferences</button>}
      </div>
      {!section && <div className="timetable-welcome">
        <h2>{classes.length ? 'See your classes' : 'No sections available'}</h2>
        <p>{classes.length ? 'Choose your section to see your subjects, rooms and class times.'
          : 'This timetable has no sections to choose from.'}</p>
        {classes.length > 0 && <button type="button" className="source-apply" onClick={onOpenSetup} aria-haspopup="dialog">Set up my timetable</button>}
        {!classes.length && <button type="button" className="quiet-button" onClick={onOpenSource} aria-haspopup="dialog">Choose timetable source</button>}
      </div>}
      {loading && <p role="status" className="timetable-message">Loading {section?.name} timetable…</p>}
      {error && <div className="timetable-message"><p role="alert">Couldn’t load your timetable.</p>
        <button className="quiet-button" type="button" onClick={onRetry}>Try again</button></div>}
      {schedule && (
        <>
        {incomplete && <p className="glance-note">Includes classes for groups you haven’t selected.</p>}
        <div className="timetable-columns">
          <section className="timetable-week" aria-labelledby="weekly-day">
            <div className="week-days" role="group" aria-label="Timetable day">
              {days.map((day) => (
                <button type="button" key={day.index} aria-pressed={weeklyDay.index === day.index}
                  aria-label={day.name} onClick={() => setWeekDayIndex(day.index)}>{day.name.slice(0, 3)}</button>
              ))}
            </div>
            <h2 className="weekly-day-label" id="weekly-day">{weeklyDay.name}{weeklyDay.index === campus.today?.index && <span>Today</span>}</h2>
            <p className="sr-only" role="status">{weeklyDay.name}, {daily.length} {daily.length === 1 ? 'class' : 'classes'} listed.</p>
            {daily.length > 0 ? <ClassItems items={daily} currentPeriod={weeklyDay.index === campus.today?.index ? campus.activePeriod?.number : undefined} />
              : <p className="timetable-message">No classes scheduled for {weeklyDay.name}.</p>}
          </section>
          <TimetableGlance campus={campus} schedule={schedule} />
        </div>
        </>
      )}
    </section>
  );
}
