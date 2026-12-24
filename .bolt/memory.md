# Project memory

## Product intent & audience

- School administration app (Shiksha-style) for managing student fees, receipts, attendance, and dues.
- Serves three user roles: **Admin**, **Account Staff**, and **Attendance Teacher** — different feature visibility per role (teacher sees only Attendance; Create Receipt, Dashboard, Pending Dues, Settings hidden).
- Attendance WhatsApp guardian notifications use bilingual (Hindi/English) pre-filled messages.

## Brand personality & voice

- Practical, reliable school-ops tool; straightforward UI copy (implied by role-gated, task-focused screens).

## Visual design & UX direction

- Lightweight bundle philosophy (~107 kB gzipped); no heavy chart/PDF packages — charts are pure SVG/CSS (e.g., attendance donut, fee progress bar).
- Mobile-friendly; passwords/links sync across phones via database.
- Patterns in use:
  - Full-screen student profile page with Back button, header status card, SVG donut, fee month grid (JAN–DEC green/red), payment history table, date-wise attendance log.
  - Two-step attendance flow: pick date/class/teacher (with substitute note) → "Mark Teacher Present & Unlock Class" → student list unlocks; one-tap P/A marking + WhatsApp Guardian buttons.
- Role-based navigation gating controls which tabs render.

## Decisions, constraints & rationale

- Vite + React framework; TypeScript typecheck + build used as verification gates.
- All React hooks (e.g., `useMemo`) must be explicitly imported from 'react' — a past build broke on missing imports across App.tsx, Attendance.tsx, StudentProfile.tsx, Dashboard.tsx, PendingDues.tsx.
- Three-role login with passwords changeable in Admin Settings and stored/synced via database; authentication credentials exist — never store actual passwords or tokens in code or memory; demo credentials mentioned in chat must not be persisted here.
- New attendance/student-roster tables are separate; existing receipts table untouched (data-migration safety constraint).
- Student roster (Guardian Name + Mobile No.) feeds attendance lists alongside students derived from existing receipts.
- Share-link helper functions have multiple signatures (single fee-reminder vs mobile-number attendance version); call the correct one per context.

## Open questions & assumptions

- WhatsApp deep-link buttons untested in preview (require a phone); user to verify end-to-end.
- Assumed class range Pre-Nursery to V; class/teacher options and substitute-note workflow may need further refinement.