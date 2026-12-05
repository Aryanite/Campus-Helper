'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { getCampusSchedule, isTimeZone } from '@/lib/campus-clock';
import { getAvailability, getBootstrapData, getClassTimetable, serializeAvailability } from '@/lib/availability-engine';
import { getCurrentClasses } from '@/lib/class-agenda';
import { parseEduPageResponse, type ParsedTimetable } from '@/lib/edupage-parser';
import { connectEduPage, SOURCE_STORAGE_KEY, type ImportedTimetable } from '@/lib/timetable-source';
import type { ApiResponseFreeRooms, BootstrapData, ClassTimetableResult } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { LivePulseStrip } from '@/components/LivePulseStrip';
import { DEFAULT_ROOM_FILTERS, FilterBar } from '@/components/FilterBar';
import { BatchSchedule } from '@/components/BatchSchedule';
import { LegalModal } from '@/components/LegalModal';
import { SettingsDialog } from '@/components/SettingsDialog';

type Resource<T> = { data: T | null; error: boolean; loading: boolean; retry: () => void };
const REFRESH_MS = 5 * 60_000;
const DEFAULT_SOURCE_KEY = 'freeperiod_use_iilm';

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
  const [savedSource, setSavedSource] = useState<ImportedTimetable | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sourceMessage, setSourceMessage] = useState('');
  const [externalStale, setExternalStale] = useState(false);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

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
  const sourceKey = personal && source ? source.link ?? 'pdf:' + source.fetchedAt : 'iilm';

  function applySource(next: ImportedTimetable | null) {
    setSource(next);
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
      <a href={showRooms ? '#room-finder' : '#my-timetable'} className="skip-link">
        {showRooms ? 'Skip to room finder' : 'Skip to my timetable'}
      </a>
      <CommandHeader showRooms={showRooms} onSettings={() => setSettingsOpen(true)} />
      {sourceMessage && <p className="page-width source-notice" role="status">{sourceMessage}</p>}
      <Workspace key={sourceKey} initialData={personal?.snapshot ?? initialData} personal={personal?.timetable ?? null}
        sourceKey={sourceKey} showRooms={showRooms} sourceLabel={personal && source?.kind === 'pdf' ? 'PDF timetable' : 'EduPage timetable'}
        externalStale={externalStale} />
      <footer className="page-width app-footer">
        <span>{personal?.timetable.metadata.institution ?? 'IILM University · School of Computer Science & Engineering'}</span>
        <div>
          <button type="button" onClick={() => setLegal('terms')}>Terms</button>
          <button type="button" onClick={() => setLegal('privacy')}>Privacy</button>
        </div>
      </footer>
      <LegalModal type={legal} onClose={() => setLegal(null)} />
      {settingsOpen && <SettingsDialog source={savedSource} active={Boolean(personal)} onApply={applySource}
        institution={personal?.timetable.metadata.institution ?? 'IILM University'} onClose={() => setSettingsOpen(false)} />}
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
}

function Workspace({ initialData, personal, sourceKey, showRooms, sourceLabel, externalStale }: WorkspaceProps) {
  const [snapshot, setSnapshot] = useState(initialData);
  const [now, setNow] = useState(initialData.serverTime);
  const [savedSection, setSavedSection] = useState('');
  const [roomSelection, setRoomSelection] = useState<{ day: number; period: number } | null>(null);
  const [roomFilters, setRoomFilters] = useState(DEFAULT_ROOM_FILTERS);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const sectionPicker = useRef<HTMLButtonElement>(null);
  const sectionKey = personal ? 'campushelper_batch:' + sourceKey : 'campushelper_batch';
  const isPersonal = Boolean(personal);
  const onlySection = isPersonal && initialData.classes.length === 1 ? initialData.classes[0].name : '';

  useEffect(() => {
    let stored = '';
    try {
      stored = localStorage.getItem(sectionKey) ?? '';
    } catch {
      // The timetable still works when storage is unavailable.
    }
    setSavedSection(stored || onlySection);
  }, [sectionKey, onlySection]);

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
  const section = classes.find((item) => item.name === savedSection || item.id === savedSection);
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
  const liveDay = campus.today?.index;
  const livePeriod = campus.activePeriod?.number;
  const separateLiveSlot = showRooms && !viewingCurrent && liveDay !== undefined && livePeriod !== undefined;
  const liveSeed = separateLiveSlot && liveDay === activeSnapshot.initialDayIndex && livePeriod === activeSnapshot.initialPeriodNum
    ? activeSnapshot.initialAvailability : null;
  const localLiveRooms = useMemo(() => personal && separateLiveSlot ? serializeAvailability(getAvailability(personal, {
    dayIndex: liveDay, periodNumber: livePeriod,
  })) : null, [personal, separateLiveSlot, liveDay, livePeriod]);
  const backgroundLive = useResource<ApiResponseFreeRooms>(
    separateLiveSlot && !personal ? roomsUrl(liveDay, livePeriod) : null, version, localLiveRooms ?? liveSeed,
  );
  const liveRooms = separateLiveSlot ? backgroundLive : roomResource;
  const currentClasses = classResource.data ? getCurrentClasses(classResource.data, campus) : [];

  function browseLiveRooms() {
    setRoomSelection(null);
    setRoomFilters(DEFAULT_ROOM_FILTERS);
  }

  function selectSection(name: string) {
    setSavedSection(name);
    try {
      if (name) localStorage.setItem(sectionKey, name);
      else localStorage.removeItem(sectionKey);
    } catch {
      // Selection works for this visit without storage.
    }
  }

  return (
      <main className="page-width">
        <LivePulseStrip campus={campus} periods={periods} institution={personal ? metadata.institution : undefined}
          timeZone={metadata.timeZone} hasRoomFinder={showRooms} now={now}
          contextKey={[section?.id, liveDay, livePeriod].join(':')}
          liveRoom={showRooms ? {
            availability: liveRooms.data, currentClasses, hasSection: Boolean(section), loadingClass: classResource.loading,
            classError: classResource.error, loadingRooms: liveRooms.loading, roomError: liveRooms.error,
            savedSource: Boolean(liveRooms.data && (liveRooms.data.metadata.isFallback || refreshFailed || externalStale)),
            onChooseSection: () => sectionPicker.current?.click(), onBrowseRooms: browseLiveRooms, onRetryRooms: liveRooms.retry,
          } : null} />
        {!showRooms && <p className="schedule-only-note">
          {sourceLabel === 'PDF timetable' ? 'Room availability requires a PDF covering all bookings for its listed rooms.'
            : 'This public EduPage timetable provides class schedules. Room availability requires public room schedules.'}
        </p>}
        <div className={showRooms ? 'workspace' : 'workspace workspace--schedule'}>
          <BatchSchedule
            campus={campus} days={days} classes={classes} section={section}
            onSelect={selectSection} schedule={classResource.data} loading={classResource.loading}
            error={classResource.error} onRetry={classResource.retry} savedSource={metadata.isFallback || refreshFailed || externalStale}
            expandWeek={!showRooms} sectionPickerRef={sectionPicker}
          />
          {showRooms && <FilterBar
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
          />}
        </div>
      </main>
  );
}
