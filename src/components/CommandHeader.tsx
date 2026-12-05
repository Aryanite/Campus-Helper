import type { MouseEvent } from 'react';

export type CampusView = 'room-finder' | 'my-timetable';
export type ViewLink = (event: MouseEvent<HTMLAnchorElement>, view: CampusView) => void;

export function CommandHeader({ showRooms, view, onNavigate, onSettings }: {
  showRooms: boolean;
  view: CampusView;
  onNavigate: ViewLink;
  onSettings: () => void;
}) {
  const home = showRooms ? 'room-finder' : 'my-timetable';
  return (
    <header className="site-header">
      <div className="page-width header-inner">
        <a href={'#' + home} className="wordmark" onClick={(event) => onNavigate(event, home)}>
          <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
          Free Period<span className="wordmark-stop">.</span>
        </a>
        {showRooms && <nav className="campus-nav" aria-label="Main navigation">
          <a href="#room-finder" aria-current={view === 'room-finder' ? 'page' : undefined}
            onClick={(event) => onNavigate(event, 'room-finder')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M6 20V5h12v15M10 20v-5h4v5M9 9h1m4 0h1" /></svg>
            <span>Rooms</span>
          </a>
          <a href="#my-timetable" aria-current={view === 'my-timetable' ? 'page' : undefined}
            onClick={(event) => onNavigate(event, 'my-timetable')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="2" /><path d="M4 10h16M8 4v4m8-4v4m-8 6h2m4 0h2m-8 3h2" /></svg>
            <span>My timetable</span>
          </a>
        </nav>}
        <button type="button" className="settings-trigger" onClick={onSettings} aria-haspopup="dialog" aria-label="Settings" title="Settings">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true">
            <path strokeLinejoin="round" d="m10 3-.5 2.5-1.5.9-2.5-.8-2 3.4 1.9 1.8v1.9l-1.9 1.8 2 3.4 2.5-.8 1.5.9.5 2.5h4l.5-2.5 1.5-.9 2.5.8 2-3.4-1.9-1.8v-1.9l1.9-1.8-2-3.4-2.5.8-1.5-.9L14 3z" />
            <circle cx="12" cy="11.8" r="3" />
          </svg>
        </button>
      </div>
    </header>
  );
}
