import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('../data/live-cache.json', import.meta.url), 'utf8'));
const out = mkdtempSync(join(tmpdir(), 'free-period-tests-'));
let getCampusSchedule, getClassAgenda, getDailyClasses, getAvailability, getCurrentAvailability;
let getClassTimetable, getBootstrapData, parse, data, schedule;

before(() => {
  const compiler = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
  execFileSync(process.execPath, [
    compiler, '--ignoreConfig', '--module', 'commonjs', '--target', 'es2022', '--skipLibCheck', '--strict', '--esModuleInterop', '--types', 'node',
    '--outDir', out, 'src/lib/availability-engine.ts', 'src/lib/class-agenda.ts', 'src/lib/timetable-service.ts',
  ], { stdio: 'inherit' });

  ({ getCampusSchedule } = require(join(out, 'campus-clock.js')));
  ({ getClassAgenda, getDailyClasses } = require(join(out, 'class-agenda.js')));
  ({ getAvailability, getCurrentAvailability, getClassTimetable, getBootstrapData } = require(join(out, 'availability-engine.js')));
  ({ parseEduPageResponse: parse } = require(join(out, 'edupage-parser.js')));
  data = parse(fixture, true, Date.parse('2026-12-04T15:00:00Z'));
  schedule = getClassTimetable(data, data.classes.find((item) => item.name === '2CSE13').id);
});

after(() => rmSync(out, { recursive: true, force: true }));

const at = (iso) => new Date(iso);
const campusAt = (iso) => getCampusSchedule(data.days, data.periods, Date.parse(iso), data.metadata.validity);

test('campus clock uses IST and exact start-inclusive, end-exclusive boundaries', () => {
  const beforeClass = getCurrentAvailability(data, at('2026-12-05T03:29:59.999Z'));
  assert.equal(beforeClass.hasActivePeriod, false);
  assert.equal(beforeClass.currentDay.name, 'Saturday');
  assert.equal(beforeClass.currentTimeString, '08:59');
  assert.equal(beforeClass.nextPeriod.number, 1);

  const start = getCurrentAvailability(data, at('2026-12-05T03:30:00Z'));
  assert.equal(start.currentPeriod.number, 1);
  assert.ok(start.availability.occupiedCount > 0, 'Saturday includes scheduled bookings');

  assert.equal(getCurrentAvailability(data, at('2026-12-05T04:25:00Z')).currentPeriod.number, 2);
  assert.equal(getCurrentAvailability(data, at('2026-12-05T11:45:00Z')).hasActivePeriod, false);
});

test('closing bell and campus midnight select Monday without reporting a live Sunday period', () => {
  const saturday = campusAt('2026-12-05T11:45:00Z');
  assert.equal(saturday.nextSlot.day.name, 'Monday');
  assert.equal(saturday.nextSlot.offset, 2);

  const sunday = campusAt('2026-12-05T18:31:00Z');
  assert.equal(sunday.clock.dayName, 'Sunday');
  assert.equal(sunday.clock.time, '00:01');
  assert.equal(sunday.activePeriod, undefined);
  assert.equal(sunday.roomSlot.day.name, 'Monday');
  assert.equal(sunday.roomSlot.period.number, 1);
});

test('during a gap the room finder previews the next period on the same day', () => {
  const periods = data.periods.filter((period) => period.number !== 5);
  const campus = getCampusSchedule(data.days, periods, Date.parse('2026-12-07T07:20:00Z'));
  assert.equal(campus.clock.time, '12:50');
  assert.equal(campus.activePeriod, undefined);
  assert.equal(campus.roomSlot.day.name, 'Monday');
  assert.equal(campus.roomSlot.period.number, 6);
  const bootstrap = getBootstrapData({ ...data, periods }, '', Date.parse('2026-12-07T07:20:00Z'));
  assert.equal(bootstrap.initialAvailability.period.number, 6);
  assert.equal(bootstrap.initialClassTimetable, null);
});

test('outside published dates, the weekly timetable remains browsable without a live claim', () => {
  const outsideTerm = campusAt('2027-02-01T04:00:00Z');
  assert.equal(outsideTerm.inPublishedRange, false);
  assert.equal(outsideTerm.activePeriod, undefined);
  assert.equal(outsideTerm.nextSlot, undefined);
  assert.equal(outsideTerm.roomSlot.day.name, 'Monday');
  assert.equal(getCurrentAvailability(data, at('2027-02-01T04:00:00Z')).hasActivePeriod, false);
});

test('actual section has both G1 and G2 labs throughout the double period', () => {
  const agenda = getClassAgenda(schedule, campusAt('2026-12-08T04:50:00Z'));
  const running = agenda.current.filter((item) => item.cardId === '*1729' || item.cardId === '*1730');
  assert.equal(running.length, 2);
  assert.deepEqual(running.map((item) => item.groups).sort(), [['G1'], ['G2']]);
  assert.notEqual(running[0].classrooms[0], running[1].classrooms[0]);
  assert.ok(running.every((item) => item.startTime === '09:00' && item.endTime === '10:50'));
  assert.equal(getDailyClasses(schedule, 1).filter((item) => item.cardId === '*1729' || item.cardId === '*1730').length, 2);
  assert.equal(getClassAgenda(schedule, campusAt('2026-12-08T05:20:00Z')).current.some((item) => item.cardId === '*1729'), false);
});

test('next class shows all lessons with the earliest upcoming start', () => {
  const next = getClassAgenda(schedule, campusAt('2026-12-07T08:04:00Z')).next;
  assert.deepEqual(next.map((item) => item.groups[0]).sort(), ['CPP', 'Java']);
  assert.ok(next.every((item) => item.startTime === '13:35' && item.endTime === '15:25'));
});

test('room lookup uses the requested slot and preserves multi-period booking details', () => {
  const rooms = getAvailability(data, { dayIndex: 0, periodNumber: 3 });
  assert.equal(rooms.freeCount + rooms.occupiedCount, rooms.totalClassrooms);
  assert.ok(rooms.occupiedRooms.find((item) => item.name === 'EB 201')?.details.length);
  const secondPeriod = getAvailability(data, { dayIndex: 1, periodNumber: 2 });
  const lab = secondPeriod.occupiedRooms.find((item) => item.name === 'LAB Law Block 104');
  assert.ok(lab?.details.some((item) => item.cardId === '*1729' && item.startPeriod === 1 && item.endPeriod === 2));
  assert.equal(data.classrooms.find((item) => item.name === 'LAB EB 104').buildingName, 'Engineering Block (EB)');
  assert.throws(() => getAvailability(data, { dayIndex: 6, periodNumber: 1 }), RangeError);
  assert.throws(() => getAvailability(data, { dayIndex: 0, periodNumber: 0 }), RangeError);
});

test('parser follows day-mask indices and expands consecutive timetable entries with nonconsecutive numbers', () => {
  const raw = { r: { dbiAccessorRes: { tables: [
    { id: 'days', data_rows: [{ id: '1', name: 'Tuesday' }, { id: '0', name: 'Monday' }] },
    { id: 'periods', data_rows: [
      { id: '1', period: '1', starttime: '9:00', endtime: '09:55' },
      { id: '3', period: '3', starttime: '09:55', endtime: '10:50' },
    ] },
    { id: 'classes', data_rows: [{ id: 'class', name: 'Class' }] },
    { id: 'classrooms', data_rows: [{ id: 'room', name: 'Room' }] },
    { id: 'lessons', data_rows: [{ id: 'lesson', durationperiods: '2', classids: ['class'] }] },
    { id: 'cards', data_rows: [{ id: 'card', lessonid: 'lesson', period: '1', days: '01', classroomids: ['room'] }] },
  ] } } };
  const parsed = parse(raw);
  const tuesday = getAvailability(parsed, { dayIndex: 1, periodNumber: 3 });
  assert.equal(tuesday.day.name, 'Tuesday');
  assert.equal(tuesday.occupiedRooms[0].details[0].endPeriod, 3);
  assert.equal(getAvailability(parsed, { dayIndex: 0, periodNumber: 3 }).occupiedCount, 0);
  const sessions = getDailyClasses(getClassTimetable(parsed, 'class'), 1);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].startTime, '09:00');
  assert.equal(sessions[0].endTime, '10:50');
});

test('failed live refresh keeps the last good timetable and updates its saved status', async (t) => {
  let offline = false;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (offline) throw new Error('EduPage offline');
    return options?.method === 'POST' ? Response.json(fixture) : new Response('Guest session', {
      headers: { 'Set-Cookie': 'guest=test' },
    });
  });

  const previousDirectory = process.cwd();
  process.chdir(out);
  try {
    const { getTimetableService } = require(join(out, 'timetable-service.js'));
    const refreshed = await getTimetableService(true);
    assert.equal(refreshed.metadata.isFallback, false);
    assert.ok(readFileSync(join(out, 'data', '.edupage-cache.json'), 'utf8').includes('dbiAccessorRes'));

    // A new route instance can reuse a fresh sync without mislabeling it as fallback.
    const servicePath = join(out, 'timetable-service.js');
    delete require.cache[servicePath];
    delete require.cache[join(out, 'edupage-client.js')];
    const fromDisk = await require(servicePath).getTimetableService();
    assert.equal(fromDisk.metadata.isFallback, false);

    offline = true;
    const saved = await getTimetableService(true);
    assert.equal(saved.metadata.isFallback, true);
    assert.equal(saved.metadata.fetchedAt, refreshed.metadata.fetchedAt);
    assert.equal((await getTimetableService()).metadata.isFallback, true);
    assert.equal(saved.classrooms.length, refreshed.classrooms.length);
  } finally {
    process.chdir(previousDirectory);
  }
});
