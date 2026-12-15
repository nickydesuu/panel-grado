import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { deleteUserFile, getUserFile, saveUserFile } from "@/lib/userFiles";

/**
 * Foto de perfil (guardada en la base de datos).
 *   GET ?u=<usuario> → la foto (también sin sesión: sale en la pantalla de entrar; el servidor solo escucha en este PC)
 *   POST → subir la tuya (el cuerpo es la imagen) · DELETE → quitarla
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export async function GET(req: Request) {
  const username = new URL(req.url).searchParams.get("u")?.toLowerCase() ?? "";
  const user = username ? await prisma.user.findUnique({ where: { username }, select: { id: true } }) : null;
  const f = user ? await getUserFile(user.id, "avatar") : null;
  if (!f) return NextResponse.json({ error: "Sin foto" }, { status: 404 });
  return new NextResponse(new Uint8Array(f.data), {
    headers: { "Content-Type": f.type, "Cache-Control": "private, max-age=31536000, immutable" },
  });
}

export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!ALLOWED.includes(type)) return NextResponse.json({ error: "Formato no admitido (usa JPG, PNG, WebP, GIF o AVIF)" }, { status: 400 });
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length) return NextResponse.json({ error: "Archivo vacío" }, { status: 400 });
  if (data.length > MAX_BYTES) return NextResponse.json({ error: "La foto pesa más de 8 MB" }, { status: 413 });
  await saveUserFile(user.id, "avatar", type, data);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  await deleteUserFile(user.id, "avatar");
  return NextResponse.json({ ok: true });
}
