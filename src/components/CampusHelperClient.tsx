'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getCampusSchedule, isTimeZone } from '@/lib/campus-clock';
import { getAvailability, getBootstrapData, getClassTimetable, serializeAvailability } from '@/lib/availability-engine';
import { getCurrentClasses } from '@/lib/class-agenda';
import { personalizeTimetable, type PreferenceAnswers, type StudentProfile } from '@/lib/student-timetable';
import { parseEduPageResponse, type ParsedTimetable } from '@/lib/edupage-parser';
import { connectEduPage, SOURCE_STORAGE_KEY, type ImportedTimetable } from '@/lib/timetable-source';
import type { ApiResponseFreeRooms, BootstrapData, ClassTimetableResult } from '@/lib/types';
import { CommandHeader, type CampusView, type ViewLink } from '@/components/CommandHeader';
import { DEFAULT_ROOM_FILTERS, FilterBar } from '@/components/FilterBar';
import { BatchSchedule, TimetableGlance } from '@/components/BatchSchedule';
import { NearbyRoom } from '@/components/NearbyRoom';
import { MobileCampusCard } from '@/components/MobileCampusCard';
import { LegalModal } from '@/components/LegalModal';
import { SettingsDialog } from '@/components/SettingsDialog';
import { TimetableSetup } from '@/components/TimetableSetup';

type Resource<T> = { data: T | null; error: boolean; loading: boolean; retry: () => void };
const REFRESH_MS = 5 * 60_000;
const DEFAULT_SOURCE_KEY = 'freeperiod_use_iilm';
const SETUP_SEEN_KEY = 'freeperiod_setup_seen';
const EMPTY_PROFILE: StudentProfile = { section: '', answers: {} };

function roomsUrl(day: number, period: number) {
  return '/api/free-rooms?day=' + day + '&period=' + period;
}

function useResource<T>(url: string | null, version: string, seed: T | null = null): Resource<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T | null; error: boolean } | null>(null);
  const key = [url, version, attempt].join('|');

  useEffect(() => {
    if (!url || seed) return;
    const requestUrl = url;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(requestUrl, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Timetable request failed.');
        const data: T = await response.json();
        if (!data) throw new Error('Timetable response is empty.');
        if (!controller.signal.aborted) setResult({ key, data, error: false });
      } catch {
        if (!controller.signal.aborted) setResult({ key, data: null, error: true });
      }
    }
    void load();
    return () => controller.abort();
  }, [url, key, seed]);

  const matching = result?.key === key ? result : null;
  const data = seed ?? matching?.data ?? null;
  const error = !seed && Boolean(matching?.error);
  return { data, error, loading: Boolean(url && !data && !error), retry: () => setAttempt((value) => value + 1) };
}

export function CampusHelperClient({ initialData }: { initialData: BootstrapData }) {
  const [source, setSource] = useState<ImportedTimetable | null>(null);
  const [sourceRestored, setSourceRestored] = useState(false);
  const [savedSource, setSavedSource] = useState<ImportedTimetable | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<'settings' | 'source' | null>(null);
  const [requestedView, setRequestedView] = useState<CampusView>('room-finder');
  const [sourceMessage, setSourceMessage] = useState('');
  const [sourceChanged, setSourceChanged] = useState(0);
  const [externalStale, setExternalStale] = useState(false);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    const readView = () => {
      const next = location.hash === '#my-timetable' ? 'my-timetable' : 'room-finder';
      const outgoing = document.getElementById(next === 'my-timetable' ? 'room-finder' : 'my-timetable');
      if (outgoing?.contains(document.activeElement)) {
        requestAnimationFrame(() => document.getElementById(next)?.focus({ preventScroll: true }));
      }
      setRequestedView(next);
    };
    readView();
    window.addEventListener('hashchange', readView);
    window.addEventListener('popstate', readView);
    return () => {
      window.removeEventListener('hashchange', readView);
      window.removeEventListener('popstate', readView);
    };
  }, []);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(SOURCE_STORAGE_KEY);
      if (!stored) return;
      const importData: ImportedTimetable = JSON.parse(stored);
      if ((importData.kind === 'edupage' || importData.kind === 'pdf') && isTimeZone(importData.timeZone)) {
        setSavedSource(importData);
        if (!localStorage.getItem(DEFAULT_SOURCE_KEY)) setSource(importData);
      }
    } catch {
      // The university default is available if the saved source cannot be restored.
    } finally {
      setSourceRestored(true);
    }
  }, []);

  useEffect(() => {
    if (source?.kind !== 'edupage' || !source.link) return;
    const { link, timeZone, fetchedAt } = source;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const updated = await connectEduPage(link, timeZone, controller.signal);
        if (controller.signal.aborted) return;
        setExternalStale(false);
        setSource(updated);
        setSavedSource(updated);
        try { localStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify(updated)); } catch { /* Keep this visit usable. */ }
      } catch {
        if (!controller.signal.aborted) setExternalStale(true);
      } finally {
        pending = false;
      }
    }
    const timer = setTimeout(refresh, Math.max(1_000, REFRESH_MS - (Date.now() - fetchedAt)));
    const retry = setInterval(refresh, REFRESH_MS);
    return () => { clearTimeout(timer); clearInterval(retry); controller.abort(); };
  }, [source]);

  const personal = useMemo(() => {
    if (!source) return null;
    try {
      const timetable = parseEduPageResponse(source.raw, false, source.fetchedAt);
      if (!timetable.classSlots.size || !timetable.days.length || !timetable.periods.length) return null;
      timetable.metadata.timeZone = source.timeZone;
      return { timetable, snapshot: getBootstrapData(timetable) };
    } catch {
      return null;
    }
  }, [source]);
  const showRooms = !personal || Boolean(source?.roomCoverage && personal.timetable.classrooms.length);
  const view = showRooms ? requestedView : 'my-timetable';
  const sourceKey = personal && source ? source.link ?? 'pdf:' + source.fetchedAt : 'iilm';

  const navigate: ViewLink = (event, destination) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (view !== destination) {
      history.pushState(null, '', '#' + destination);
      setRequestedView(destination);
    }
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.getElementById(destination)?.focus({ preventScroll: true });
    });
  };

  function applySource(next: ImportedTimetable | null) {
    setSource(next);
    setSettingsOpen(null);
    setSourceChanged((count) => count + 1);
    if (next) setSavedSource(next);
    setExternalStale(false);
    setSourceMessage('');
    try {
      if (next) {
        localStorage.setItem(SOURCE_STORAGE_KEY, JSON.stringify(next));
        localStorage.removeItem(DEFAULT_SOURCE_KEY);
      } else localStorage.setItem(DEFAULT_SOURCE_KEY, '1');
    } catch {
      setSourceMessage('Your timetable is available for this visit. Browser storage is unavailable.');
    }
  }

  return (
    <>
      <a href="#workspace-main" className="skip-link" onClick={(event) => {
        event.preventDefault();
        document.getElementById('workspace-main')?.focus();
      }}>Skip to main content</a>
      <CommandHeader showRooms={showRooms} view={view} onNavigate={navigate} onSettings={() => setSettingsOpen('settings')} />
      <span className="sr-only" role="status">{sourceChanged > 0 && !sourceMessage ? <span key={sourceChanged}>Timetable source updated.</span> : ''}</span>
      {sourceMessage && <p className="page-width source-notice" role="status">{sourceMessage}</p>}
      <Workspace key={sourceKey} initialData={personal?.snapshot ?? initialData} personal={personal?.timetable ?? null}
        sourceKey={sourceKey} showRooms={showRooms} sourceLabel={personal && source?.kind === 'pdf' ? 'PDF timetable' : 'EduPage timetable'}
        externalStale={externalStale} view={view} onNavigate={navigate} onOpenSource={() => setSettingsOpen('source')}
        sourceRestored={sourceRestored} renderSettings={(sectionName, onEditPreferences) => settingsOpen && (
          <SettingsDialog source={savedSource} active={Boolean(personal)} onApply={applySource}
            institution={personal?.timetable.metadata.institution ?? 'IILM University'} startAtSource={settingsOpen === 'source'}
            sectionName={sectionName} onEditPreferences={onEditPreferences} onClose={() => setSettingsOpen(null)} />
        )} />
      <footer className="page-width app-footer">
        <span>{personal?.timetable.metadata.institution ?? 'IILM University · School of Computer Science & Engineering'}</span>
        <div>
          <button type="button" onClick={() => setLegal('terms')}>Terms</button>
          <button type="button" onClick={() => setLegal('privacy')}>Privacy</button>
        </div>
      </footer>
      <LegalModal type={legal} onClose={() => setLegal(null)} />
    </>
  );
}

interface WorkspaceProps {
  initialData: BootstrapData;
  personal: ParsedTimetable | null;
  sourceKey: string;
  showRooms: boolean;
  sourceLabel: string;
  externalStale: boolean;
  view: CampusView;
  onNavigate: ViewLink;
  onOpenSource: () => void;
  sourceRestored: boolean;
  renderSettings: (sectionName: string | undefined, onEditPreferences: () => void) => ReactNode;
}

function Workspace({ initialData, personal, sourceKey, showRooms, sourceLabel, externalStale, view, onNavigate, onOpenSource,
  sourceRestored, renderSettings }: WorkspaceProps) {
  const [snapshot, setSnapshot] = useState(initialData);
  const [now, setNow] = useState(initialData.serverTime);
  const [profile, setProfile] = useState<StudentProfile>(EMPTY_PROFILE);
  const [setupMode, setSetupMode] = useState<'welcome' | 'edit' | null>(null);
  const [draftSectionId, setDraftSectionId] = useState('');
  const [draftAnswers, setDraftAnswers] = useState<PreferenceAnswers>({});
  const profileRestored = useRef(false);
  const [roomSelection, setRoomSelection] = useState<{ day: number; period: number } | null>(null);
  const [roomFilters, setRoomFilters] = useState(DEFAULT_ROOM_FILTERS);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const sectionKey = personal ? 'campushelper_batch:' + sourceKey : 'campushelper_batch';
  const profileKey = 'freeperiod_student:' + sourceKey;
  const isPersonal = Boolean(personal);
  const onlySection = isPersonal && initialData.classes.length === 1 ? initialData.classes[0].name : '';
  const hasSections = initialData.classes.length > 0;

  useEffect(() => {
    if (!sourceRestored || profileRestored.current) return;
    profileRestored.current = true;
    let saved: StudentProfile | null = null;
    let legacySection = '';
    let setupSeen = false;
    try {
      legacySection = localStorage.getItem(sectionKey) ?? '';
      setupSeen = localStorage.getItem(SETUP_SEEN_KEY) === '1';
      const stored = localStorage.getItem(profileKey);
      if (stored) {
        const parsed: StudentProfile = JSON.parse(stored);
        if (typeof parsed.section === 'string' && parsed.answers && typeof parsed.answers === 'object') saved = parsed;
      }
    } catch {
      // The timetable still works when storage is unavailable.
    }
    const startingProfile = saved ?? { section: legacySection || onlySection, answers: {} };
    setProfile(startingProfile);
    if (!isPersonal && hasSections && !setupSeen && !saved && !startingProfile.section) setSetupMode('welcome');
  }, [hasSections, isPersonal, onlySection, profileKey, sectionKey, sourceRestored]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let lastAttempt = Date.now();
    let refresh: AbortController | null = null;
    let clockAnchor = { serverTime: initialData.serverTime, browserTime: performance.now() };
    let refreshInterval = initialData.metadata.isFallback ? 60_000 : REFRESH_MS;

    async function refreshSnapshot() {
      if (refresh || Date.now() - lastAttempt < refreshInterval) return;
      lastAttempt = Date.now();
      const controller = new AbortController();
      refresh = controller;
      try {
        const response = await fetch('/api/bootstrap?batchId=', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Timetable refresh failed.');
        const next: BootstrapData = await response.json();
        if (!controller.signal.aborted) {
          clockAnchor = { serverTime: next.serverTime, browserTime: performance.now() };
          refreshInterval = next.metadata.isFallback ? 60_000 : REFRESH_MS;
          setSnapshot(next);
          setRefreshFailed(false);
          tick();
        }
      } catch {
        if (!controller.signal.aborted) setRefreshFailed(true);
      } finally {
        refresh = null;
      }
    }

    function tick() {
      clearTimeout(timer);
      const time = isPersonal ? Date.now() : clockAnchor.serverTime + performance.now() - clockAnchor.browserTime;
      setNow(time);
      if (!isPersonal && !document.hidden) void refreshSnapshot();
      timer = setTimeout(tick, 60_000 - (time % 60_000) + 20);
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearTimeout(timer);
      refresh?.abort();
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [initialData.serverTime, initialData.metadata.isFallback, isPersonal]);

  const activeSnapshot = personal ? initialData : snapshot;
  const { days, periods, classes, metadata } = activeSnapshot;
  const campus = getCampusSchedule(days, periods, now, metadata.validity, metadata.timeZone);
  const section = classes.find((item) => item.name === profile.section || item.id === profile.section);
  const selectedDay = days.find((item) => item.index === roomSelection?.day) ?? campus.roomSlot.day;
  const selectedPeriod = periods.find((item) => item.number === roomSelection?.period) ?? campus.roomSlot.period;
  const viewingCurrent = campus.today?.index === selectedDay.index && campus.activePeriod?.number === selectedPeriod.number;
  const snapshotRooms = selectedDay.index === activeSnapshot.initialDayIndex && selectedPeriod.number === activeSnapshot.initialPeriodNum
    ? activeSnapshot.initialAvailability
    : null;
  const localRooms = useMemo(() => personal && showRooms ? serializeAvailability(getAvailability(personal, {
    dayIndex: selectedDay.index, periodNumber: selectedPeriod.number,
  })) : null, [personal, selectedDay.index, selectedPeriod.number, showRooms]);
  const localClass = useMemo(() => personal && section ? getClassTimetable(personal, section.id) : null, [personal, section]);
  const version = [metadata.fetchedAt, metadata.isFallback].join(':');
  const roomResource = useResource<ApiResponseFreeRooms>(
    !personal && showRooms ? roomsUrl(selectedDay.index, selectedPeriod.number) : null, version, localRooms ?? snapshotRooms,
  );
  const classResource = useResource<ClassTimetableResult>(
    !personal && section ? '/api/class-timetable?classId=' + encodeURIComponent(section.id) : null, version, localClass,
  );
  const personalization = useMemo(() => classResource.data ? personalizeTimetable(classResource.data, profile.answers) : null,
    [classResource.data, profile.answers]);
  const personalSchedule = personalization?.schedule ?? null;
  const unselected = personalization?.questions.some((question) => !question.options.some((option) => option.value === profile.answers[question.id])) ?? false;
  const draftSection = classes.find((item) => item.id === draftSectionId);
  const localDraft = useMemo(() => personal && draftSection ? getClassTimetable(personal, draftSection.id) : null, [personal, draftSection]);
  const draftResource = useResource<ClassTimetableResult>(
    !personal && setupMode && draftSection ? '/api/class-timetable?classId=' + encodeURIComponent(draftSection.id) : null,
    version, localDraft ?? (draftSection && draftSection.id === section?.id ? classResource.data : null),
  );
  const currentClasses = personalSchedule ? getCurrentClasses(personalSchedule, campus) : [];

  function saveProfile(next: StudentProfile) {
    setProfile(next);
    try {
      localStorage.setItem(profileKey, JSON.stringify(next));
    } catch {
      // Selection works for this visit without storage.
    }
  }

  function openSetup() {
    setDraftSectionId(section?.id ?? '');
    setDraftAnswers(profile.answers);
    setSetupMode('edit');
  }

  function closeSetup() {
    if (setupMode === 'welcome') {
      try { localStorage.setItem(SETUP_SEEN_KEY, '1'); } catch { /* The setup can still close. */ }
    }
    setSetupMode(null);
  }

  return (
    <>
      <main className="page-width campus-main" id="workspace-main" tabIndex={-1}>
        <p className="campus-context">
          <span>{personal ? metadata.institution : 'IILM University · Greater Noida'}</span>
          {metadata.timeZone && <span className="campus-time" title={metadata.timeZone}><time>{campus.clock.time}</time>{metadata.timeZone === 'Asia/Kolkata' && ' IST'}</span>}
        </p>
        {!showRooms && <p className="schedule-only-note">
          {sourceLabel === 'PDF timetable' ? 'Room availability requires a PDF covering all bookings for its listed rooms.'
            : 'This public EduPage timetable provides class schedules. Room availability requires public room schedules.'}
        </p>}
        <div hidden={view !== 'my-timetable'}>
          <BatchSchedule
            key={section?.id ?? 'unselected'} campus={campus} days={days} classes={classes} section={section}
            onOpenSetup={openSetup} schedule={personalSchedule} loading={classResource.loading}
            error={classResource.error} onRetry={classResource.retry} savedSource={metadata.isFallback || refreshFailed || externalStale}
            incomplete={unselected} onOpenSource={onOpenSource}
          />
        </div>
        {showRooms && <div hidden={view !== 'room-finder'}>
          <div className="rooms-workspace">
          <FilterBar
            days={days} periods={periods} day={selectedDay} period={selectedPeriod}
            onSelect={(day, period) => setRoomSelection({ day, period })}
            following={!roomSelection} onFollow={() => setRoomSelection(null)}
            viewingCurrent={viewingCurrent} followLabel={campus.activePeriod ? 'Now' : campus.nextSlot ? 'Next slot' : 'Reset slot'}
            availability={roomResource.data} loading={roomResource.loading}
            error={roomResource.error} onRetry={roomResource.retry}
            savedSource={metadata.isFallback || Boolean(roomResource.data?.metadata.isFallback)}
            refreshFailed={refreshFailed || externalStale}
            sourceLabel={sourceLabel}
            filters={roomFilters} onChangeFilters={setRoomFilters}
            campusCard={<MobileCampusCard campus={campus} periods={periods} now={now} timeZone={metadata.timeZone}
              sectionName={section?.name} schedule={personalSchedule} incomplete={unselected} classError={classResource.error}
              onRetry={classResource.retry} onOpenSetup={openSetup} canSetUp={classes.length > 0}
              savedSource={metadata.isFallback || refreshFailed || externalStale} />}
            upcoming={Boolean(campus.nextSlot)}
            recommendation={viewingCurrent && roomResource.data && currentClasses.length > 0 && <NearbyRoom
              key={`${section?.id}:${campus.clock.date}:${campus.activePeriod?.number}`}
              availability={roomResource.data} currentClasses={currentClasses} />}
          />
          <aside className="rooms-companion" aria-labelledby="rooms-companion-title">
            <h2 id="rooms-companion-title">My timetable</h2>
            {section && <p className="companion-section">{section.name}</p>}
            {personalSchedule ? <TimetableGlance campus={campus} schedule={personalSchedule} incomplete={unselected} />
              : <p className="companion-hint">{section ? classResource.error ? 'Timetable unavailable.' : 'Loading your classes…'
                : 'See your next class, room, and weekly schedule.'}</p>}
            <a href="#my-timetable" onClick={(event) => onNavigate(event, 'my-timetable')}>
              {section ? 'Open timetable' : 'Set up my timetable'} <span aria-hidden="true">→</span>
            </a>
          </aside>
          </div>
        </div>}
        {setupMode && <TimetableSetup classes={classes} section={draftSection} timetable={draftResource.data}
          welcome={setupMode === 'welcome'}
          answers={draftAnswers} hadProfile={Boolean(profile.section)} loading={draftResource.loading}
          error={draftResource.error} onRetry={draftResource.retry}
          onSelectSection={(id) => {
            setDraftSectionId(id);
            setDraftAnswers(id === section?.id ? profile.answers : {});
          }}
          onAnswer={(id, value) => setDraftAnswers((previous) => ({ ...previous, [id]: value }))}
          onSave={saveProfile}
          onRemove={() => saveProfile(EMPTY_PROFILE)} onClose={closeSetup} />}
      </main>
      {renderSettings(section?.name, openSetup)}
    </>
  );
}
