export const TASK_STATUS = ["PENDING", "IN_PROGRESS", "SUBMITTED"] as const;
export type TaskStatus = (typeof TASK_STATUS)[number];

export type TaskSource = "ICAL" | "MOODLE" | "MANUAL" | "DEMO";
export type SyncSource = "ICAL" | "MOODLE";
export type SyncTrigger = "manual" | "cron" | "startup";

/** Tarea normalizada que devuelven los conectores (iCal / Moodle) antes de guardarla. */
export interface ExternalTask {
  title: string;
  description?: string | null;
  type: "assign" | "quiz" | "exam" | "event";
  dueAt: Date | null;
  url?: string | null;
  /** Nombre o shortname del curso tal y como viene de Moodle / iCal. */
  courseName?: string | null;
  courseId?: number | null;
  icalUid?: string;
  moodleId?: string;
  /** Solo lo informa Moodle: true = entregado, false = no entregado, undefined = desconocido. */
  submitted?: boolean;
  /** Fecha real en la que entregaste (si Moodle la da). */
  submittedAt?: Date | null;
  /** Solo trae el estado de una tarea que ya existe (no se crea ni se cambia nada más). */
  statusOnly?: boolean;
}

/* ---- Datos serializados que el servidor pasa al dashboard (cliente) ---- */

export interface SubjectDTO {
  id: string;
  code: string;
  name: string;
  color: string;
  active: boolean;
  moodleCourseId: number | null;
  vaultModule: string | null;
  total: number;
  done: number;
}

/** Ajustes del usuario que se envían al navegador (nunca incluyen la contraseña de Moodle). */
export interface SettingsDTO {
  setupDone: boolean;
  calendarUrl: string;
  moodleUrl: string;
  moodleUser: string;
  hasMoodlePass: boolean;
  moodleMode: string;
  syncEveryMin: number;
  createFrom: string | null;
  vaultPath: string;
  isDesktop: boolean;
  launchAtLogin: boolean;
  appVersion: string;
  canUninstall: boolean; // app instalada: se puede desinstalar desde Ajustes
  language: "es" | "ca" | "en";
}

export interface UserDTO {
  id: string;
  username: string;
  displayName: string;
  course: string;
}

export interface MoodleCourse {
  id: number;
  fullname: string;
  shortname: string;
}

export interface TaskDTO {
  id: string;
  title: string;
  type: string;
  status: TaskStatus;
  progress: number;
  attachment: string | null;
  dueAt: string | null;
  url: string | null;
  source: string;
  completedAt: string | null;
  subject: { id: string; code: string; color: string } | null;
}

export interface NoteDTO {
  id: string;
  title: string;
  content: string;
  pinned: boolean;
  subjectId: string | null;
  vaultPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncLogDTO {
  source: string;
  status: string;
  trigger: string;
  created: number;
  updated: number;
  message: string | null;
  finishedAt: string | null;
  startedAt: string;
}

/** Tipo de tarea creado por el usuario. */
export interface TaskTypeDTO {
  id: string;
  name: string;
}

export interface DashboardData {
  now: string;
  taskTypes: TaskTypeDTO[];
  user: UserDTO;
  subjects: SubjectDTO[];
  tasks: TaskDTO[];
  notes: NoteDTO[];
  lastSync: SyncLogDTO[];
  settings: SettingsDTO;
  config: {
    moodleUrl: string | null;
    hasCalendar: boolean;
    hasMoodleCreds: boolean;
    autoSync: boolean;
    syncEveryMin: number;
    createFrom: string | null;
    vault: boolean;
  };
}
