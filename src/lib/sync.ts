import type { CalEvent, Course, Feed, State, Task } from '../types';
import { cleanTitle, guessCourse, isAssignment, normaliseFeedUrl, parseIcs, type IcsEvent } from './ics';
import { courseCode, findCourse } from './classes';
import { uid, pickColor } from './util';

export async function fetchFeed(url: string): Promise<string> {
  const target = normaliseFeedUrl(url);
  const res = await fetch(`/api/ics?url=${encodeURIComponent(target)}`).catch(() => null);
  if (res?.ok) return res.text();
  // Fallback: try directly (works for CORS-enabled hosts, e.g. static deployments without the proxy).
  const direct = await fetch(target).catch(() => null);
  if (direct?.ok) return direct.text();
  throw new Error(res ? `Feed returned ${res.status}` : 'Could not reach the feed');
}

/** Merge parsed events from one feed into state. Pure, so it is unit-tested. */
export function mergeFeed(state: State, feed: Feed, evs: IcsEvent[], now = new Date()): State {
  const courses: Course[] = [...state.courses];
  const courseFor = (ev: IcsEvent) => {
    // Outlook uses categories for colour labels, not courses.
    const labelled = guessCourse(feed.kind === 'outlook' || feed.kind === 'teams' ? { ...ev, categories: undefined } : ev);
    const code = courseCode(labelled) ?? courseCode(ev.title) ?? (feed.kind === 'timetable' ? courseCode(ev.description) : undefined);
    const short = code ?? labelled?.split(/\s+-\s+/)[0].trim();
    if (!short) return undefined;
    let c = findCourse(courses, short);
    if (!c) { c = { id: uid(), name: short, color: pickColor(courses.length) }; courses.push(c); }
    return c.id;
  };

  const events: CalEvent[] = state.events.filter((e) => e.feedId !== feed.id);
  const tasks: Task[] = [...state.tasks];
  const byUid = new Map(tasks.filter((t) => t.source?.feedId === feed.id).map((t) => [t.source!.uid, t]));

  for (const ev of evs) {
    const courseId = courseFor(ev);
    if (isAssignment(ev, feed.importMode)) {
      const existing = byUid.get(ev.uid);
      const fields = { title: cleanTitle(ev.title), due: ev.start.toISOString(), allDay: ev.allDay, courseId };
      if (existing) Object.assign(tasks[tasks.indexOf(existing)] = { ...existing }, fields);
      else tasks.push({ id: uid(), ...fields, priority: 3, done: false, subtasks: [], notes: ev.description?.slice(0, 2000), createdAt: now.toISOString(), source: { feedId: feed.id, uid: ev.uid, url: ev.url } });
      continue;
    }
    events.push({ id: `${feed.id}:${ev.uid}`, title: cleanTitle(ev.title), start: ev.start.toISOString(), end: ev.end?.toISOString(), allDay: ev.allDay, location: ev.location, description: ev.description?.slice(0, 2000), url: ev.url, feedId: feed.id, courseId });
  }
  const feeds = state.feeds.map((f) => (f.id === feed.id ? { ...f, lastSync: now.toISOString(), error: undefined } : f));
  return { ...state, courses, events, tasks, feeds };
}

export function removeFeed(state: State, feedId: string): State {
  return {
    ...state,
    feeds: state.feeds.filter((f) => f.id !== feedId),
    events: state.events.filter((e) => e.feedId !== feedId),
    // Keep completed or edited tasks? Simpler and predictable: drop untouched open imported tasks.
    tasks: state.tasks.filter((t) => t.source?.feedId !== feedId || t.done),
  };
}

export { parseIcs };
