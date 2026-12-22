export type Priority = 1 | 2 | 3 | 4;

export interface Course { id: string; name: string; color: string; archived?: boolean }

export interface Subtask { id: string; title: string; done: boolean }

export interface Task {
  id: string;
  title: string;
  notes?: string;
  /** ISO string. Date-only tasks use local midnight and allDay=true. */
  due?: string;
  allDay?: boolean;
  courseId?: string;
  priority: Priority;
  done: boolean;
  doneAt?: string;
  subtasks: Subtask[];
  createdAt: string;
  source?: { feedId: string; uid: string; url?: string };
}

export interface CalEvent {
  id: string;
  title: string;
  start: string;
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
  url?: string;
  feedId?: string;
  courseId?: string;
  /** Set when this comes from the timetable rather than a calendar feed. */
  slotId?: string;
}

/** A class that repeats every week. Times are local "HH:MM"; dates are "YYYY-MM-DD". */
export interface ClassSlot {
  id: string;
  courseId?: string;
  kind: string;
  day: number;
  start: string;
  end: string;
  location?: string;
  from?: string;
  to?: string;
  /** Teaching weeks counted from `from` (week 1). Empty means every week. */
  weeks?: number[];
  /** Set when filled in by a course lookup, so it can be swapped for another class. */
  option?: { activity: string; id: string };
}

export interface OfferOption { id: string; activity: string; section: string; full: boolean; times: { day: number; start: string; end: string; location?: string; weeks: number[] }[] }

/** Every class a course runs in a term. */
export interface CourseOffer { code: string; name: string; term: string; year: number; from?: string; to?: string; options: OfferOption[] }

export type FeedKind = 'canvas' | 'moodle' | 'outlook' | 'teams' | 'timetable' | 'other';
export type ImportMode = 'none' | 'assignments' | 'all';

export interface Feed {
  id: string;
  name: string;
  url: string;
  kind: FeedKind;
  color: string;
  importMode: ImportMode;
  lastSync?: string;
  error?: string;
}

export interface FocusSession { id: string; start: string; minutes: number; taskId?: string }

export interface Note { id: string; title: string; body: string; courseId?: string; updatedAt: string }

export interface GradeItem { id: string; courseId: string; name: string; weight: number; score?: number }

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  pomo: { work: number; short: number; long: number; every: number };
  weekStartsMonday: boolean;
  /** When set, new courses are looked up and added to the timetable automatically. */
  unsw?: { term: string; year: number };
}

export interface State {
  version: 1;
  courses: Course[];
  tasks: Task[];
  events: CalEvent[];
  classes: ClassSlot[];
  /** Looked-up class options, by course id. */
  offers: Record<string, CourseOffer>;
  feeds: Feed[];
  sessions: FocusSession[];
  notes: Note[];
  grades: GradeItem[];
  settings: Settings;
}
