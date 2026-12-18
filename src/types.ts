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
}

export type FeedKind = 'canvas' | 'moodle' | 'outlook' | 'teams' | 'other';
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
}

export interface State {
  version: 1;
  courses: Course[];
  tasks: Task[];
  events: CalEvent[];
  feeds: Feed[];
  sessions: FocusSession[];
  notes: Note[];
  grades: GradeItem[];
  settings: Settings;
}
