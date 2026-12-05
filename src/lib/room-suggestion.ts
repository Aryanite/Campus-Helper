import type { ApiResponseFreeRooms } from './types';

type Room = ApiResponseFreeRooms['freeRooms'][number];
const knownBlocks = /^(?:LAB\s+)?(EB|SVH|Foundation Block|Law Block)\s+([1-9]\d{2})$/i;
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function roomLocation(name: string) {
  const match = knownBlocks.exec(name.trim());
  if (!match) return null;
  const number = Number(match[2]);
  return { block: match[1].toLowerCase(), number, floor: Math.floor(number / 100) };
}

export function suggestFreeRoom(freeRooms: Room[], referenceName?: string) {
  const reference = referenceName ? roomLocation(referenceName) : null;
  const rooms = freeRooms.filter((room) => !referenceName || byName.compare(room.name, referenceName) !== 0);
  const sameBlock = reference ? rooms.flatMap((room) => {
    const location = roomLocation(room.name);
    return location?.block === reference.block ? [{ room, location }] : [];
  }) : [];
  sameBlock.sort((a, b) => {
    if (!reference) return 0;
    return Math.abs(a.location.floor - reference.floor) - Math.abs(b.location.floor - reference.floor)
      || Math.abs(a.location.number - reference.number) - Math.abs(b.location.number - reference.number)
      || byName.compare(a.room.name, b.room.name);
  });

  if (reference && sameBlock.length) {
    const { room, location } = sameBlock[0];
    return { room, relation: location.floor === reference.floor ? 'likely-same-floor' as const : 'same-building' as const };
  }

  const room = rooms.find((candidate) => !/\b(?:lab|laboratory)\b/i.test(candidate.name)) ?? rooms[0];
  if (!room) return null;
  return { room, relation: reference ? 'another-building' as const : 'unknown' as const };
}
