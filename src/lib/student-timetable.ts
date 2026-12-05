import type { ClassScheduleItem, ClassTimetableResult, SectionGroup } from './types';

export type PreferenceAnswers = Record<string, string | null>;

interface PreferenceOption {
  value: string;
  label: string;
  detail?: string;
}

export interface PreferenceQuestion {
  id: string;
  title: string;
  description: string;
  options: PreferenceOption[];
}

const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const tierNames = ['gold', 'silver', 'bronze'];
const languageNames = { java: 'Java', cpp: 'CPP (C++)', python: 'Python' };
type Language = keyof typeof languageNames;

function tierOf(name: string) {
  return /\b(gold|silver|bronze)\b/i.exec(name)?.[1].toLowerCase();
}

function languagesIn(name: string): Language[] {
  const matches: Language[] = [];
  if (/\bjava\b/i.test(name)) matches.push('java');
  if (/\bcpp\b|\bc\+\+/i.test(name)) matches.push('cpp');
  if (/\bpython\b/i.test(name)) matches.push('python');
  return matches;
}

function normalized(value: string) {
  return value.toLowerCase().trim().replace(/\s+/g, ' ');
}

const initialCode = /^([A-Z\d]*[A-Z][A-Z\d]*\d{3,})\s*[-–]\s*/i;
const labName = /\b(?:labs?|laborator(?:y|ies))\b/i;
const electiveTag = /\(?\bElective\b\s*[-:#]?\s*(0*\d+)?\s*\)?/i;

function courseTitle(subject: string) {
  return subject.trim().replace(initialCode, '').replace(electiveTag, '').replace(/\s*[-–:]\s*$/, '').trim();
}

function electiveOf(subject: string) {
  const tag = electiveTag.exec(subject);
  if (!tag) return null;
  const label = courseTitle(subject).replace(/\s+Lab\.?$/i, '').trim();
  const code = initialCode.exec(subject.trim())?.[1];
  return {
    bucket: tag[1] ? String(Number(tag[1])) : 'general',
    course: code?.toLowerCase() ?? normalized(label),
    label,
  };
}

function tierStem(name: string) {
  return normalized(name.replace(/\b(?:gold|silver|bronze)\b/i, '').replace(/[-\s]+$/, ''));
}

function optionsForGroups(groups: SectionGroup[], lessons: ClassScheduleItem[], describe?: (group: SectionGroup) => string | undefined) {
  const options = new Map<string, PreferenceOption>();
  for (const group of groups) {
    const value = normalized(group.name);
    const related = lessons.filter((item) => item.groupIds?.includes(group.id));
    if (!options.has(value)) options.set(value, {
      value, label: group.name, detail: describe?.(group) ?? (related.length ? undefined : 'No classes listed for this group yet'),
    });
  }
  return [...options.values()].sort((a, b) => byName.compare(a.label, b.label));
}

export function personalizeTimetable(timetable: ClassTimetableResult, answers: PreferenceAnswers) {
  const starts = Object.values(timetable.scheduleByDay).flat().filter((item) => item.periodNumber === item.startPeriod);
  const placed = new Map(starts.map((item) => [item.cardId, item]));
  let kept = [...placed.values()];
  const groupsByDivision = new Map<string, SectionGroup[]>();
  for (const group of timetable.sectionGroups ?? []) {
    const groups = groupsByDivision.get(group.division) ?? [];
    groups.push(group);
    groupsByDivision.set(group.division, groups);
  }
  const questions: PreferenceQuestion[] = [];

  function offer(question: PreferenceQuestion, matches: (item: ClassScheduleItem, value: string) => boolean) {
    if (question.options.length < 2 || !question.options.some(({ value }) => kept.some((item) => !matches(item, value)))) return;
    questions.push(question);
    const answer = answers[question.id];
    if (typeof answer === 'string' && question.options.some(({ value }) => value === answer)) {
      kept = kept.filter((item) => matches(item, answer));
    }
  }

  const buckets = new Map<string, Map<string, PreferenceOption>>();
  const electives = new Map<string, NonNullable<ReturnType<typeof electiveOf>>>();
  const electiveCourses = new Map<string, NonNullable<ReturnType<typeof electiveOf>>>();
  for (const item of kept) {
    const elective = electiveOf(item.subject);
    if (!elective) continue;
    electives.set(item.cardId, elective);
    electiveCourses.set(elective.course, elective);
    const options = buckets.get(elective.bucket) ?? new Map();
    options.set(elective.course, { value: elective.course, label: elective.label });
    buckets.set(elective.bucket, options);
  }
  for (const item of kept) {
    if (electives.has(item.cardId) || !labName.test(item.subject)) continue;
    const code = initialCode.exec(item.subject.trim())?.[1].toLowerCase();
    const companion = code ? electiveCourses.get(code) : undefined;
    if (companion) electives.set(item.cardId, companion);
  }
  for (const [bucket, options] of [...buckets].sort(([a], [b]) => byName.compare(a, b))) {
    offer({
      id: 'elective:' + bucket,
      title: bucket === 'general' ? 'Which elective do you take?' : 'Which Elective ' + bucket + ' do you take?',
      description: 'Pick the subject you’re enrolled in. Its lectures and labs will appear together.',
      options: [...options.values()].sort((a, b) => byName.compare(a.label, b.label)),
    }, (item, value) => {
      const elective = electives.get(item.cardId);
      return !elective || elective.bucket !== bucket || elective.course === value;
    });
  }

  const divisions = [...groupsByDivision].sort(([a], [b]) => byName.compare(a, b));
  for (const [division, roster] of divisions) {
    const byId = new Map(roster.map((group) => [group.id, group]));
    const itemsInDivision = () => kept.filter((item) => item.groupIds?.some((id) => byId.has(id)));
    const groupsOn = (item: ClassScheduleItem) => (item.groupIds ?? []).flatMap((id) => {
      const group = byId.get(id);
      return group ? [group] : [];
    });
    const scheduled = itemsInDivision().filter((item) => {
      const elective = electives.get(item.cardId);
      return !elective || (buckets.get(elective.bucket)?.size ?? 0) < 2
        || answers['elective:' + elective.bucket] === elective.course;
    });
    if (!scheduled.length) continue;

    const streams = new Map<string, Language>();
    for (const group of roster) {
      const related = scheduled.filter((item) => item.groupIds?.includes(group.id));
      const tagged = languagesIn(group.name);
      if (!related.length || (!tagged.length && !tierOf(group.name) && !related.some(({ subject }) => /\b(training|palb)\b/i.test(subject)))) continue;
      const inSubjects = [...new Set(related.flatMap(({ subject }) => languagesIn(subject)))];
      const language = inSubjects.length === 1 ? inSubjects[0] : tagged.length === 1 ? tagged[0] : undefined;
      if (language) streams.set(group.id, language);
    }
    const names = [...new Set(streams.values())];
    const hasTraining = scheduled.some((item) => /\b(training|palb)\b/i.test(item.subject)
      || groupsOn(item).some((group) => tierOf(group.name)));
    const streamId = (hasTraining ? 'training:' : 'programming:') + division;

    if (names.length > 1) {
      offer({
        id: streamId,
        title: hasTraining ? 'Which training stream are you in?' : 'Which programming stream are you in?',
        description: 'Choose the language your section assigned you.',
        options: (Object.keys(languageNames) as Language[]).filter((name) => names.includes(name))
          .map((value) => ({ value, label: languageNames[value] })),
      }, (item, value) => {
        const groups = groupsOn(item);
        return !groups.length || groups.some((group) => !streams.has(group.id) || streams.get(group.id) === value);
      });
    }

    const answer = answers[streamId];
    const chosenStream = names.length === 1 ? names[0] : names.find((name) => name === answer);
    if (names.length > 1 && !chosenStream && questions.some((question) => question.id === streamId)) continue;

    const allowedCards = new Set(scheduled.map((item) => item.cardId));
    const relevant = itemsInDivision().filter((item) => allowedCards.has(item.cardId));
    const scheduledIds = new Set(relevant.flatMap((item) => item.groupIds ?? []));
    const activeGroups = roster.filter((group) => scheduledIds.has(group.id));
    const tiered = activeGroups.filter((group) => tierOf(group.name) && (!chosenStream || !streams.has(group.id) || streams.get(group.id) === chosenStream));
    if (hasTraining && tiered.length) {
      // The published CPP/Java labels are ambiguous. Match unscheduled tiers to the stem of a
      // scheduled group after its subject has established the stream.
      const stems = new Set(tiered.map((group) => tierStem(group.name)));
      const scopedGroups = roster.filter((group) => tierOf(group.name) && (tiered.includes(group) || stems.has(tierStem(group.name))));
      const tiers = new Map(scopedGroups.map((group) => [group.id, tierOf(group.name)!]));
      const streamLabel = chosenStream ? languageNames[chosenStream] : '';
      offer({
        id: 'training-group:' + division + (chosenStream ? ':' + chosenStream : ''),
        title: 'Which training group were you assigned?',
        description: streamLabel ? 'Choose your assigned ' + streamLabel + ' group.' : 'Choose the group listed by your college.',
        options: tierNames.filter((tier) => [...tiers.values()].includes(tier)).map((value) => {
          const items = relevant.filter((item) => groupsOn(item).some((group) => tiers.get(group.id) === value));
          const teachers = [...new Set(items.flatMap((item) => item.teachers))];
          return { value, label: value[0].toUpperCase() + value.slice(1),
            detail: items.length ? teachers.slice(0, 3).join(', ') || undefined : 'No classes listed for this group yet' };
        }),
      }, (item, value) => {
        const groups = groupsOn(item);
        return !groups.length || groups.some((group) => !tiers.has(group.id) || tiers.get(group.id) === value);
      });
      continue;
    }

    const isLab = relevant.some((item) => labName.test(item.subject));
    const allMatchingLabs = activeGroups.length > 0 && activeGroups.every((group) => /^(?:g|group)\s*\d+$/i.test(group.name));
    const activeOptions = isLab && allMatchingLabs
      ? roster.filter((group) => /^(?:g|group)\s*\d+$/i.test(group.name)) : activeGroups;
    const electiveGroup = relevant.some((item) => electives.has(item.cardId)) && !isLab;
    const courseNames = [...new Set(relevant.map((item) => courseTitle(item.subject)))];
    const scope = new Set(activeOptions.map((group) => group.id));
    offer({
      id: 'group:' + division + (chosenStream ? ':' + chosenStream : ''),
      title: isLab ? 'Which lab group are you in?' : electiveGroup ? 'Which elective group are you in?' : 'Which group are you in?',
      description: courseNames.length <= 2 ? courseNames.join(' · ') : 'For ' + courseNames.length + ' courses in this section',
      options: optionsForGroups(activeOptions, relevant),
    }, (item, value) => {
      const groups = groupsOn(item);
      return !allowedCards.has(item.cardId) || !groups.length
        || groups.some((group) => !scope.has(group.id) || normalized(group.name) === value);
    });
  }

  const keys = new Set(kept.map((item) => item.cardId));
  const schedule = kept.length === placed.size ? timetable : {
    ...timetable,
    scheduleByDay: Object.fromEntries(Object.entries(timetable.scheduleByDay).map(([day, items]) =>
      [day, items.filter((item) => keys.has(item.cardId))],
    )),
  };
  return { schedule, questions };
}

export interface StudentProfile {
  section: string;
  answers: PreferenceAnswers;
}
