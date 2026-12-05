export function CommandHeader({ showRooms, onSettings }: { showRooms: boolean; onSettings: () => void }) {
  return (
    <header className="site-header">
      <div className="page-width header-inner">
        <a href="#" className="wordmark">
          <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
          Free Period<span className="wordmark-stop">.</span>
        </a>
        <nav aria-label="On this page">
          {showRooms && <a href="#room-finder">Room finder</a>}
          <a href="#my-timetable">My timetable</a>
        </nav>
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
