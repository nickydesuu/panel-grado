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
  gradesVisible?: boolean | null; // false = Moodle no deja ver sus notas
}

/** Nota de una actividad de Moodle. */
export interface GradeDTO {
  id: string;
  subjectId: string | null;
  module: string; // assign | quiz…
  moodleId: string; // "assign-12" (para enlazar con la tarea)
  name: string;
  grade: string | null;
  outOf10: number | null;
  passed: boolean | null;
  submitted: boolean;
  submittedAt: string | null;
  gradedAt: string | null;
  feedback: string | null;
  url: string | null;
}

/** Aviso del apartado Notificaciones. */
export interface NotificationDTO {
  id: string;
  source: "MOODLE" | "PANEL";
  kind: string; // grade | new | submitted | due | quiz | other
  title: string;
  body: string | null;
  url: string | null;
  read: boolean;
  createdAt: string;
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
  avatar?: string | null; // URL de la foto de perfil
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
  moodleId?: string | null; // "assign-12" (para mostrar su nota)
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

/** Nota pequeña del apartado Clases. */
export interface ClassNoteDTO {
  id: string;
  text: string;
  date: string | null; // AAAA-MM-DD
  createdAt: string;
}

export interface DashboardData {
  now: string;
  cloud: { linked: boolean; signedIn: boolean; lastSyncAt: string | null; lastError: string | null } | null;
  timetable: import("./timetable").Timetable | null;
  classNotes: ClassNoteDTO[];
  grades: GradeDTO[];
  notifications: NotificationDTO[];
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
