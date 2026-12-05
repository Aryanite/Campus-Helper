import { useRef, useState } from 'react';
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
  upcoming?: boolean;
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
  days, periods, day, period, onSelect, following, onFollow, viewingCurrent, followLabel, upcoming,
  availability, loading, error, onRetry, savedSource, refreshFailed, sourceLabel, filters, onChangeFilters,
}: FilterBarProps) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const resultsLabel = useRef<HTMLParagraphElement>(null);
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
  const slot = `${day.name} · Period ${period.number} · ${period.startTime}–${period.endTime}`;
  const source = refreshFailed ? 'Timetable update unavailable' : savedSource ? 'Saved ' + sourceLabel : sourceLabel;
  const scope = following ? (viewingCurrent ? 'Now' : upcoming ? 'Next slot' : 'Timetable preview') : 'Selected slot';
  const returnLabel = followLabel === 'Now' ? 'Back to now' : followLabel === 'Next slot' ? 'Show next slot' : 'Reset time';

  return (
    <section className="room-finder" aria-labelledby="rooms-title">
      <div className="finder-heading">
        <div className="finder-title-line">
          <h1 id="rooms-title" tabIndex={-1}>Find a room</h1>
          <p role="status" className="finder-count" ref={resultsLabel} tabIndex={-1}>
            {loading ? 'Loading rooms…' : error ? 'Rooms unavailable' :
              <>{resultCount} {mode === 'free' ? 'free ' : ''}{resultCount === 1 ? 'room' : 'rooms'}</>}
          </p>
        </div>

        {(!following || !viewingCurrent) && <div className="finder-time">
          <p className="finder-scope">
            <strong data-live={following && viewingCurrent}>{scope}</strong>
            <span>Period {period.number} · {day.name} · {period.startTime}–{period.endTime}</span>
          </p>
          {!following && <button className="finder-return" type="button" onClick={() => {
            onFollow();
            requestAnimationFrame(() => document.getElementById('rooms-title')?.focus({ preventScroll: true }));
          }}>{returnLabel}</button>}
        </div>}
      </div>

      <div className="finder-controls">
        <div className="finder-start">
          <div className="finder-search">
            <label className="sr-only" htmlFor="room-search">Search rooms</label>
            <svg className="finder-search-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" />
            </svg>
            <input ref={searchInput} id="room-search" type="search" value={search} onChange={(event) => onChangeFilters({ ...filters, search: event.target.value })}
              placeholder={mode === 'free' ? 'Room or building' : 'Room, subject or teacher'} />
            {search && <button type="button" aria-label="Clear room search" onClick={() => {
              onChangeFilters({ ...filters, search: '' });
              searchInput.current?.focus();
            }}><span aria-hidden="true">×</span></button>}
          </div>
          <button className="finder-options-trigger" type="button" aria-expanded={optionsOpen} aria-controls="finder-options" onClick={() => setOptionsOpen(!optionsOpen)}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M3 7h9m5 0h4M3 17h3m5 0h10" /><circle cx="14.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" />
            </svg>
            Filters
          </button>
        </div>
        <fieldset id="finder-options" className="finder-options" data-open={optionsOpen}>
          <legend className="sr-only">Room filters</legend>
          <div className="finder-modes" role="group" aria-label="Room availability">
            <button type="button" aria-pressed={mode === 'free'} onClick={() => onChangeFilters({ ...filters, mode: 'free' })}>Free only</button>
            <button type="button" aria-pressed={mode === 'all'} onClick={() => onChangeFilters({ ...filters, mode: 'all' })}>All rooms</button>
          </div>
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
          <label>Building
            <select value={building} onChange={(event) => onChangeFilters({ ...filters, building: event.target.value })} disabled={!building && !buildings.length}>
              <option value="">All buildings</option>
              {building && !buildings.includes(building) && <option value={building}>{building}</option>}
              {buildings.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
        </fieldset>
      </div>

      {building && (loading || !resultCount) && <p className="finder-result-building">{building}</p>}
      {(savedSource || refreshFailed) && <p className="finder-source-warning">{source}</p>}

      <div className="room-results" aria-busy={loading}>
        {error ? <div className="empty-state"><p>Room availability couldn’t be loaded.</p><button type="button" onClick={onRetry}>Try again</button></div> :
          !loading && (resultCount > 0 ? buildings.map((name) => {
            const rooms = grouped.get(name);
            return rooms && (
              <div className="building-group" key={name}>
                <h2>{name === 'Engineering Block (EB)' ? 'Engineering Block' : name}</h2>
                <ul className="directory-grid">
                  {rooms.map((room) => <RoomRow key={room.id} room={room} showStatus={mode === 'all'} slot={slot} />)}
                </ul>
              </div>
            );
          }) : (
            <div className="empty-state">
              <p>{mode === 'free' && matches.length ? 'No free rooms match these filters.' : search || building ? 'No rooms match these filters.' : 'No rooms are listed for this slot.'}</p>
              {mode === 'free' && matches.length > 0 && <button type="button" onClick={() => {
                onChangeFilters({ ...filters, mode: 'all' });
                resultsLabel.current?.focus();
              }}>Show all rooms</button>}
              {(search || building) && <button type="button" onClick={() => {
                onChangeFilters({ ...filters, search: '', building: '' });
                searchInput.current?.focus();
              }}>Clear filters</button>}
            </div>
          ))}
      </div>
      <footer className="finder-note">
        <p>Free means no class is listed for that room in this timetable. Room access can vary.</p>
        {!savedSource && !refreshFailed && <p>{source}</p>}
      </footer>
    </section>
  );
}
