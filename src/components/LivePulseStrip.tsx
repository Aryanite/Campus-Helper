import { CAMPUS_TIME_ZONE, type getCampusSchedule } from '@/lib/campus-clock';
import type { Period } from '@/lib/types';
import { MobileOverview, type MobileOverviewProps } from '@/components/MobileOverview';

interface LivePulseStripProps {
  campus: ReturnType<typeof getCampusSchedule>;
  periods: Period[];
  institution?: string;
  timeZone?: string;
  hasRoomFinder: boolean;
  now: number;
  liveRoom: MobileOverviewProps['liveRoom'];
  contextKey: string;
}

const dateFormat = new Intl.DateTimeFormat('en-IN', {
  weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC',
});

export function LivePulseStrip({ campus, periods, institution, timeZone = CAMPUS_TIME_ZONE, hasRoomFinder, now,
  liveRoom, contextKey }: LivePulseStripProps) {
  const { clock, activePeriod, nextSlot, inPublishedRange } = campus;
  const status = activePeriod ? 'Period ' + activePeriod.number + ' in progress'
    : inPublishedRange ? 'No period in progress' : 'Outside published timetable dates';
  const zone = timeZone === CAMPUS_TIME_ZONE ? 'IST' : new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'short' })
    .formatToParts(now).find(({ type }) => type === 'timeZoneName')?.value;
  return (
    <>
      <MobileOverview campus={campus} zone={zone} timeZone={timeZone} liveRoom={liveRoom} contextKey={contextKey} />
      <section className="campus-board" aria-labelledby="page-title">
      <div className="board-message">
        <p className="board-kicker">{institution || <>IILM UNIVERSITY <span aria-hidden="true">/</span> GREATER NOIDA</>}</p>
        <h1 id="page-title">{hasRoomFinder ? 'Find a free room' : 'Find your next class'}<span>.</span></h1>
        <p>{hasRoomFinder ? 'Find space to study and see where your next class meets.' : 'See what’s on now and where your next class meets.'}</p>
      </div>
      <div className="campus-clock">
        <p className="clock-date">{dateFormat.format(clock.date)}</p>
        <div className="clock-value"><time>{clock.time}</time><span title={timeZone}>{zone}</span></div>
        <p className="clock-status">
          <span className={activePeriod ? 'signal is-active' : 'signal'} aria-hidden="true" />
          {status}
        </p>
        {periods.length <= 12 && <div className="bell-scale" aria-hidden="true">
          {periods.map((period) => (
            <span key={period.number} className={activePeriod?.number === period.number ? 'current' : ''}>{period.number}</span>
          ))}
        </div>}
        <p className="clock-next">
          {activePeriod ? 'Ends at ' + activePeriod.endTime
            : nextSlot ? 'Next period ' + (nextSlot.offset === 0 ? 'at ' : nextSlot.day.name + ' at ') + nextSlot.period.startTime
            : 'Weekly timetable available below'}
        </p>
      </div>
      </section>
    </>
  );
}
