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
        {nearby && suggestion ? <p><span className="nearby-label">Nearby free room</span><strong>{suggestion.room.name}</strong>
          <small>{suggestion.relation === 'likely-same-floor' ? 'Likely same floor' : 'Same building'} as {room}</small></p>
          : <p>{suggestion?.relation === 'another-building' ? 'No free rooms in the same building as ' + room + '.'
            : 'Room locations are unavailable for a nearby suggestion.'}</p>}
      </div>}
    </div>
  );
}
