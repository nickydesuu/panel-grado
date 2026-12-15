import { NextResponse } from "next/server";
import { readFile, rm, writeFile } from "node:fs/promises";
import { requireUser } from "@/lib/auth";
import { avatarFiles } from "@/lib/avatar";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

/**
 * Foto de perfil.
 *   GET ?u=<usuario> → la foto (también sin sesión: sale en la pantalla de entrar; el servidor solo escucha en este PC)
 *   POST → subir la tuya (el cuerpo es la imagen) · DELETE → quitarla
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export async function GET(req: Request) {
  const username = new URL(req.url).searchParams.get("u")?.toLowerCase() ?? "";
  const user = username ? await prisma.user.findUnique({ where: { username }, select: { id: true } }) : null;
  if (!user) return NextResponse.json({ error: "Sin foto" }, { status: 404 });
  const f = avatarFiles(user.id);
  try {
    const [data, type] = await Promise.all([readFile(f.file), readFile(f.type, "utf8")]);
    return new NextResponse(new Uint8Array(data), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return NextResponse.json({ error: "Sin foto" }, { status: 404 });
  }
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
  const f = avatarFiles(user.id);
  await Promise.all([writeFile(f.file, data), writeFile(f.type, type)]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const f = avatarFiles(user.id);
  await Promise.all([rm(f.file, { force: true }), rm(f.type, { force: true })]);
  return NextResponse.json({ ok: true });
}
