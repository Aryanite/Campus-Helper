import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { CAMPUS_TIME_ZONE, isTimeZone, WEEKDAYS } from '@/lib/campus-clock';
import { makePdfTimetable, parseReviewedRows, REVIEW_FORMAT, suggestPdfRows } from '@/lib/pdf-timetable';
import { connectEduPage } from '@/lib/timetable-source';
import type { ImportedTimetable } from '@/lib/timetable-source';

interface SettingsDialogProps {
  source: ImportedTimetable | null;
  active: boolean;
  institution: string;
  startAtSource?: boolean;
  sectionName?: string;
  onEditPreferences: () => void;
  onApply: (source: ImportedTimetable | null) => void;
  onClose: () => void;
}

export function SettingsDialog({ source, active, institution, startAtSource = false, sectionName, onEditPreferences, onApply, onClose }: SettingsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const controller = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const zoneControl = useRef<HTMLDetailsElement>(null);
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const editingPreferences = useRef(false);
  const [showSource, setShowSource] = useState(startAtSource);
  const [mode, setMode] = useState<'edupage' | 'pdf'>(source?.kind ?? 'edupage');
  const [link, setLink] = useState(source?.link ?? '');
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [timeZone, setTimeZone] = useState(source?.timeZone ?? (browserZone === 'Asia/Calcutta' ? CAMPUS_TIME_ZONE : browserZone));
  const [school, setSchool] = useState(source?.kind === 'pdf'
    ? String(source.raw.r.dbiAccessorRes.tables.find((table) => table.id === 'globals')?.data_rows[0]?.reg_name ?? '') : '');
  const [defaultSection, setDefaultSection] = useState('');
  const [rows, setRows] = useState(source?.reviewText ?? '');
  const [showReview, setShowReview] = useState(Boolean(source?.reviewText));
  const [fileName, setFileName] = useState('');
  const [extracted, setExtracted] = useState('');
  const [roomCoverage, setRoomCoverage] = useState(source?.kind === 'pdf' && source.roomCoverage);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const zones = new Set([CAMPUS_TIME_ZONE, ...(Intl.supportedValuesOf?.('timeZone') ?? [])]);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      element.showModal();
    }
    return () => controller.current?.abort();
  }, []);

  useEffect(() => {
    title.current?.focus();
  }, [showSource]);

  function backToSettings() {
    controller.current?.abort();
    setError('');
    setBusy(false);
    setShowSource(false);
  }

  function apply(next: ImportedTimetable | null) {
    onApply(next);
    dialog.current?.close();
  }

  function selectMode(next: 'edupage' | 'pdf') {
    setMode(next);
    setError('');
    setMessage('');
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    setFileName(file.name);
    setRows('');
    setExtracted('');
    setShowReview(false);
    setRoomCoverage(false);
    setError('');
    setMessage('');
    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    try {
      const { readPdfTimetable } = await import('@/lib/pdf-reader');
      const lines = await readPdfTimetable(file);
      if (request.signal.aborted) return;
      const suggestions = suggestPdfRows(lines);
      setExtracted(lines.map((cells) => cells.map(({ text }) => text).join(' | ')).join('\n'));
      if (suggestions) {
        setRows(suggestions);
        const count = suggestions.split('\n').length;
        setMessage(count + (count === 1 ? ' suggested class.' : ' suggested classes.') + ' Compare the rows with your PDF before applying.');
      } else {
        setMessage(lines.length
          ? 'This layout needs manual review. Copy the extracted text below and enter one class per row.'
          : 'This PDF has no readable text. You can enter the timetable rows manually from the original.');
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        const detail = failure instanceof Error && /(?:15 MB|50 pages)/.test(failure.message) ? failure.message : '';
        setError(detail || 'Couldn’t read this PDF. Try a text-based copy, or enter the rows manually.');
      }
    } finally {
      if (!request.signal.aborted) {
        setShowReview(true);
        setBusy(false);
      }
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const zone = timeZone.trim();
    if (!isTimeZone(zone)) {
      if (zoneControl.current) {
        zoneControl.current.open = true;
        zoneControl.current.querySelector('input')?.focus();
      }
      setError('Choose a valid campus time zone, such as Asia/Kolkata or Europe/London.');
      return;
    }
    if (mode === 'pdf') {
      try {
        const name = school.trim();
        if (!name) throw new Error('Enter your university or school name.');
        const reviewed = parseReviewedRows(rows, defaultSection.trim());
        if (roomCoverage && reviewed.some((row) => !row.room)) {
          throw new Error('Every class needs a room to enable the room finder. Fill in the rooms or clear the room coverage option.');
        }
        const raw = makePdfTimetable(name, reviewed);
        const reviewText = reviewed.map((row) => [WEEKDAYS[row.day], row.start, row.end, row.subject, row.section, row.room, row.teacher].join(' | ')).join('\n');
        apply({ kind: 'pdf', raw, fetchedAt: Date.now(), timeZone: zone, roomCoverage, reviewText });
      } catch (failure) {
        setError((failure as Error).message);
      }
      return;
    }

    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    try {
      const next = await connectEduPage(link, zone, request.signal);
      if (!request.signal.aborted) apply(next);
    } catch (failure) {
      if (!request.signal.aborted) setError((failure as Error).message);
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return (
    <dialog className={showSource ? 'source-dialog' : 'settings-dialog'} ref={dialog} aria-labelledby="settings-title" onClose={() => {
      controller.current?.abort();
      onClose();
      if (editingPreferences.current) {
        onEditPreferences();
        return;
      }
      requestAnimationFrame(() => (returnFocus.current?.isConnected && !returnFocus.current.closest('[hidden]') ? returnFocus.current
        : document.querySelector<HTMLElement>('.campus-main section[id][tabindex]:not([hidden] section)')
          ?? document.querySelector<HTMLButtonElement>('.settings-trigger'))?.focus({ preventScroll: true }));
    }}
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2 id="settings-title" tabIndex={-1} ref={title}>{showSource ? 'Timetable source' : 'Settings'}</h2>
          <button type="button" className="close-button" aria-label={showSource ? 'Close timetable source' : 'Close settings'}
            onClick={() => dialog.current?.close()}>×</button>
        </div>
        {!showSource ? (
          <div className="settings-options">
          <button type="button" className="settings-row" onClick={() => {
            editingPreferences.current = true;
            dialog.current?.close();
          }} aria-labelledby="settings-preferences-label" aria-describedby="settings-preferences-description">
            <span><strong id="settings-preferences-label">Timetable preferences</strong>
              <small id="settings-preferences-description">{sectionName ? sectionName + ' · Edit electives and groups' : 'Choose your section, electives, and groups'}</small></span>
            <span className="detail-toggle" aria-hidden="true" />
          </button>
          <button type="button" className="settings-row" onClick={() => setShowSource(true)}
            aria-labelledby="settings-source-label" aria-describedby="settings-institution">
            <span><strong id="settings-source-label">Timetable source</strong><small id="settings-institution">{institution}</small></span>
            <span className="detail-toggle" aria-hidden="true" />
          </button>
          </div>
        ) : <>
        <button type="button" className="settings-back" onClick={backToSettings}>← Back to settings</button>
        {source && <button type="button" className="use-default" onClick={() => apply(active ? null : source)}>
          {active ? 'Switch to IILM University' : 'Use my saved timetable'}
        </button>}
        <div className="room-modes source-modes" role="group" aria-label="Timetable source type">
          <button type="button" aria-pressed={mode === 'edupage'} disabled={busy} onClick={() => selectMode('edupage')}>EduPage link</button>
          <button type="button" aria-pressed={mode === 'pdf'} disabled={busy} onClick={() => selectMode('pdf')}>PDF timetable</button>
        </div>

        <form className="source-form" onSubmit={submit}>
          {mode === 'edupage' ? (
            <label>Public EduPage link
              <input type="url" value={link} onChange={(event) => setLink(event.target.value)}
                placeholder="https://your-school.edupage.org/timetable/" required maxLength={500} />
              <small>Use a regular timetable students can open without signing in.</small>
            </label>
          ) : (
            <>
              <label>PDF file
                <input type="file" accept=".pdf,application/pdf" disabled={busy} onChange={(event) => {
                  void readFile(event.target.files?.[0]);
                  event.target.value = '';
                }} />
                <small>Text-based PDFs work best. The file stays in this browser.</small>
              </label>
              {fileName && <p className="source-file-name" role="status">{busy ? 'Reading ' : 'Selected file: '}{fileName}</p>}
              {!showReview && !busy && <button type="button" className="quiet-button source-manual" onClick={() => {
                setShowReview(true);
                requestAnimationFrame(() => reviewTitle.current?.focus());
              }}>Enter classes manually</button>}
              {showReview && <div className="source-review">
              <h3 tabIndex={-1} ref={reviewTitle}>Review classes</h3>
              {message && <p className="source-message" role="status">{message}</p>}
              <div className="source-fields">
                <label>University or school<input value={school} onChange={(event) => setSchool(event.target.value)} required maxLength={120} /></label>
                <label>Default section <small>(optional)</small><input value={defaultSection} onChange={(event) => setDefaultSection(event.target.value)} maxLength={100} placeholder="My section" /></label>
              </div>
              <label>Class rows
                <small id="source-row-format">{REVIEW_FORMAT}. Section, room, and teacher are optional.</small>
                <textarea value={rows} onChange={(event) => setRows(event.target.value)} required maxLength={2400000}
                  aria-describedby="source-row-format" placeholder="Monday | 09:00 | 10:00 | Mathematics | Year 1 | B204" rows={6} />
              </label>
              {extracted && (
                <details className="pdf-extracted">
                  <summary>View extracted PDF text</summary>
                  <textarea aria-label="Extracted PDF text" readOnly value={extracted} rows={5} />
                </details>
              )}
              <label className="source-check">
                <input type="checkbox" checked={roomCoverage} onChange={(event) => setRoomCoverage(event.target.checked)} />
                <span>This timetable covers all bookings for its listed rooms<small>Enable the room finder for those rooms.</small></span>
              </label>
              </div>}
            </>
          )}

          <details className="source-timezone" ref={zoneControl}>
            <summary>Campus time zone <span>{timeZone}</span></summary>
            <label>Time zone
              <input value={timeZone} onChange={(event) => setTimeZone(event.target.value)} list="campus-timezone-options"
                placeholder="Asia/Kolkata" maxLength={64} />
              <datalist id="campus-timezone-options">{[...zones].map((zone) => <option key={zone} value={zone} />)}</datalist>
            </label>
          </details>
          {error && <p className="source-error" role="alert">{error}</p>}
          {(mode === 'edupage' || showReview) && <button type="submit" className="source-apply" disabled={busy}>
            {busy ? 'Connecting…' : mode === 'pdf' ? 'Use this timetable' : 'Connect EduPage'}
          </button>}
        </form>
        </>}
      </div>
    </dialog>
  );
}
