import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

/** Editar una asignatura propia: nombre, color, visible/oculta y nota de módulo de Obsidian. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const own = await prisma.subject.findFirst({ where: { id, userId: user.id } });
  if (!own) return NextResponse.json({ error: "La asignatura no existe" }, { status: 404 });

  const body = (await req.json()) as { color?: string; active?: boolean; code?: string; name?: string; vaultModule?: string | null };
  const data: Record<string, unknown> = {};
  if (body.color !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(body.color)) return NextResponse.json({ error: "color inválido" }, { status: 400 });
    data.color = body.color;
  }
  if (typeof body.active === "boolean") data.active = body.active;
  if (body.code !== undefined) {
    const code = body.code.trim().slice(0, 40);
    if (!code) return NextResponse.json({ error: "El nombre no puede estar vacío" }, { status: 400 });
    const clash = await prisma.subject.findFirst({ where: { userId: user.id, code, NOT: { id } } });
    if (clash) return NextResponse.json({ error: "Ya tienes una asignatura con ese nombre" }, { status: 409 });
    data.code = code;
  }
  if (body.name !== undefined) data.name = body.name.trim().slice(0, 200) || own.name;
  if (body.vaultModule !== undefined) data.vaultModule = body.vaultModule?.trim() || null;
  const subject = await prisma.subject.update({ where: { id }, data });
  return NextResponse.json({ subject });
}

/** Borrar una asignatura propia (sus tareas y notas se quedan, sin asignatura). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  await prisma.subject.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
