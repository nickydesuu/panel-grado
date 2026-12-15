/** Valida los campos de una nota (apuntes). */
export interface NoteInput {
  title?: string;
  content?: string;
  subjectId?: string | null;
  pinned?: boolean;
}

const MAX_TITLE = 200;
const MAX_CONTENT = 200_000; // ~200 KB de texto por nota

export function parseNoteInput(body: NoteInput): { error: string } | { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  if (body.title !== undefined) {
    if (typeof body.title !== "string" || body.title.length > MAX_TITLE) return { error: "Título no válido" };
    data.title = body.title;
  }
  if (body.content !== undefined) {
    if (typeof body.content !== "string" || body.content.length > MAX_CONTENT) return { error: "La nota es demasiado larga" };
    data.content = body.content;
  }
  if (body.subjectId !== undefined) data.subjectId = body.subjectId || null;
  if (body.pinned !== undefined) data.pinned = Boolean(body.pinned);
  return { data };
}
