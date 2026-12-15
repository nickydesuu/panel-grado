import { TASK_STATUS, type TaskStatus } from "./types";

const TYPES = ["assign", "quiz", "exam", "event"];
/** Tipo propio del usuario: "c:<id>" (se comprueba que sea suyo en la ruta, con ownsTaskType). */
export const CUSTOM_TYPE = /^c:[a-z0-9]{10,40}$/i;

export interface TaskInput {
  title?: string;
  subjectId?: string | null;
  type?: string;
  dueAt?: string | null;
  status?: TaskStatus;
  progress?: number;
  attachment?: string | null;
  /** Enlace web de la tarea (en las de Moodle es el enlace a la actividad). */
  url?: string | null;
}

/** Valida los campos que llegan del formulario. Devuelve un mensaje de error o los datos listos para Prisma. */
export function parseTaskInput(body: TaskInput): { error: string } | { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) {
    const title = body.title.trim();
    if (!title) return { error: "El título es obligatorio" };
    data.title = title;
  }
  if (body.subjectId !== undefined) data.subjectId = body.subjectId || null;
  if (body.type !== undefined) data.type = TYPES.includes(body.type) || CUSTOM_TYPE.test(body.type) ? body.type : "assign";
  if (body.dueAt !== undefined) {
    const d = body.dueAt ? new Date(body.dueAt) : null;
    // Años absurdos (p. ej. 0001 al teclear a medias) se rechazan.
    if (d && (Number.isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > 2100)) {
      return { error: "Fecha no válida: revisa el año" };
    }
    data.dueAt = d;
  }
  if (body.url !== undefined) {
    const u = body.url?.trim() || null;
    if (u && !/^https?:\/\/\S+$/i.test(u)) return { error: "El enlace debe empezar por http:// o https://" };
    data.url = u;
  }
  if (body.status !== undefined) {
    if (!TASK_STATUS.includes(body.status)) return { error: "Estado no válido" };
    data.status = body.status;
    data.manualStatus = true;
    data.completedAt = body.status === "SUBMITTED" ? new Date() : null;
    if (body.status !== "IN_PROGRESS" && body.progress === undefined) data.progress = 0;
  }
  if (body.progress !== undefined) {
    const p = Math.round(Number(body.progress) / 10) * 10;
    if (!Number.isFinite(p) || p < 0 || p > 90) return { error: "Progreso no válido" };
    data.progress = p;
  }
  if (body.attachment !== undefined) data.attachment = body.attachment?.trim() || null;
  // Si tocas título, fecha, asignatura o tipo, la sincronización ya no cambiará esos campos.
  if (["title", "dueAt", "subjectId", "type"].some((k) => k in data)) data.userEdited = true;
  return { data };
}
