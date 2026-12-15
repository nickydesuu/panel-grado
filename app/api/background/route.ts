import { NextResponse } from "next/server";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { userDir } from "@/lib/paths";

/**
 * Imagen de fondo de CADA usuario. Se guarda en la carpeta de datos de la app (users/<id>/),
 * no en el navegador, para que una foto grande no dé problemas.
 *   GET → la imagen · POST → subir una nueva (el cuerpo es el archivo) · DELETE → quitarla
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];
const files = (userId: string) => {
  const dir = userDir(userId);
  return { file: path.join(dir, "background"), type: path.join(dir, "background.type") };
};

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const f = files(user.id);
  try {
    const [data, type] = await Promise.all([readFile(f.file), readFile(f.type, "utf8")]);
    return new NextResponse(new Uint8Array(data), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
  } catch {
    return NextResponse.json({ error: "Sin imagen de fondo" }, { status: 404 });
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
  if (data.length > MAX_BYTES) return NextResponse.json({ error: "La imagen pesa más de 25 MB" }, { status: 413 });
  const f = files(user.id);
  await Promise.all([writeFile(f.file, data), writeFile(f.type, type)]);
  return NextResponse.json({ url: `/api/background?v=${Date.now()}` });
}

export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const f = files(user.id);
  await Promise.all([rm(f.file, { force: true }), rm(f.type, { force: true })]);
  return NextResponse.json({ ok: true });
}
