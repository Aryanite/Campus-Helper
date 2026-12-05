import type { ApiResponseFreeRooms, Day, Period } from '@/lib/types';
import { RoomRow, type RoomRowData } from '@/components/RoomRow';

interface FilterBarProps {
  days: Day[];
  periods: Period[];
  day: Day;
  period: Period;
  onSelect: (day: number, period: number) => void;
  following: boolean;
  onFollow: () => void;
  viewingCurrent: boolean;
  followLabel: string;
  availability: ApiResponseFreeRooms | null;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  savedSource: boolean;
  refreshFailed: boolean;
  sourceLabel: string;
  filters: RoomFilters;
  onChangeFilters: (filters: RoomFilters) => void;
}

export type RoomFilters = { search: string; building: string; mode: 'free' | 'all' };
export const DEFAULT_ROOM_FILTERS: RoomFilters = { search: '', building: '', mode: 'free' };

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const buildingOrder = ['Engineering Block (EB)', 'Foundation Block', 'Law Block', 'SVH', 'Specialized Labs', 'Campus / Other'];

function normalize(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

export function FilterBar({
  days, periods, day, period, onSelect, following, onFollow, viewingCurrent, followLabel,
  availability, loading, error, onRetry, savedSource, refreshFailed, sourceLabel, filters, onChangeFilters,
}: FilterBarProps) {
  const { search, building, mode } = filters;
  const query = normalize(search);
  const records: RoomRowData[] = availability ? [...availability.freeRooms, ...availability.occupiedRooms] : [];
  const buildings = Array.from(new Set(records.map((room) => room.building))).sort((a, b) =>
    buildingOrder.indexOf(a) - buildingOrder.indexOf(b) || byName.compare(a, b),
  );
  const matches = records.filter((room) => {
    if (building && room.building !== building) return false;
    const terms = [room.name, room.short, room.building];
    if (mode === 'all' && 'details' in room) terms.push(room.subject, room.class, room.teacher);
    return terms.some((term) => normalize(term).includes(query));
  });
  const grouped = new Map<string, RoomRowData[]>();
  for (const room of matches.sort((a, b) => byName.compare(a.name, b.name))) {
    if (mode === 'free' && 'details' in room) continue;
    const group = grouped.get(room.building) ?? [];
    group.push(room);
    grouped.set(room.building, group);
  }
  const resultCount = Array.from(grouped.values()).reduce((count, group) => count + group.length, 0);
  const source = refreshFailed ? 'Timetable update unavailable' : savedSource ? 'Saved ' + sourceLabel : sourceLabel;

  return (
    <section id="room-finder" className="room-finder" aria-labelledby="rooms-title" tabIndex={-1}>
      <div className="section-head">
        <h2 id="rooms-title">Room finder</h2>
        <button className="follow-button" type="button" aria-pressed={following} onClick={onFollow}>
          <span className="target-icon" aria-hidden="true" />{followLabel}
        </button>
      </div>

      <div className="slot-controls">
        <label>Day
          <select value={day.index} onChange={(event) => onSelect(Number(event.target.value), period.number)}>
            {days.map((option) => <option key={option.index} value={option.index}>{option.name}</option>)}
          </select>
        </label>
        <label>Period
          <select value={period.number} onChange={(event) => onSelect(day.index, Number(event.target.value))}>
            {periods.map((item) => <option key={item.number} value={item.number}>P{item.number} · {item.startTime}–{item.endTime}</option>)}
          </select>
        </label>
      </div>

      <div className="room-toolbar">
        <div className="room-modes" role="group" aria-label="Room availability filter">
          <button type="button" aria-pressed={mode === 'free'} onClick={() => onChangeFilters({ ...filters, mode: 'free' })}>Free only</button>
          <button type="button" aria-pressed={mode === 'all'} onClick={() => onChangeFilters({ ...filters, mode: 'all' })}>All rooms</button>
        </div>
        <label className="building-control">
          <span className="sr-only">Building</span>
          <select value={building} onChange={(event) => onChangeFilters({ ...filters, building: event.target.value })} disabled={!buildings.length}>
            <option value="">All buildings</option>
            {building && !buildings.includes(building) && <option value={building}>{building}</option>}
            {buildings.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="room-search">
          <span className="sr-only">Search rooms</span>
          <span className="search-icon" aria-hidden="true" />
          <input type="search" value={search} onChange={(event) => onChangeFilters({ ...filters, search: event.target.value })}
            placeholder={mode === 'free' ? 'Search room or building' : 'Room, subject or teacher'} />
        </label>
      </div>

      <div className="result-heading">
        <div>
          <p role="status" className="room-count">
            {loading ? 'Loading rooms…' : error ? 'Rooms unavailable' :
              <><strong>{resultCount}</strong> {mode === 'free' ? 'free ' : ''}{resultCount === 1 ? 'room' : 'rooms'}</>}
          </p>
          <p className="result-slot">{viewingCurrent ? 'Current period' : day.name + ' · Period ' + period.number} <span>·</span> {period.startTime}–{period.endTime}</p>
        </div>
        <p className="room-source" title="Availability is based on scheduled bookings.">{source}</p>
      </div>

      <div className="room-results" aria-busy={loading}>
        {error ? <div className="empty-state"><p>Room availability couldn’t be loaded.</p><button type="button" onClick={onRetry}>Try again</button></div> :
          !loading && (resultCount > 0 ? buildings.map((name) => {
            const rooms = grouped.get(name);
            return rooms && (
              <div className="building-group" key={name}>
                <h3>{name}</h3>
                <ul className="directory-grid">{rooms.map((room) => <RoomRow room={room} key={room.id} />)}</ul>
              </div>
            );
          }) : (
            <div className="empty-state">
              <p>{mode === 'free' && matches.length ? 'No free rooms match these filters.' : search || building ? 'No rooms match these filters.' : 'No rooms are listed for this slot.'}</p>
              {mode === 'free' && matches.length > 0 && <button type="button" onClick={() => onChangeFilters({ ...filters, mode: 'all' })}>Show all rooms</button>}
              {(search || building) && <button type="button" onClick={() => onChangeFilters({ ...filters, search: '', building: '' })}>Clear filters</button>}
            </div>
          ))}
      </div>
      <p className="availability-note">Free means no class is listed for that room in this timetable. Room access can vary.</p>
    </section>
  );
}
