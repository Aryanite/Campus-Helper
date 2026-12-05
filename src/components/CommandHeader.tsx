export function CommandHeader({ showRooms, onSources }: { showRooms: boolean; onSources: () => void }) {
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
        <button type="button" className="source-trigger" onClick={onSources} aria-haspopup="dialog">Timetable source</button>
      </div>
    </header>
  );
}
