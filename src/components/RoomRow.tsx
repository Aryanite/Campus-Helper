import type { ApiResponseFreeRooms } from '@/lib/types';

type FreeRoom = ApiResponseFreeRooms['freeRooms'][number];
type BookedRoom = ApiResponseFreeRooms['occupiedRooms'][number];
export type RoomRowData = FreeRoom | BookedRoom;

export function RoomRow({ room, showStatus }: { room: RoomRowData; showStatus: boolean }) {
  const isBooked = 'details' in room;
  return (
    <li className="directory-row">
      {isBooked ? (
        <details>
          <summary className="room-line">
            <span className="room-name">{room.name}</span>
            <span className="room-state booked"><i aria-hidden="true" />Booked <span className="detail-toggle" aria-hidden="true" /></span>
          </summary>
          <ul className="bookings">
            {room.details.map((item) => (
              <li key={item.cardId}>
                <strong>{item.subject}</strong>
                <span>{[item.classes.join(', '), item.teachers.join(', ')].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <div className="room-line">
          <span className="room-name">{room.name}</span>
          {showStatus && <span className="room-state"><i aria-hidden="true" />Free</span>}
        </div>
      )}
    </li>
  );
}
