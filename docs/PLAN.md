# Student Planner — build plan

Goal: one calm place for a student's assignments, calendar, to-dos and focus time.
Inspiration: Todoist (fast capture, Today/Upcoming) + Notion (quiet typography, sidebar, pages).

## Principles (lean build = low tokens, high output)
- **Local-first web app**: Vite + React + TypeScript, no backend required. Data in `localStorage`, export/import JSON.
- **Few dependencies**: React only at runtime. Hand-written CSS with design tokens. Vitest for logic tests.
- **Integrations via calendar feeds (ICS)**: Canvas, Moodle and Outlook/Teams all publish an iCal URL.
  One parser covers all four. A ~40-line Node proxy (`server.mjs`) fetches feeds to avoid browser CORS.
- Test pure logic (parsers, dates, recurrence); verify UI by rendering in a headless browser.

## Milestones
1. Scaffold + app shell: sidebar, views, theme (light/dark), command palette (Ctrl/Cmd+K).
2. Tasks: quick-add with natural language (`Essay due fri 5pm #HIST !1`), courses as projects,
   priorities, subtasks, Inbox / Today / Upcoming / Course views, complete + undo.
3. Calendar: month + week views, events + task deadlines, click a day to add.
4. Focus: Pomodoro (25/5/15, configurable), link a task, session log + daily total.
5. Integrations: add ICS feeds (Canvas, Moodle, Outlook/Teams), sync on demand, assignments from LMS
   feeds become tasks (deduped by UID), events show on calendar.
6. Necessities: quick notes per course, grade calculator, data export/import, keyboard shortcuts.
7. Polish: empty states, responsive layout, PWA manifest, README with setup for each integration.
8. Timetable: weekly grid from calendar classes, manual classes, UNSW lookup with swap and auto-pick.
9. Notion and Obsidian: one three-way merge (`src/lib/connect/merge.ts`) with an adapter for each.
10. Study lobby: rooms over server-sent events (`lobby.mjs`), shared through the focus timer. Preset cheers only, no free chat.

## Later (needs accounts / OAuth)
- Microsoft Graph (Outlook/Teams assignments) and Canvas REST tokens for two-way sync.
- Cloud sync between devices.
