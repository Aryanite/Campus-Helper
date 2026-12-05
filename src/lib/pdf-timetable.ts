import { WEEKDAYS } from './campus-clock';
import type { RawEduPageResponse } from './types';

export const REVIEW_FORMAT = 'Day | Start | End | Subject | Section | Room | Teacher';

export interface ImportedRow {
  day: number;
  start: string;
  end: string;
  subject: string;
  section: string;
  room: string;
  teacher: string;
}

export interface PdfCell { x: number; text: string }

const fields = {
  day: /^(day|weekday)$/,
  start: /^(start|from|start time)$/,
  end: /^(end|to|end time)$/,
  time: /^(time|hours|time slot|timing)$/,
  subject: /^(subject|course|lesson|module|activity|class title)$/,
  section: /^(section|batch|class|cohort)$/,
  room: /^(room|room no\.?|room number|classroom|venue|location)$/,
  teacher: /^(teacher|lecturer|faculty|instructor)$/,
};

function weekday(value: string) {
  const day = value.trim().toLowerCase().replace(/[:.]$/, '');
  return WEEKDAYS.findIndex((name) => name.toLowerCase() === day || name.slice(0, 3).toLowerCase() === day);
}

export function readTime(value: string) {
  const match = /^(\d{1,2}):([0-5]\d)\s*(am|pm)?$/i.exec(value.trim().replace(/\./g, ''));
  if (!match) return '';
  const hour = Number(match[1]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem ? hour < 1 || hour > 12 : hour > 23) return '';
  const militaryHour = meridiem ? hour % 12 + (meridiem === 'pm' ? 12 : 0) : hour;
  return String(militaryHour).padStart(2, '0') + ':' + match[2];
}

function timeRange(text: string) {
  const [from, to] = text.split(/\s*(?:[-–—]|\bto\b)\s*/i);
  return [readTime(from ?? ''), readTime(to ?? '')];
}

export function suggestPdfRows(lines: PdfCell[][]): string {
  const rows = new Set<string>();
  let columns: { field: keyof typeof fields; x: number }[] = [];
  let grid: { x: number; start: string; end: string }[] = [];
  let previousDay = '';

  function add(day: string, start: string, end: string, subject: string, section = '', room = '', teacher = '') {
    const dayIndex = weekday(day);
    if (dayIndex < 0 || !start || start >= end || !subject) return;
    const row = [WEEKDAYS[dayIndex], start, end, subject, section, room, teacher].map((value) => value.replace(/\|/g, '/'));
    rows.add(row.join(' | '));
  }

  for (const cells of lines) {
    if (!cells.length) continue;
    const header = cells.flatMap(({ x, text }) => {
      const field = (Object.keys(fields) as (keyof typeof fields)[]).find((key) => fields[key].test(text.toLowerCase()));
      return field ? [{ field, x }] : [];
    });
    const timeHeaders = cells.flatMap(({ x, text }) => {
      const [start, end] = timeRange(text);
      return start && end ? [{ x, start, end }] : [];
    });
    if (header.some(({ field }) => field === 'subject') && header.some(({ field }) => field === 'day')) {
      columns = header;
      grid = [];
      previousDay = '';
      continue;
    }
    if (timeHeaders.length >= 2) {
      grid = timeHeaders;
      columns = [];
      continue;
    }

    if (cells.length === 1 || cells.some(({ text }) => text.includes('|'))) {
      const parts = cells.map(({ text }) => text).join(' | ').split(/\s*\|\s*/);
      const [, first = '', second = '', subject = '', section = '', room = '', teacher = ''] = parts;
      if (readTime(first) && readTime(second)) add(parts[0], readTime(first), readTime(second), subject, section, room, teacher);
      else {
        const [start, end] = timeRange(first);
        if (start && end) add(parts[0], start, end, second, subject, section, room);
      }
      if (parts.length > 1) continue;
    }

    if (columns.length) {
      const row: Partial<Record<keyof typeof fields, string>> = {};
      for (const { x, text } of cells) {
        const column = columns.findLast((candidate) => candidate.x - 8 <= x);
        if (column) row[column.field] = [row[column.field], text].filter(Boolean).join(' ');
      }
      if (row.day && weekday(row.day) >= 0) previousDay = row.day;
      const [start, end] = row.time ? timeRange(row.time) : [readTime(row.start ?? ''), readTime(row.end ?? '')];
      add(row.day || previousDay, start, end, row.subject ?? '', row.section, row.room, row.teacher);
    } else if (grid.length && weekday(cells[0].text) >= 0) {
      for (const { x, text } of cells.slice(1)) {
        const period = grid.findLast((candidate) => candidate.x - 8 <= x);
        if (period && !/^(?:-|—|break|lunch|free)$/i.test(text)) {
          const [subject, room] = text.split(/\s+@\s+|\s+Room:\s*/i, 2);
          add(cells[0].text, period.start, period.end, subject, '', room);
        }
      }
    } else if (cells.length >= 3 && weekday(cells[0].text) >= 0) {
      const [day, first, second, fourth, fifth, sixth, seventh] = cells.map(({ text }) => text);
      if (readTime(first) && readTime(second)) add(day, readTime(first), readTime(second), fourth, fifth, sixth, seventh);
      else {
        const [start, end] = timeRange(first);
        if (start && end) add(day, start, end, second, fourth, fifth, sixth);
      }
    }
  }

  return [...rows].join('\n');
}

export function parseReviewedRows(text: string, defaultSection: string): ImportedRow[] {
  const rows = new Map<string, ImportedRow>();
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trim().toLowerCase() === REVIEW_FORMAT.toLowerCase()) continue;
    const [day, startText, endText, subject, section, room = '', teacher = '', ...extra] = line.split(/\s*\|\s*/).map((value) => value.trim());
    const dayIndex = weekday(day);
    const start = readTime(startText ?? '');
    const end = readTime(endText ?? '');
    if (dayIndex < 0 || !start || !end || start >= end || !subject || extra.length || line.length > 950) {
      throw new Error('Check row ' + (index + 1) + '. Use a weekday, start time, end time, and subject, separated by vertical bars.');
    }
    const row = { day: dayIndex, start, end, subject, section: section || defaultSection || 'My section', room, teacher };
    rows.set(JSON.stringify(row), row);
  }
  if (!rows.size) throw new Error('Add at least one class before applying the timetable.');
  if (rows.size > 2500) throw new Error('Import up to 2,500 class rows at a time.');
  return [...rows.values()];
}

export function makePdfTimetable(name: string, rows: ImportedRow[]): RawEduPageResponse {
  const sections = [...new Set(rows.map(({ section }) => section))];
  const rooms = [...new Set(rows.map(({ room }) => room).filter(Boolean))];
  const teachers = [...new Set(rows.map(({ teacher }) => teacher).filter(Boolean))];
  const subjects = [...new Set(rows.map(({ subject }) => subject))];
  const days = [...new Set(rows.map(({ day }) => day))].sort();
  const boundaries = [...new Set(rows.flatMap(({ start, end }) => [start, end]))].sort();
  const slots = boundaries.slice(0, -1).flatMap((start, index) => {
    const end = boundaries[index + 1];
    return rows.some((row) => row.start <= start && row.end >= end) ? [{ start, end }] : [];
  });
  if (slots.length > 120) throw new Error('This timetable has too many distinct time slots. Check the imported times.');
  const labels = (values: string[]) => values.map((value, index) => ({ id: String(index + 1), name: value }));
  return {
    r: { dbiAccessorRes: { type: 'timetable', tables: [
      { id: 'globals', data_rows: [{ reg_name: name }] },
      { id: 'days', data_rows: days.map((day) => ({ id: String(day), name: WEEKDAYS[day] })) },
      { id: 'periods', data_rows: slots.map((slot, index) => ({
        id: String(index + 1), period: String(index + 1), starttime: slot.start, endtime: slot.end,
      })) },
      { id: 'classes', data_rows: labels(sections) },
      { id: 'classrooms', data_rows: labels(rooms) },
      { id: 'teachers', data_rows: labels(teachers) },
      { id: 'subjects', data_rows: labels(subjects) },
      { id: 'lessons', data_rows: rows.map((row, index) => ({
        id: String(index + 1),
        subjectid: String(subjects.indexOf(row.subject) + 1),
        classids: [String(sections.indexOf(row.section) + 1)],
        teacherids: row.teacher ? [String(teachers.indexOf(row.teacher) + 1)] : [],
        durationperiods: slots.filter((slot) => slot.start >= row.start && slot.end <= row.end).length,
      })) },
      { id: 'cards', data_rows: rows.map((row, index) => ({
        id: String(index + 1), lessonid: String(index + 1),
        period: String(slots.findIndex((slot) => slot.start === row.start) + 1),
        days: WEEKDAYS.map((_, day) => day === row.day ? '1' : '0').join(''),
        classroomids: row.room ? [String(rooms.indexOf(row.room) + 1)] : [],
      })) },
    ] } },
  };
}
