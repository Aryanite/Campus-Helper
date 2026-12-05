import { useState } from 'react';
import { suggestFreeRoom } from '@/lib/room-suggestion';
import type { ApiResponseFreeRooms, ClassScheduleItem } from '@/lib/types';

export function NearbyRoom({ availability, currentClasses }: {
  availability: ApiResponseFreeRooms;
  currentClasses: ClassScheduleItem[];
}) {
  const [chosenRoom, setChosenRoom] = useState('');
  const references = new Map<string, Set<string>>();
  for (const { classrooms, groups } of currentClasses) {
    for (const room of classrooms) {
      const labels = references.get(room) ?? new Set<string>();
      groups.forEach((group) => labels.add(group));
      references.set(room, labels);
    }
  }
  if (!references.size || !availability.freeRooms.length) return null;

  const room = references.size === 1 ? references.keys().next().value : references.has(chosenRoom) ? chosenRoom : undefined;
  const suggestion = room ? suggestFreeRoom(availability.freeRooms, room) : null;
  const nearby = suggestion?.relation === 'likely-same-floor' || suggestion?.relation === 'same-building';
  if (references.size === 1 && suggestion?.relation === 'unknown') return null;

  return (
    <div className="nearby-room">
      <svg className="nearby-pin" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" fillRule="evenodd" d="M12 1.5a8.25 8.25 0 0 0-8.25 8.25c0 5 5.5 10.7 8.25 13 2.75-2.3 8.25-8 8.25-13A8.25 8.25 0 0 0 12 1.5Zm0 4.75a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z" />
      </svg>
      <div className="nearby-content">
        {references.size > 1 && <label>
          <span>Find a room near your class</span>
          <select value={chosenRoom} onChange={(event) => setChosenRoom(event.target.value)}>
            <option value="">Choose your classroom</option>
            {[...references].map(([name, groups]) => <option key={name} value={name}>
              {name}{groups.size > 0 && ' · ' + [...groups].join(', ')}
            </option>)}
          </select>
        </label>}
        {room && <div role="status">
          {nearby && suggestion ? <><h3>Nearby free room</h3><p className="nearby-result"><strong>{suggestion.room.name}</strong>
            <span>{suggestion.relation === 'likely-same-floor' ? 'Likely same floor' : 'Same building'}<span className="sr-only"> as {room}</span></span></p></>
            : <p>{suggestion?.relation === 'another-building' ? 'No free rooms in the same building as ' + room + '.'
              : 'Room locations are unavailable for a nearby suggestion.'}</p>}
        </div>}
      </div>
    </div>
  );
}
