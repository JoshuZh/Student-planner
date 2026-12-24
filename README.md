# Student Planner

A calm, local-first planner for students: assignments, to-dos, calendar, focus timer, notes and grades in one place.
Inspired by Todoist's fast capture and Notion's quiet design.

## Features
- **Quick add with natural language**: `Essay draft fri 5pm #HIST101 !1` sets the due date, course and priority.
- **Today / Upcoming / All tasks** views, subtasks, notes, undo (Ctrl/⌘ Z) on every change.
- **Calendar**: month and week views with classes, events and deadlines. Click a day to add a task.
- **Timetable**: your week of classes, filled in from connected calendars. Click a time to add a class yourself. UNSW students can look classes up by course code, then click or drag a class to swap it for another time.
- **Focus**: Pomodoro timer (configurable), linked to a task, with daily stats and streaks. Keeps running while you browse.
- **Study lobby**: sit in a reading room with friends (private room, up to 8) or strangers (open lobby). Each desk lamp lights up while that person's focus timer runs, you can cheer each other on, and "Study with me" lines up both timers.
- **Courses**: per-course tasks, notes and a **grade calculator** ("what do I need on the final?").
- **Integrations**: Canvas, Moodle, Outlook and Teams via their calendar (.ics) links. Assignments become tasks, everything else shows on the calendar. Re-syncs hourly; completed state is kept.
- **Notion and Obsidian**: tasks and notes sync both ways.
- **Command palette** (Ctrl/⌘ K), keyboard shortcuts (`Q` add task, `G` then `T/U/A/C/W/F/N` to navigate), light/dark theme, mobile layout, JSON backup/restore.

Your planner data stays in your browser (localStorage). The app's own small server passes on requests to your calendar links, to Notion if you connect it, and to the public UNSW class data (course codes only) if you use that lookup. While you sit in the study lobby, it shares your name, character, timer and (in private rooms) what you typed as your current work with the people in that room, and forgets them when you leave.

## Run it
```bash
npm install
npm run dev        # http://localhost:5173 (includes the calendar-feed proxy)
```
Production:
```bash
npm run build
npm start          # serves dist/ + /api on http://localhost:4173 (PORT to change)
```

## Studying with friends
Everyone in a room has to open the planner from the same address. On your own computer that means only you, so either:
- **Host it online** on any service that runs Node: build with `npm install --include=dev && npm run build`, start with `npm start`. Run a single instance, since rooms live in its memory.
- **Same Wi-Fi**: run `npm run dev -- --host`, and open and share the "Network" address it prints.

Tasks are saved per address, so use Settings to export a backup and restore it at the new one.

## Connecting your accounts
| Service | Where to get the link |
|---|---|
| Canvas | Calendar → "Calendar Feed" (bottom right) |
| Moodle | Calendar → Import or export calendars → Export → "Get calendar URL" |
| Outlook | Outlook web → Settings → Calendar → Shared calendars → Publish a calendar → ICS link |
| Teams | Teams meetings live in Outlook: publish your Outlook calendar as above |
| Uni timetable | Your timetable site's Subscribe / Export / Calendar link (.ics) |

Paste the link in **Integrations**. You can also import a downloaded `.ics` file.

### Notion
1. Create a connection in the [Notion developer portal](https://app.notion.com/developers/connections) and copy its token from the Configuration tab.
2. In Notion, open the page to use, then ••• → Add connections → your connection.
3. Paste the token in **Integrations** and pick the page. The planner adds "Planner tasks" and "Planner notes" databases there.

### Obsidian
Use Chrome or Edge, and choose your vault folder in **Integrations**. The planner only touches a `Planner` folder in it: `Planner/Tasks.md` (Tasks plugin format) and `Planner/Notes/*.md`.

### How two-way sync behaves
- Runs when the app opens, when you return to its tab, every 15 minutes, and when you press Sync.
- If both sides changed the same task field, the planner wins. If both changed a note's text, you keep both versions.
- Deleting is never copied across. Finished tasks are not sent unless they were synced while open.

## Development
```bash
npm test           # vitest: quick-add parser, iCal parser/recurrence, feed merge, timetable, Notion/Obsidian sync, pomodoro, grades
npm run typecheck
```
Code map: `src/lib` holds pure logic (tested), `src/views` the pages, `src/components` shared UI, `src/lib/connect` two-way sync, `proxy.mjs` the local API used by both Vite and `server.mjs`, `lobby.mjs` the study lobby server (in memory, no database). See `docs/PLAN.md` for the roadmap.
