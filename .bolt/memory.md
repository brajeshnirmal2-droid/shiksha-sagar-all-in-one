# Project memory

## Product intent & audience

- School administration app (Shiksha-style) for managing student fees, receipts, attendance, and dues.
- Three user roles: **Admin**, **Account Staff**, **Attendance Teacher** — role-gated feature visibility (teacher sees only Attendance; Create Receipt, Dashboard, Pending Dues, Settings hidden).
- Attendance WhatsApp guardian notifications use bilingual (Hindi/English) pre-filled messages.

## Brand personality & voice

- Practical, reliable school-ops tool; straightforward, task-focused UI copy.

## Visual design & UX direction

- Lightweight bundle philosophy (~107 kB gzipped); charts are pure SVG/CSS (attendance donut, fee progress bar), no chart/PDF packages.
- Mobile-friendly; data syncs across phones via database with localStorage mirror for offline resilience.
- Patterns in use:
  - Full-screen student profile page: Back button, header status card, SVG donut, fee month grid (JAN–DEC green/red), payment history table, date-wise attendance log.
  - Two-step attendance flow: pick date/class/teacher (with substitute note) → "Mark Teacher Present & Unlock Class" → student list unlocks; one-tap P/A marking + WhatsApp Guardian buttons.
  - Role-based navigation gating controls which tabs render.
  - Teacher role in Attendance tab: "+ Add Student" button (pre-set to their class) with edit/delete controls hidden; Admin sees Edit/Delete for every student in Manage Students and a delete button on each saved attendance mark in the Attendance tab.
- Settings save success shows a green confirmation; failures surface the exact database error rather than implying success.

## Decisions, constraints & rationale

- Vite + React framework; TypeScript typecheck + build used as verification gates.
- All React hooks (e.g., `useMemo`) must be explicitly imported from 'react' — a past build broke on missing imports.
- **Storage architecture (critical):** the live database only exposes the `receipts` table. All non-receipt data (students roster, teacher/student attendance, and all 3 role passwords) is stored as **hidden sync rows inside the receipts table**, marked with a special internal bill number and filtered out of every receipt list, fee total, dashboard count, and search. Hidden rows are purely additive and never alter existing receipt data.
- **Live schema (verified via runtime errors):** actual columns include `bill_no`, `bill_date`, `student_name`, `standard`, `guardian_name`, `fees_paid_months`, `fees_due_months`, `pending_dues_months`, `payment_mode`, `amount_paid`, `remaining_dues`, `total_amount`. There is **no** `months` or `collector_signature` column. `resolveSyncColumns` (exported from settings lib, shared by all sync paths) probes the live table once per session and auto-detects the paid/dues columns. Lesson: trust runtime errors over assumed schemas; never write to nonexistent columns — unknown columns cause silent DB failure.
- **Signatures:** receipt signatures are never sent to the database (no column); stored on-device in localStorage keyed by `bill_no`, shown in Print/Preview and reloaded on edit. Signatures are therefore per-device by design; receipt data itself still syncs.
- **Sync payloads:** hidden sync inserts/updates must use only verified live columns (auto-detected months columns plus the working receipt schema columns). Reads of roster and attendance fetch fresh rows from the database on every Attendance tab / student profile open so cross-device additions appear immediately.
- Everything is mirrored to localStorage per device so the app works offline and re-syncs.
- **Password sync:** saving any of the 3 passwords in Admin Settings writes to the hidden settings row in the receipts table; Login always fetches the latest row before validating, so password changes propagate to all devices.
- **Role permissions:** only Admin can edit/delete students, attendance, or receipts. Attendance Teacher can add students to the roster and save today's marks via the unlock flow, but cannot modify past attendance; the full roster manager is Admin-only.
- Share-link helper functions have multiple signatures (single fee-reminder vs mobile-number attendance version); call the correct one per context.
- Authentication credentials exist and sync via hidden settings rows; passwords changeable in Admin Settings — never store actual passwords, tokens, or demo credentials in code or memory.

## Open questions & assumptions

- WhatsApp deep-link buttons untested in preview (require a phone); user to verify end-to-end.
- Cross-phone sync of hidden-row storage pending user test on a second device after the column fixes (verify a teacher's added student/attendance appears on Admin/Staff phones).
- Signature persistence is per-device; acceptable for now since the DB lacks a signature column.
- Assumed class range Pre-Nursery to V; class/teacher options and substitute-note workflow may need further refinement.