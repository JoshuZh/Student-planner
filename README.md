# Student Planner

A calm, local-first planner for students: assignments, to-dos, calendar, focus timer, notes and grades in one place.
Inspired by Todoist's fast capture and Notion's quiet design.

## Features
- **Quick add with natural language**: `Essay draft fri 5pm #HIST101 !1` sets the due date, course and priority.
- **Today / Upcoming / All tasks** views, subtasks, notes, undo (Ctrl/⌘ Z) on every change.
- **Calendar**: month and week views with classes, events and deadlines. Click a day to add a task.
- **Focus**: Pomodoro timer (configurable), linked to a task, with daily stats and streaks. Keeps running while you browse.
- **Courses**: per-course tasks, notes and a **grade calculator** ("what do I need on the final?").
- **Integrations**: Canvas, Moodle, Outlook and Teams via their calendar (.ics) links. Assignments become tasks, everything else shows on the calendar. Re-syncs hourly; completed state is kept.
- **Command palette** (Ctrl/⌘ K), keyboard shortcuts (`Q` add task, `G` then `T/U/A/C/F/N` to navigate), light/dark theme, mobile layout, JSON backup/restore.

All data stays in your browser (localStorage). Nothing is sent anywhere except calendar-feed requests, which go through the app's own small proxy.

## Run it
```bash
npm install
npm run dev        # http://localhost:5173 (includes the calendar-feed proxy)
```
Production:
```bash
npm run build
npm start          # serves dist/ + /api/ics on http://localhost:4173 (PORT to change)
```

## Connecting your accounts
| Service | Where to get the link |
|---|---|
| Canvas | Calendar → "Calendar Feed" (bottom right) |
| Moodle | Calendar → Import or export calendars → Export → "Get calendar URL" |
| Outlook | Outlook web → Settings → Calendar → Shared calendars → Publish a calendar → ICS link |
| Teams | Teams meetings live in Outlook: publish your Outlook calendar as above |

Paste the link in **Integrations**. You can also import a downloaded `.ics` file.

## Development
```bash
npm test           # vitest: quick-add parser, iCal parser/recurrence, feed merge, pomodoro, grades
npm run typecheck
```
Code map: `src/lib` holds pure logic (tested), `src/views` the pages, `src/components` shared UI, `proxy.mjs` the feed proxy used by both Vite and `server.mjs`. See `docs/PLAN.md` for the roadmap.
