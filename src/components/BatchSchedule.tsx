import { useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { getCampusSchedule } from '@/lib/campus-clock';
import { getClassAgenda, getDailyClasses } from '@/lib/class-agenda';
import type { ClassScheduleItem, ClassTimetableResult, Day, SchoolClass } from '@/lib/types';

interface BatchScheduleProps {
  campus: ReturnType<typeof getCampusSchedule>;
  days: Day[];
  classes: SchoolClass[];
  section?: SchoolClass;
  onSelect: (name: string) => void;
  schedule: ClassTimetableResult | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  savedSource: boolean;
  expandWeek?: boolean;
  sectionPickerRef: RefObject<HTMLButtonElement | null>;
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

export function BatchSchedule({ campus, days, classes, section, onSelect, schedule, loading, error, onRetry, savedSource, expandWeek,
  sectionPickerRef }: BatchScheduleProps) {
  const [query, setQuery] = useState('');
  const [weekDayIndex, setWeekDayIndex] = useState<number | null>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLowerCase().replace(/[\s-]/g, '');
  const matches = classes.filter(({ name, short }) =>
    [name, short].some((value) => value.toLowerCase().replace(/[\s-]/g, '').includes(normalizedQuery)),
  );
  const agenda = schedule ? getClassAgenda(schedule, campus) : null;
  const weeklyDay = days.find((day) => day.index === weekDayIndex) ?? campus.today ?? campus.roomSlot.day;
  const daily = schedule ? getDailyClasses(schedule, weeklyDay.index) : [];

  function openPicker() {
    setQuery('');
    picker.current?.showModal();
    search.current?.focus();
  }

  function choose(name: string) {
    onSelect(name);
    setWeekDayIndex(null);
    picker.current?.close();
    sectionPickerRef.current?.focus({ preventScroll: true });
  }

  return (
    <section className="timetable" id="my-timetable" aria-labelledby="my-timetable-title" tabIndex={-1}>
      <div className="section-head">
        <h2 id="my-timetable-title">My timetable</h2>
        {schedule && savedSource && <span className="room-source">Saved timetable</span>}
      </div>
      <button ref={sectionPickerRef} type="button" className="section-picker" onClick={openPicker} disabled={!classes.length} aria-haspopup="dialog">
        <span>{section?.name || 'Choose your section'}</span>
        <span className="chevron" aria-hidden="true" />
      </button>

      <div className="agenda" aria-busy={loading}>
        {!section && <p className="section-hint">Select your section to see your current and next class.</p>}
        {loading && <p role="status" className="section-hint">Loading {section?.name} timetable…</p>}
        {error && <div className="section-hint"><p>Couldn’t load your timetable.</p><button type="button" onClick={onRetry}>Try again</button></div>}
        {agenda && (!agenda.hasClasses ? <p className="section-hint">No classes are listed for this section.</p> : (
          <>
            {campus.activePeriod && (
              <div className="agenda-block">
                <h3>Now <span>· Period {campus.activePeriod.number}</span></h3>
                {agenda.current.length > 0 ? <ClassItems items={agenda.current} /> : <p>No class scheduled this period.</p>}
              </div>
            )}
            <div className="agenda-block">
              <h3>Up next{agenda.next.length > 0 && <span> · {agenda.nextOffset === 0 ? 'Today' : agenda.next[0].dayName}</span>}</h3>
              {agenda.next.length > 0 ? <ClassItems items={agenda.next} /> : <p>No upcoming class in the published timetable.</p>}
            </div>
          </>
        ))}
      </div>

      {agenda?.hasClasses && (
        <details className="weekly-schedule" open={expandWeek}>
          <summary>Weekly timetable <span className="detail-toggle" aria-hidden="true" /></summary>
          <div className="week-days" role="group" aria-label="Timetable day">
            {days.map((day) => (
              <button type="button" key={day.index} aria-pressed={weeklyDay.index === day.index}
                aria-label={day.name} onClick={() => setWeekDayIndex(day.index)}>{day.name.slice(0, 3)}</button>
            ))}
          </div>
          <h3 className="weekly-day-label">{weeklyDay.name}{weeklyDay.index === campus.today?.index && ' · Today'}</h3>
          {daily.length > 0 ? <ClassItems items={daily} currentPeriod={weeklyDay.index === campus.today?.index ? campus.activePeriod?.number : undefined} />
            : <p className="section-hint">No classes scheduled for {weeklyDay.name}.</p>}
        </details>
      )}

      <dialog ref={picker} className="picker-dialog" aria-labelledby="picker-title"
        onClick={(event) => { if (event.target === event.currentTarget) picker.current?.close(); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            picker.current?.close();
          }
        }}
      >
        <div className="dialog-inner">
          <div className="dialog-head">
            <h2 id="picker-title">Choose your section</h2>
            <button type="button" className="close-button" onClick={() => picker.current?.close()} aria-label="Close section picker">×</button>
          </div>
          <form className="picker-form" onSubmit={(event) => {
            event.preventDefault();
            const match = matches.find(({ name }) => name.toLowerCase().replace(/[\s-]/g, '') === normalizedQuery)
              ?? (matches.length === 1 ? matches[0] : undefined);
            if (match) choose(match.name);
          }}>
            <label className="room-search">
              <span className="sr-only">Search sections</span>
              <span className="search-icon" aria-hidden="true" />
              <input ref={search} type="search" value={query} onChange={(event) => {
                setQuery(event.target.value);
                const list = picker.current?.querySelector('.section-options');
                if (list) list.scrollTop = 0;
              }} placeholder="Search, e.g. 2CSE13" />
            </label>
          </form>
          {matches.length > 0 ? (
            <ul className="section-options">
              {matches.map(({ id, name }) => (
                <li key={id}><button type="button" onClick={() => choose(name)} aria-current={section?.id === id ? 'true' : undefined}>
                  {name}{section?.id === id && <span>Selected</span>}
                </button></li>
              ))}
            </ul>
          ) : <p className="section-hint" role="status">No sections match your search.</p>}
          {section && <button className="clear-section" type="button" onClick={() => choose('')}>Clear saved section</button>}
        </div>
      </dialog>
    </section>
  );
}
