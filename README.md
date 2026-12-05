# Free Period

Free Period is a room finder and section timetable for the School of Computer Science and Engineering at IILM University, Greater Noida. It uses the regular timetable published in EduPage.

## What students can do

- **Find a room** by day, period, or building. The room finder follows the current period by default, previews the next scheduled slot between periods, and keeps a manually chosen slot until you return to **Now** or **Next slot**.
- **Check your classes** with the first-visit setup. Pick a section and the electives, lab groups, and training choices published for it. Your choices stay in this browser and apply to the current, upcoming, and weekly class views. Change them under **Settings → Timetable preferences**. On mobile, the Rooms screen shows campus time, the current period, and your class and room.
- **Check the campus clock** in India Standard Time. The app updates while open and uses the published timetable dates for current and next classes.
- **Keep browsing when EduPage is unavailable.** A saved timetable is labeled in the room finder. A room marked free has no scheduled class for that slot. Access and same-day changes depend on the university.

## Use another university’s timetable

Open **Settings**, select **Timetable source**, and choose the campus time zone.

- **EduPage link.** Paste a public HTTPS link on the school’s edupage.org domain. The app uses the regular timetable selected by the school, or the published edition identified by the link. The app refreshes the connected timetable while the page is open. The room finder requires public room schedules.
- **PDF timetable.** Upload a text-based PDF, then check the suggested rows against the document. Add or correct rows using `Day | Start | End | Subject | Section | Room | Teacher`. Table-style PDFs and some weekly grids can be read automatically. Scanned or unusual layouts can be entered by hand in the same editor. The file and reviewed rows stay in your browser.

Leave room coverage off if your PDF contains only your section’s classes. Turn it on only when the PDF covers all bookings for its listed rooms. **Switch to IILM University** returns to the default source.

---
## Discovery & Reverse-Engineering of EduPage DBI Structure

The application connects to the official EduPage endpoint:
```http
POST https://iilmgn.edupage.org/timetable/server/regulartt.js?__func=regularttGetData
```
with request payload:
```json
{
  "__args": [null, "37"],
  "__gsh": "00000000"
}
```

### Authentication & Session Handshake
Direct unauthenticated POST requests are rejected with `{"reload": true}`. However, an anonymous GET request to `https://iilmgn.edupage.org/timetable/` establishes a valid guest session and returns standard cookies. By relaying this session cookie on the server proxy, the timetable database is retrieved **without requiring any hard-coded or private user credentials**.

### Relational Database Model (`dbiAccessorRes.tables`)
The response contains an aSc Timetables relational database with 23 tables:
* `periods` (9 rows): Defines start and end times (`09:00 - 09:55` up to `16:20 - 17:15`).
* `days` (6 rows): Monday (0) through Saturday (5).
* `classrooms` (85 rows): Physical room IDs, names (`EB 201`, `EB 204`, `Apple Lab`), and buildings.
* `classes` (137 rows): Student sections (`2CSE1`–`2CSE25`, `3CSE1`–`3CSE20`, `4CSE`).
* `subjects` (155 rows): Course titles and short codes.
* `teachers` (293 rows): Faculty names.
* `lessons` (1,298 rows): Curriculum links defining `subjectid`, `teacherids`, `classids`, and **`durationperiods`** (lesson duration).
* `cards` (2,773 rows): Timetable grid placements specifying:
  - `lessonid`: Foreign key to `lessons`.
  - `period`: Start period number (e.g. `"3"`).
  - `days`: 6-character bitmask (e.g. `"100000"` = Monday, `"001000"` = Wednesday).
  - `classroomids`: Assigned physical room IDs (`["*20"]`).

### Multi-Period Lesson Expansion
Lessons spanning multiple consecutive periods (474 lessons in the university schedule) have `durationperiods > 1`.
If a card begins at `period: 6` with `durationperiods: 2`, the room is marked occupied in **both Period 6 and Period 7**.

### Reference Integrity
All placed cards reference valid entities:
* **Unresolved Classroom IDs: 0**
* **Unresolved Subject IDs: 0**
* **Unresolved Class IDs: 0**
* **Unresolved Period IDs: 0**

---

## API Documentation

### 1. `GET /api/free-rooms`
Calculates room availability for a given day and period.
* **Query Parameters**:
  - `day`: Day index (`0` for Monday, `1` for Tuesday, ..., `5` for Saturday)
  - `period`: Period number (`1` to `9`)
  - `search`: (Optional) Room name filter
  - `building`: (Optional) Building filter (`engineering`, `foundation`, `law`, `labs`)
* **Response**:
```json
{
  "day": "Monday",
  "dayIndex": 0,
  "period": { "number": 3, "name": "3", "start": "10:50", "end": "11:45" },
  "totalClassrooms": 85,
  "freeCount": 28,
  "occupiedCount": 57,
  "freeRooms": [
    { "id": "*4", "name": "EB 204", "short": "EB 204", "building": "Engineering Block (EB)" }
  ],
  "occupiedRooms": [
    {
      "id": "*1",
      "name": "EB 201",
      "class": "4CSE-1",
      "subject": "Industrial Training (JAVA)",
      "teacher": "Trainer1",
      "startPeriod": 1,
      "duration": 3
    }
  ]
}
```

### 2. `GET /api/now`
Returns the active period, room availability, and next scheduled period in campus time. The optional time query accepts epoch milliseconds or ISO date and time with a timezone.

### 3. `GET /api/class-timetable?classId=<id or name>`
Returns the complete weekly schedule for a specified class batch (e.g., `2CSE13`).

### 4. `POST /api/refresh`
Forces an immediate cache invalidation and re-fetches live data from EduPage.

### 5. `GET /api/debug`
Returns comprehensive parser diagnostics, record counts, and data integrity metrics.

---

## Setup & Running Locally

### Prerequisites
* Node.js 20.19+, or 22.13 and later
* npm

### Installation
```bash
# Clone or navigate to the repository directory
cd "d:/Free Period"

# Install dependencies
npm ci

# Copy environment settings
cp .env.example .env.local  # Optional overrides for the default EduPage source
```

### Running Tests
Run the timetable fixture checks and the campus clock, class, room, and cache regressions.
```bash
npm test
```

### Starting the Application
```bash
# Development mode
npm run dev

# Production build & start
npm run build
npm run start
```
Open `http://localhost:3000` in any browser or mobile device.
