'use client';

import { useEffect, useState } from 'react';
import { getCampusSchedule } from '@/lib/campus-clock';
import type { ApiResponseFreeRooms, BootstrapData, ClassTimetableResult } from '@/lib/types';
import { CommandHeader } from '@/components/CommandHeader';
import { LivePulseStrip } from '@/components/LivePulseStrip';
import { FilterBar } from '@/components/FilterBar';
import { BatchSchedule } from '@/components/BatchSchedule';
import { LegalModal } from '@/components/LegalModal';

type Resource<T> = { data: T | null; error: boolean; loading: boolean; retry: () => void };
const REFRESH_MS = 5 * 60_000;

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
  const [snapshot, setSnapshot] = useState(initialData);
  const [now, setNow] = useState(initialData.serverTime);
  const [savedSection, setSavedSection] = useState('');
  const [roomSelection, setRoomSelection] = useState<{ day: number; period: number } | null>(null);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  useEffect(() => {
    try {
      const value = localStorage.getItem('campushelper_batch');
      if (value) setSavedSection(value);
    } catch {
      // The timetable still works when storage is unavailable.
    }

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
      const time = clockAnchor.serverTime + performance.now() - clockAnchor.browserTime;
      setNow(time);
      if (!document.hidden) void refreshSnapshot();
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
  }, [initialData.serverTime, initialData.metadata.isFallback]);

  const { days, periods, classes, metadata } = snapshot;
  const campus = getCampusSchedule(days, periods, now, metadata.validity);
  const section = classes.find((item) => item.name === savedSection || item.id === savedSection);
  const selectedDay = days.find((item) => item.index === roomSelection?.day) ?? campus.roomSlot.day;
  const selectedPeriod = periods.find((item) => item.number === roomSelection?.period) ?? campus.roomSlot.period;
  const viewingCurrent = campus.today?.index === selectedDay.index && campus.activePeriod?.number === selectedPeriod.number;
  const snapshotRooms = selectedDay.index === snapshot.initialDayIndex && selectedPeriod.number === snapshot.initialPeriodNum
    ? snapshot.initialAvailability
    : null;
  const version = [metadata.fetchedAt, metadata.isFallback].join(':');
  const roomResource = useResource<ApiResponseFreeRooms>(
    '/api/free-rooms?day=' + selectedDay.index + '&period=' + selectedPeriod.number, version, snapshotRooms,
  );
  const classResource = useResource<ClassTimetableResult>(
    section ? '/api/class-timetable?classId=' + encodeURIComponent(section.id) : null, version,
  );

  function selectSection(name: string) {
    setSavedSection(name);
    try {
      if (name) localStorage.setItem('campushelper_batch', name);
      else localStorage.removeItem('campushelper_batch');
    } catch {
      // Selection works for this visit without storage.
    }
  }

  return (
    <>
      <a href="#room-finder" className="skip-link">Skip to room finder</a>
      <CommandHeader />
      <main className="page-width">
        <LivePulseStrip campus={campus} periods={periods} />
        <div className="workspace">
          <BatchSchedule
            campus={campus} days={days} classes={classes} section={section}
            onSelect={selectSection} schedule={classResource.data} loading={classResource.loading}
            error={classResource.error} onRetry={classResource.retry} savedSource={metadata.isFallback || refreshFailed}
          />
          <FilterBar
            days={days} periods={periods} day={selectedDay} period={selectedPeriod}
            onSelect={(day, period) => setRoomSelection({ day, period })}
            following={!roomSelection} onFollow={() => setRoomSelection(null)}
            viewingCurrent={viewingCurrent} followLabel={campus.activePeriod ? 'Now' : campus.nextSlot ? 'Next slot' : 'Reset slot'}
            availability={roomResource.data} loading={roomResource.loading}
            error={roomResource.error} onRetry={roomResource.retry}
            savedSource={metadata.isFallback || Boolean(roomResource.data?.metadata.isFallback)}
            refreshFailed={refreshFailed}
          />
        </div>
      </main>
      <footer className="page-width app-footer">
        <span>IILM University · School of Computer Science &amp; Engineering</span>
        <div>
          <button type="button" onClick={() => setLegal('terms')}>Terms</button>
          <button type="button" onClick={() => setLegal('privacy')}>Privacy</button>
        </div>
      </footer>
      <LegalModal type={legal} onClose={() => setLegal(null)} />
    </>
  );
}
