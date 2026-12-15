import { NextResponse } from "next/server";
import { hashPassword, requireUser, validatePassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { CloudError, cloudChangePassword } from "@/lib/cloudAuth";

/** Cambiar nombre, curso o contraseña de la cuenta con sesión. */
export async function PATCH(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { displayName?: string; course?: string; currentPassword?: string; newPassword?: string };
  const data: Record<string, unknown> = {};
  if (body.displayName !== undefined) {
    const n = body.displayName.trim();
    if (!n) return NextResponse.json({ error: "El nombre no puede estar vacío" }, { status: 400 });
    data.displayName = n.slice(0, 60);
  }
  if (body.course !== undefined) data.course = body.course.trim().slice(0, 80);
  if (body.newPassword) {
    if (!(await verifyPassword(body.currentPassword ?? "", user.passwordHash))) {
      return NextResponse.json({ error: "La contraseña actual no es correcta" }, { status: 400 });
    }
    const err = validatePassword(body.newPassword);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    // Cuenta de la nube: la contraseña cambia también allí (para entrar desde los demás PC)
    if (user.cloudId) {
      try {
        await cloudChangePassword(user.id, body.newPassword);
      } catch (e) {
        if (e instanceof CloudError) return NextResponse.json({ error: e.message }, { status: e.status });
        throw e;
      }
    }
    data.passwordHash = await hashPassword(body.newPassword);
  }
  await prisma.user.update({ where: { id: user.id }, data });
  return NextResponse.json({ ok: true });
}
