import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const fixture = JSON.parse(readFileSync(new URL('../data/live-cache.json', import.meta.url), 'utf8'));
const out = mkdtempSync(join(tmpdir(), 'free-period-tests-'));
let getCampusSchedule, getClassAgenda, getDailyClasses, getAvailability, getCurrentAvailability;
let getClassTimetable, getBootstrapData, parse, data, schedule;
let suggestPdfRows, parseReviewedRows, makePdfTimetable, parseEduPageLink, fetchEduPageTimetable, projectPublicTimetable;
let suggestFreeRoom;
let personalizeTimetable;

before(() => {
  const compiler = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
  execFileSync(process.execPath, [
    compiler, '--ignoreConfig', '--module', 'commonjs', '--target', 'es2023', '--skipLibCheck', '--strict', '--esModuleInterop', '--types', 'node',
    '--outDir', out, 'src/lib/availability-engine.ts', 'src/lib/class-agenda.ts', 'src/lib/timetable-service.ts',
    'src/lib/pdf-timetable.ts', 'src/lib/room-suggestion.ts', 'src/lib/student-timetable.ts',
  ], { stdio: 'inherit' });

  ({ getCampusSchedule } = require(join(out, 'campus-clock.js')));
  ({ getClassAgenda, getDailyClasses } = require(join(out, 'class-agenda.js')));
  ({ getAvailability, getCurrentAvailability, getClassTimetable, getBootstrapData } = require(join(out, 'availability-engine.js')));
  ({ parseEduPageResponse: parse } = require(join(out, 'edupage-parser.js')));
  ({ suggestPdfRows, parseReviewedRows, makePdfTimetable } = require(join(out, 'pdf-timetable.js')));
  ({ parseEduPageLink, fetchEduPageTimetable, projectPublicTimetable } = require(join(out, 'edupage-fetch.js')));
  ({ suggestFreeRoom } = require(join(out, 'room-suggestion.js')));
  ({ personalizeTimetable } = require(join(out, 'student-timetable.js')));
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
    mkdirSync(join(out, 'data'), { recursive: true });
    writeFileSync(join(out, 'data', 'fallback-timetable.json'), JSON.stringify(fixture));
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

test('public EduPage links preserve the published edition and drop unrelated URL details', () => {
  const source = parseEduPageLink('https://example-university.edupage.org/timetable/?num=37&year=2026&section=2#view');
  assert.equal(source.link, 'https://example-university.edupage.org/timetable/?num=37&year=2026');
  assert.equal(source.edition, '37');
  assert.throws(() => parseEduPageLink('http://example-university.edupage.org/'), /public HTTPS/);
  assert.throws(() => parseEduPageLink('https://example.org/timetable/'), /edupage\.org/);
  assert.throws(() => parseEduPageLink('https://example-university.edupage.org/?num=invalid'), /invalid timetable/);
});

test('EduPage connects to the public default edition and returns only schedule fields', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith('/timetable/')) return new Response('Guest', { headers: { 'Set-Cookie': 'guest=test' } });
    if (url.endsWith('getTTViewerData')) return Response.json({ r: { regular: {
      default_num: '37', timetables: [{ tt_num: '35', hidden: true }, { tt_num: '37', hidden: false }],
    } } });
    return Response.json(fixture);
  });

  const origin = 'https://example-university.edupage.org';
  const raw = await fetchEduPageTimetable(origin, undefined, true, 2026);
  const projected = projectPublicTimetable(raw, 'Example University');
  assert.equal(JSON.parse(requests[2].options.body).__args[1], '37');
  assert.ok(requests.every(({ url, options }) => url.startsWith(origin) && options.redirect === 'error'));
  assert.ok(!projected.r.dbiAccessorRes.tables.some(({ id }) => ['students', 'studentsubjects', 'divisions'].includes(id)));
  assert.ok(parse(projected).classrooms.length <= parse(fixture).classrooms.length);
  await assert.rejects(fetchEduPageTimetable(origin, '35', true, 2026), /No matching public/);
});

test('PDF suggestions support table columns, repeated days, and AM/PM times', () => {
  const cells = (items) => items.map(([x, text]) => ({ x, text }));
  const output = suggestPdfRows([
    cells([[30, 'Day'], [90, 'Time'], [200, 'Subject'], [330, 'Section'], [400, 'Room']]),
    cells([[30, 'Monday'], [90, '9:00 AM – 10:00 AM'], [200, 'Mathematics'], [330, 'Year 1'], [400, 'B204']]),
    cells([[90, '1:00 PM – 2:00 PM'], [200, 'Physics'], [330, 'Year 1']]),
  ]);
  const parsed = parseReviewedRows(output, 'My section');
  assert.deepEqual(parsed.map((row) => [row.day, row.start, row.end, row.subject, row.room]), [
    [0, '09:00', '10:00', 'Mathematics', 'B204'], [0, '13:00', '14:00', 'Physics', ''],
  ]);
});

test('PDF suggestions preserve a blank cell in a weekday grid', () => {
  const output = suggestPdfRows([
    [{ x: 20, text: 'Day' }, { x: 100, text: '09:00–10:00' }, { x: 200, text: '10:00–11:00' }],
    [{ x: 20, text: 'Sunday' }, { x: 200, text: 'Science @ Lab 2' }],
  ]);
  assert.equal(output, 'Sunday | 10:00 | 11:00 | Science |  | Lab 2 | ');
});

test('reviewed PDF rows preserve original class spans when other sections overlap', () => {
  const rows = parseReviewedRows('Monday | 09:00 | 10:00 | Mathematics | A | B204\nMonday | 09:30 | 10:30 | Physics | B | B201', 'My section');
  const imported = parse(makePdfTimetable('Example University', rows));
  imported.metadata.timeZone = 'America/Los_Angeles';
  const active = getCurrentAvailability(imported, at('2026-07-06T16:45:00Z'));
  assert.equal(active.currentTimeString, '09:45');
  assert.equal(active.availability.occupiedCount, 2);
  assert.equal(imported.metadata.institution, 'Example University');
  const classes = getClassTimetable(imported, imported.classes.find((section) => section.name === 'A').id);
  const sessions = getDailyClasses(classes, 0);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].endTime, '10:00');
  assert.throws(() => parseReviewedRows('Sunday | Invalid | 10:00 | Physics', ''), /Check row 1/);
});

test('free room suggestions prefer the same named block and its likely floor', () => {
  const room = (name, building) => ({ id: name, name, short: name, building });
  const engineering = 'Engineering Block (EB)';
  const candidates = [
    room('Law Block 204', 'Law Block'),
    room('EB 205', engineering),
    room('EB 206', engineering),
    room('LAB EB 203', engineering),
    room('EB 306', engineering),
  ];
  const suggestion = suggestFreeRoom(candidates, 'EB 205');
  assert.equal(suggestion.room.name, 'EB 206');
  assert.equal(suggestion.relation, 'likely-same-floor');
  assert.deepEqual(suggestFreeRoom([candidates[0], candidates[4]], 'EB 205'), {
    room: candidates[4], relation: 'same-building',
  });
  assert.equal(suggestFreeRoom([candidates[0]], 'EB 205').relation, 'another-building');
  assert.equal(suggestFreeRoom([candidates[1]], 'EB 205'), null);
});

test('free room suggestions avoid a proximity claim for unknown rooms and empty periods', () => {
  const rooms = [
    { id: 'a', name: 'Apple Lab', short: 'Apple Lab', building: 'Specialized Labs' },
    { id: 'b', name: 'EB 202', short: 'EB 202', building: 'Engineering Block (EB)' },
  ];
  assert.deepEqual(suggestFreeRoom(rooms, 'Dell Lab'), { room: rooms[1], relation: 'unknown' });
  assert.deepEqual(suggestFreeRoom(rooms), { room: rooms[1], relation: 'unknown' });
  assert.deepEqual(suggestFreeRoom(rooms.slice(0, 1)), { room: rooms[0], relation: 'unknown' });
  assert.equal(suggestFreeRoom([], 'EB 201'), null);
});

test('3CSE3 gets the enrolled elective, its own subgroup, and matching lab options', () => {
  const classId = data.classes.find((item) => item.name === '3CSE3').id;
  const timetable = getClassTimetable(data, classId);
  const elective = personalizeTimetable(timetable, {}).questions.find((item) => item.id === 'elective:3');
  assert.deepEqual(elective.options.map((item) => item.label), ['Data Mining and Warehousing', 'Probability and Statistics']);
  const probability = personalizeTimetable(timetable, { [elective.id]: '26csee512' });
  assert.ok(!probability.questions.some((question) => /elective group|lab group/i.test(question.title)));
  assert.ok(Object.values(probability.schedule.scheduleByDay).flat().some((item) => /Probability and Statistics/.test(item.subject)));
  assert.ok(Object.values(probability.schedule.scheduleByDay).flat().every((item) => !/Data Mining and Warehousing/.test(item.subject)));
  const mining = personalizeTimetable(timetable, { [elective.id]: '26csee511' });
  const lecture = mining.questions.find((item) => /elective group/i.test(item.title));
  const lab = mining.questions.find((item) => /lab group/i.test(item.title));
  assert.equal(lecture.options.length, 2);
  assert.deepEqual(lab.options.map((item) => item.label), ['G1', 'G2']);
  const enrolled = personalizeTimetable(timetable, {
    [elective.id]: '26csee511', [lecture.id]: lecture.options[0].value, [lab.id]: 'g2',
  });
  const classes = Object.values(enrolled.schedule.scheduleByDay).flat();
  assert.ok(classes.some((item) => item.subject.includes('Elective-3) Lab') && item.groups.includes('G2')));
  assert.ok(!classes.some((item) => item.subject.includes('Elective-3) Lab') && item.groups.includes('G1')));
});

test('3CSE4 separates Java and CPP tiers by scheduled subject even when a group label mentions both', () => {
  const classId = data.classes.find((item) => item.name === '3CSE4').id;
  const timetable = getClassTimetable(data, classId);
  const elective = { 'elective:3': '26csee512' };
  const stream = personalizeTimetable(timetable, elective).questions.find((item) => item.title.includes('training stream'));
  assert.deepEqual(stream.options.map((item) => item.value), ['java', 'cpp']);
  const withCpp = personalizeTimetable(timetable, { ...elective, [stream.id]: 'cpp' });
  const group = withCpp.questions.find((item) => item.title.includes('training group'));
  assert.deepEqual(group.options.map((item) => item.label), ['Gold', 'Silver', 'Bronze']);
  assert.ok(group.options.every((item) => item.detail));
  const results = personalizeTimetable(timetable, { ...elective, [stream.id]: 'cpp', [group.id]: 'silver' });
  const periods = Object.values(results.schedule.scheduleByDay).flat();
  const retained = periods.filter((item) => item.subject.includes('PALB'));
  assert.ok(retained.length > 0);
  assert.ok(retained.every((item) => item.subject.includes('(C++)') && item.groups.includes('CPP/Java-Silver')));
  assert.ok(retained.some((item) => item.periodNumber > item.startPeriod && item.classrooms.length && item.teachers.length));
  assert.ok(periods.some((item) => !item.groups.length), 'whole-section classes remain visible');
  assert.ok(Object.values(timetable.scheduleByDay).flat().some((item) => item.groups.includes('Java-Bronze')));
});

test('2CSE13 asks for its lab and programming choices without third-year training tiers', () => {
  const plan = personalizeTimetable(schedule, {});
  assert.deepEqual(plan.questions.map((item) => item.title).sort(), [
    'Which lab group are you in?', 'Which programming stream are you in?',
  ]);
  const lab = plan.questions.find((item) => item.title.includes('lab group'));
  const stream = plan.questions.find((item) => item.title.includes('programming stream'));
  const selected = personalizeTimetable(schedule, { [lab.id]: 'g1', [stream.id]: 'java' }).schedule;
  const current = getClassAgenda(selected, campusAt('2026-12-08T04:50:00Z')).current;
  assert.ok(current.some((item) => item.cardId === '*1729'));
  assert.ok(!current.some((item) => item.cardId === '*1730'));
  assert.ok(getAvailability(data, { dayIndex: 1, periodNumber: 2 }).occupiedRooms.some((item) =>
    item.details.some((detail) => detail.cardId === '*1730')));
});

test('shared labs stay visible and independent divisions can reuse the same group names', () => {
  const classInfo = { id: 'a', name: 'Section A', short: 'A' };
  const groups = [
    { id: 'g1a', name: 'G1', division: '1' }, { id: 'g2a', name: 'G2', division: '1' },
    { id: 'g1b', name: 'G1', division: '2' }, { id: 'g2b', name: 'G2', division: '2' },
  ];
  const base = {
    dayIndex: 0, dayName: 'Monday', periodNumber: 1, periodTime: '09:00 - 10:00', classrooms: ['Lab'],
    teachers: [], duration: 1, startPeriod: 1, endPeriod: 1, startTime: '09:00', endTime: '10:00', groups: [],
  };
  const lesson = (cardId, subject, groupIds) => ({ ...base, cardId, subject, subjectShort: subject, groupIds });
  const timetable = { classInfo, allDays: [], allPeriods: [], sectionGroups: groups, scheduleByDay: { 0: [
    lesson('a', 'Physics Lab', ['g1a']), lesson('b', 'Physics Lab', ['g2a']),
    lesson('c', 'Computing Lab', ['g1b']), lesson('d', 'Computing Lab', ['g2b']), lesson('e', 'Shared Lab', ['g1b', 'g2b']),
  ] } };
  const picked = personalizeTimetable(timetable, { 'group:1': 'g2', 'group:2': 'g1' });
  assert.deepEqual(picked.schedule.scheduleByDay[0].map((item) => item.cardId), ['b', 'c', 'e']);
  assert.equal(personalizeTimetable({ ...timetable, scheduleByDay: { 0: [lesson('e', 'Shared Lab', ['g1b', 'g2b'])] } }, {}).questions.length, 0);
});

test('section membership uses a published division and mask when a lesson omits group IDs', () => {
  const raw = { r: { dbiAccessorRes: { tables: [
    { id: 'days', data_rows: [{ id: '0', name: 'Monday' }] },
    { id: 'periods', data_rows: [{ id: '1', period: '1', starttime: '09:00', endtime: '09:55' }] },
    { id: 'classes', data_rows: [{ id: 'class', name: 'Class A' }] },
    { id: 'subjects', data_rows: [{ id: 's', name: 'Physics Lab' }] },
    { id: 'groups', data_rows: [
      { id: 'g1', name: 'G1', classid: 'class' }, { id: 'g2', name: 'G2', classid: 'class' },
    ] },
    { id: 'divisions', data_rows: [{ id: 'class:3', classid: 'class', ascttdivision: '3', groupids: ['g1', 'g2'] }] },
    { id: 'lessons', data_rows: [{
      id: 'lesson', subjectid: 's', classids: ['class'], classdata: { class: { divisionid: 'class:3', groups: '01' } },
    }] },
    { id: 'cards', data_rows: [{ id: 'card', lessonid: 'lesson', period: '1', days: '1' }] },
  ] } } };
  const timetable = getClassTimetable(parse(raw), 'class');
  assert.deepEqual(timetable.scheduleByDay[0][0].groupIds, ['g2']);
  assert.deepEqual(timetable.sectionGroups.map((group) => group.division), ['3', '3']);
  const plan = personalizeTimetable(timetable, { 'group:3': 'g1' });
  assert.deepEqual(plan.questions[0].options.map(({ label }) => label), ['G1', 'G2']);
  assert.equal(plan.schedule.scheduleByDay[0].length, 0);
});
