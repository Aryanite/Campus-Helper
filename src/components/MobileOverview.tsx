import { useState } from 'react';
import type { getCampusSchedule } from '@/lib/campus-clock';
import { suggestFreeRoom } from '@/lib/room-suggestion';
import type { ApiResponseFreeRooms, ClassScheduleItem } from '@/lib/types';

interface LiveRoomProps {
  availability: ApiResponseFreeRooms | null;
  currentClasses: ClassScheduleItem[];
  hasSection: boolean;
  loadingClass: boolean;
  classError: boolean;
  loadingRooms: boolean;
  roomError: boolean;
  savedSource: boolean;
  onChooseSection: () => void;
  onBrowseRooms: () => void;
  onRetryRooms: () => void;
}

export interface MobileOverviewProps {
  campus: ReturnType<typeof getCampusSchedule>;
  zone?: string;
  timeZone: string;
  liveRoom: LiveRoomProps | null;
  contextKey: string;
}

function LiveRoom({ availability, currentClasses, hasSection, loadingClass, classError, loadingRooms, roomError,
  savedSource, onChooseSection, onBrowseRooms, onRetryRooms }: LiveRoomProps) {
  const [selectedRoom, setSelectedRoom] = useState('');
  const references = new Map<string, Set<string>>();
  for (const { classrooms, groups } of currentClasses) {
    for (const room of classrooms) {
      if (!references.has(room)) references.set(room, new Set());
      for (const group of groups) references.get(room)?.add(group);
    }
  }

  const reference = references.size === 1 ? references.keys().next().value
    : references.has(selectedRoom) ? selectedRoom : undefined;
  const suggestion = availability ? suggestFreeRoom(availability.freeRooms, reference) : null;
  const nearby = suggestion?.relation === 'likely-same-floor' || suggestion?.relation === 'same-building';
  const location = suggestion && !['Campus / Other', 'General', 'Specialized Labs'].includes(suggestion.room.building)
    ? suggestion.room.building : '';
  const proximity = suggestion?.relation === 'likely-same-floor' ? 'Likely same floor'
    : suggestion?.relation === 'same-building' ? 'Same building' : '';

  return (
    <div className="mobile-room">
      {references.size > 1 && (
        <label className="mobile-room-picker">
          <span>Your class room</span>
          <select value={selectedRoom} onChange={(event) => setSelectedRoom(event.target.value)}>
            <option value="">Choose a room for this class</option>
            {[...references].map(([room, groups]) => (
              <option value={room} key={room}>{room}{groups.size ? ' · ' + [...groups].join(', ') : ''}</option>
            ))}
          </select>
        </label>
      )}
      <div className="mobile-room-result">
        <div role="status">
          <p className="mobile-status-label">{nearby ? 'Free room near ' + reference : 'Free this period'}</p>
          {loadingRooms ? <p className="mobile-room-detail">Checking scheduled bookings…</p>
            : roomError ? <p className="mobile-room-detail">Couldn’t load rooms for this period.</p>
            : suggestion ? (
              <>
                <p className="mobile-room-name">{suggestion.room.name}</p>
                {(proximity || location) && <p className="mobile-room-detail">{[proximity, location].filter(Boolean).join(' · ')}</p>}
                {suggestion.relation === 'another-building' && <p className="mobile-room-detail">No free rooms in the same building as {reference}.</p>}
              </>
            ) : <p className="mobile-room-detail">No rooms are listed as free this period.</p>}
        </div>
        {roomError ? <button className="mobile-room-action" type="button" onClick={onRetryRooms}>Try again</button>
          : <a className="mobile-room-action" href="#room-finder" onClick={onBrowseRooms}>
            {suggestion ? 'See free rooms' : 'Browse rooms'} <span aria-hidden="true">→</span>
          </a>}
      </div>
      {!hasSection && suggestion && (
        <button className="mobile-room-action mobile-room-section" type="button" onClick={onChooseSection}>Choose section for nearby rooms</button>
      )}
      {hasSection && loadingClass && <p className="mobile-room-detail">Checking your class location…</p>}
      {hasSection && !loadingClass && suggestion && classError && <p className="mobile-room-detail">Class schedule unavailable.</p>}
      {hasSection && !loadingClass && suggestion && !classError && currentClasses.length === 0 &&
        <p className="mobile-room-detail">No class scheduled for your section this period.</p>}
      {suggestion && currentClasses.length > 0 && (references.size === 0 || (reference && suggestion.relation === 'unknown')) &&
        <p className="mobile-room-detail">Class room location unavailable for a nearby suggestion.</p>}
      {savedSource && <p className="mobile-room-detail">From the saved timetable</p>}
    </div>
  );
}

export function MobileOverview({ campus, zone, timeZone, liveRoom, contextKey }: MobileOverviewProps) {
  const { clock, activePeriod, nextSlot, inPublishedRange } = campus;
  const status = inPublishedRange ? 'No period in progress' : 'Outside published timetable dates';
  return (
    <section className="mobile-overview" aria-labelledby="mobile-overview-title">
      <div className="mobile-overview-top">
        <p className="mobile-status-label"><span className={'signal' + (activePeriod ? ' is-active' : '')} aria-hidden="true" />
          {activePeriod ? 'Current period' : 'Campus timetable'}
        </p>
        <p className="mobile-overview-clock" title={timeZone}><time>{clock.time}</time>{zone && ' ' + zone}</p>
      </div>
      <div aria-live="polite">
        <h1 id="mobile-overview-title">{activePeriod ? 'Period ' + activePeriod.number : status}</h1>
        {activePeriod ? <p className="mobile-period-time">{activePeriod.startTime}–{activePeriod.endTime}</p>
          : nextSlot && <p className="mobile-period-time">Next · {nextSlot.offset ? nextSlot.day.name + ', ' : ''}{nextSlot.period.startTime}</p>}
      </div>
      {activePeriod && liveRoom && <LiveRoom key={contextKey} {...liveRoom} />}
    </section>
  );
}
