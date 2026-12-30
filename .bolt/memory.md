# Project memory

## Product intent & audience

- School administration app (Shiksha-style, "Shiksha Sagar Academy") for managing student fees, receipts, attendance, and dues.
- Three user roles: **Admin**, **Account Staff**, **Attendance Teacher** — role-gated feature visibility (teacher sees only Attendance; Create Receipt, Dashboard, Pending Dues, Settings hidden).
- Attendance WhatsApp guardian notifications are bilingual (Hindi/English) pre-filled messages.

## Brand personality & voice

- Practical, reliable school-ops tool; straightforward, task-focused UI copy.

## Visual design & UX direction

- Lightweight bundle philosophy (~107 kB gzipped); charts are pure SVG/CSS (attendance donut, fee progress bar), no chart/PDF packages.
- Mobile-friendly; data syncs across phones via database with localStorage mirror for offline resilience.
- Patterns in use:
  - Full-screen student profile page: Back button, header status card, SVG donut, fee month grid (JAN–DEC green/red), payment history table, date-wise attendance log (now shows both In and Out times).
  - Two-step attendance flow: pick date/class/teacher (with substitute note) → "Mark Teacher Present & Unlock Class" → student list unlocks; one-tap P/A marking, WhatsApp Guardian buttons, and a blue 1-tap "Departure / Out" button for present students that records `out_time`, shows an out-time badge, and opens a departure WhatsApp message; the arrival message says the child "safely arrived at Shiksha Sagar Academy at [Time]".
  - Role-based navigation gating controls which tabs render.
  - Teacher role in Attendance tab: "+ Add Student" button (pre-set to their class) with edit/delete controls hidden; Admin sees Edit/Delete for every student in Manage Students and on each saved attendance mark.
  - Students auto-discovered from saved attendance/receipts (not in roster) show a small blue "Auto" tag in the roster panel.
- Student Profile uses `min-h-screen overflow-y-auto` with no body scroll lock or fixed height, so it scrolls fully on mobile and desktop.
- Settings save success shows a green confirmation; failures surface the exact database error rather than implying success.

## Decisions, constraints & rationale

- Vite + React framework; TypeScript typecheck + build used as verification gates.
- All React hooks (e.g., `useMemo`) must be explicitly imported from 'react' — a past build broke on missing imports.
- **Storage architecture (critical):** the live database only exposes the `receipts` table. All non-receipt data (students roster, teacher/student attendance incl. `out_time`, and all 3 role credentials) is stored as **hidden sync rows inside the receipts table**, marked with a special internal bill number and filtered out of every receipt list, fee total, dashboard count, and search. Hidden rows are purely additive.
- **Live schema (verified via runtime errors):** actual columns include `bill_no`, `bill_date`, `student_name`, `standard`, `guardian_name`, `fees_paid_months`, `fees_due_months`, `pending_dues_months`, `payment_mode`, `amount_paid`, `remaining_dues`, `total_amount`. There is **no** `months` or `collector_signature` column. `resolveSyncColumns` (shared by all sync paths) probes the live table once per session and auto-detects the paid/dues columns. Lesson: trust runtime errors over assumed schemas; never write to nonexistent columns — unknown columns cause silent DB failure.
- **Signatures:** never sent to the database (no column); stored on-device in localStorage keyed by `bill_no`, shown in Print/Preview and reloaded on edit. Per-device by design; receipt data still syncs.
- **Sync payloads:** hidden sync inserts/updates must use only verified live columns. Reads of roster and attendance fetch fresh rows on every Attendance tab / student profile open so cross-device additions appear immediately.
- **Class normalization:** class filters (marking list, roster panel, saved marks) normalize "Nur"/"Nursery" to the same class; strict exact-class filtering applied everywhere in Attendance.
- **Roster auto-population:** every unique `(student_name, standard)` found in saved student_attendance history or receipts is included in that class's Attendance student list, in addition to `students_roster`.
- **Teacher name input:** "Taking Class By" starts blank (placeholder "Enter your name") and clears when class or date changes; never pre-filled from earlier entries.
- Everything is mirrored to localStorage per device so the app works offline and re-syncs. Departure times save and sync across phones.
- **Credentials sync:** saving any of the 3 passwords in Admin Settings writes to the hidden settings row; Login always fetches the latest row before validating. Never store actual passwords, tokens, or demo credentials in code or memory.
- **Role permissions:** only Admin can edit/delete students, attendance, or receipts. Attendance Teacher can add students to the roster and save today's marks via the unlock flow, but cannot modify past attendance; the full roster manager is Admin-only.
- Share-link helper functions have multiple signatures (single fee-reminder vs mobile-number attendance version); call the correct one per context.
- Data-safety rule: feature updates must never modify or delete saved receipts, roster, or attendance data.

## Open questions & assumptions

- WhatsApp deep-link buttons (arrival and departure) untested in preview; user to verify end-to-end on a phone, especially the new Departure button.
- Cross-phone sync of hidden-row storage pending user test on a second device (verify teacher-added students/attendance and out-times appear on Admin/Staff phones).
- Signature persistence is per-device; acceptable for now since the DB lacks a signature column.
- Assumed class range Pre-Nursery to V; class/teacher options and substitute-note workflow may need further refinement.