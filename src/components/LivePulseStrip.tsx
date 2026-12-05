import type { getCampusSchedule } from '@/lib/campus-clock';
import type { Period } from '@/lib/types';

interface LivePulseStripProps {
  campus: ReturnType<typeof getCampusSchedule>;
  periods: Period[];
}

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC',
});

export function LivePulseStrip({ campus, periods }: LivePulseStripProps) {
  const { clock, activePeriod, nextSlot, inPublishedRange } = campus;
  const status = activePeriod ? 'Period ' + activePeriod.number + ' in progress'
    : inPublishedRange ? 'No period in progress' : 'Outside published timetable dates';
  return (
    <section className="campus-board" aria-labelledby="page-title">
      <div className="board-message">
        <p className="board-kicker">IILM UNIVERSITY <span aria-hidden="true">/</span> GREATER NOIDA</p>
        <h1 id="page-title">Find a free room<span>.</span></h1>
        <p>Find space to study and see where your next class meets.</p>
      </div>
      <div className="campus-clock">
        <p className="clock-date">{dateFormat.format(clock.date)}</p>
        <div className="clock-value"><time>{clock.time}</time><span>IST</span></div>
        <p className="clock-status">
          <span className={activePeriod ? 'signal is-active' : 'signal'} aria-hidden="true" />
          {status}
        </p>
        <div className="bell-scale" aria-hidden="true">
          {periods.map((period) => (
            <span key={period.number} className={activePeriod?.number === period.number ? 'current' : ''}>{period.number}</span>
          ))}
        </div>
        <p className="clock-next">
          {activePeriod ? 'Ends at ' + activePeriod.endTime
            : nextSlot ? 'Next period ' + (nextSlot.offset === 0 ? 'at ' : nextSlot.day.name + ' at ') + nextSlot.period.startTime
            : 'Weekly timetable available below'}
        </p>
      </div>
    </section>
  );
}
