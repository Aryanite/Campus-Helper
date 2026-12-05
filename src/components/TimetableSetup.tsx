import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ClassTimetableResult, SchoolClass } from '@/lib/types';
import { personalizeTimetable, type PreferenceAnswers, type StudentProfile } from '@/lib/student-timetable';

interface TimetableSetupProps {
  classes: SchoolClass[];
  section?: SchoolClass;
  timetable: ClassTimetableResult | null;
  answers: PreferenceAnswers;
  hadProfile: boolean;
  welcome: boolean;
  loading: boolean;
  error: boolean;
  onSelectSection: (id: string) => void;
  onAnswer: (id: string, value: string | null) => void;
  onRetry: () => void;
  onSave: (profile: StudentProfile) => void;
  onRemove: () => void;
  onClose: () => void;
}

export function TimetableSetup({
  classes, section, timetable, answers, hadProfile, welcome, loading, error,
  onSelectSection, onAnswer, onRetry, onSave, onRemove, onClose,
}: TimetableSetupProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [editingPreferences, setEditingPreferences] = useState(hadProfile && Boolean(section));
  const [search, setSearch] = useState('');
  const query = sectionSearchKey(search);
  const sections = classes.filter((item) => [item.name, item.short].some((name) => sectionSearchKey(name).includes(query)));
  const canContinue = sections.some((item) => item.id === section?.id);
  const questions = editingPreferences && timetable ? personalizeTimetable(timetable, answers).questions : [];
  const openChoices = questions.filter(({ id, options }) => !options.some(({ value }) => value === answers[id])).length;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      element.showModal();
    }
  }, []);

  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [editingPreferences]);

  function close() {
    onClose();
    requestAnimationFrame(() => {
      if (opener.current?.isConnected && opener.current !== document.body && !opener.current.closest('[hidden]')) {
        opener.current.focus({ preventScroll: true });
      } else {
        document.getElementById('workspace-main')?.focus({ preventScroll: true });
      }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!section) return;
    if (!editingPreferences) {
      if (canContinue) setEditingPreferences(true);
      return;
    }
    if (!timetable || loading || error) return;

    const valid = questions.flatMap(({ id, options }) => {
      const value = answers[id];
      return value === null || options.some((option) => option.value === value) ? [[id, value] as const] : [];
    });
    onSave({ section: section.name, answers: Object.fromEntries(valid) });
    dialog.current?.close();
  }

  return (
    <dialog ref={dialog} className="onboarding-dialog" aria-labelledby="setup-title" onClose={close}>
      <form className="setup-sheet" onSubmit={submit}>
        <header className="setup-sheet-heading">
          <div>
            <h2 id="setup-title" ref={heading} tabIndex={-1}>{editingPreferences ? 'Your timetable choices' : 'Choose your section'}</h2>
            <p>{editingPreferences ? section?.name : welcome ? 'See your current class and room. You can edit your choices in Settings.'
              : 'Start with the section listed by your university.'}</p>
          </div>
          <button className="close-button setup-dismiss" type="button" aria-label="Close timetable setup" onClick={() => dialog.current?.close()}>×</button>
        </header>

        {!editingPreferences && (
          <label className="setup-section-search">
            <span>Search sections</span>
            <input type="search" value={search} placeholder="e.g. 3CSE4" onChange={(event) => {
              setSearch(event.target.value);
              if (content.current) content.current.scrollTop = 0;
            }} />
          </label>
        )}

        <div className="setup-sheet-content" ref={content}>
          {!editingPreferences ? (
            <fieldset className="setup-select-section">
              <legend className="sr-only">Your section</legend>
              {sections.length ? sections.map((item) => (
                <label className="setup-choice" key={item.id}>
                  <input type="radio" name="section" checked={section?.id === item.id} onChange={() => onSelectSection(item.id)} />
                  <span>{item.name}</span>
                </label>
              )) : <p className="setup-state" role="status">No sections match your search.</p>}
            </fieldset>
          ) : error ? (
            <p className="setup-state" role="alert">Couldn’t load timetable choices for {section?.name}.</p>
          ) : loading || !timetable ? (
            <p className="setup-state" role="status">Looking up electives and groups for {section?.name}…</p>
          ) : (
            <>
              <p className="setup-state">{questions.length ? 'Choose the options you take. You can edit these any time in My timetable.'
                : 'There are no elective or group choices for this section.'}</p>
              {questions.map((question) => {
                const response = question.options.find((option) => option.value === answers[question.id]);
                const descriptionId = 'setup-description-' + encodeURIComponent(question.id);
                return (
                  <fieldset className="setup-question" aria-describedby={descriptionId} key={question.id}>
                    <legend>{question.title}</legend>
                    <p id={descriptionId}>{question.description}</p>
                    {question.options.map((option) => (
                      <label className="setup-choice" key={option.value}>
                        <input type="radio" name={question.id} checked={response === option} onChange={() => onAnswer(question.id, option.value)} />
                        <span>{option.label}{option.detail && <small>{option.detail}</small>}</span>
                      </label>
                    ))}
                    <label className="setup-choice setup-choice--defer">
                      <input type="radio" name={question.id} checked={!response} onChange={() => onAnswer(question.id, null)} />
                      <span>Keep all listed classes</span>
                    </label>
                  </fieldset>
                );
              })}
            </>
          )}

          {editingPreferences && hadProfile && (
            <details className="setup-reset">
              <summary>Remove saved setup</summary>
              <p>This clears your saved section, electives, and groups from this browser.</p>
              <button type="button" onClick={() => {
                onRemove();
                dialog.current?.close();
              }}>Remove from this browser</button>
            </details>
          )}
        </div>

        {openChoices > 0 && <p className="setup-open-choices" role="status">
          {openChoices} {openChoices === 1 ? 'choice keeps' : 'choices keep'} all listed classes.
        </p>}
        <footer className="setup-sheet-actions">
          {editingPreferences
            ? <button className="setup-secondary" type="button" onClick={() => setEditingPreferences(false)}>Change section</button>
            : <button className="setup-secondary" type="button" onClick={() => dialog.current?.close()}>{welcome ? 'Set up later' : 'Cancel'}</button>}
          {editingPreferences && error ? <button className="source-apply" type="button" onClick={onRetry}>Try again</button>
            : <button className="source-apply" type="submit" disabled={editingPreferences ? loading || !timetable : !canContinue}>
              {editingPreferences ? 'Save timetable' : 'Continue'}
            </button>}
        </footer>
      </form>
    </dialog>
  );
}

function sectionSearchKey(value: string) {
  return value.toLowerCase().trim().replace(/[\s-]+/g, '');
}
