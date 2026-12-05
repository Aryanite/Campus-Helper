export function CommandHeader() {
  return (
    <header className="site-header">
      <div className="page-width header-inner">
        <a href="#" className="wordmark">
          <span className="wordmark-icon" aria-hidden="true"><i /><i /><i /></span>
          Free Period<span className="wordmark-stop">.</span>
        </a>
        <nav aria-label="On this page">
          <a href="#room-finder">Room finder</a>
          <a href="#my-timetable">My timetable</a>
        </nav>
      </div>
    </header>
  );
}
