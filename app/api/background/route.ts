import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { deleteUserFile, getUserFile, saveUserFile } from "@/lib/userFiles";

/**
 * Imagen de fondo de CADA usuario, guardada en la base de datos (así también se ve en otros PC
 * si usas la nube).  GET → la imagen · POST → subir una nueva (el cuerpo es el archivo) · DELETE → quitarla
 */
export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const f = await getUserFile(user.id, "background");
  if (!f) return NextResponse.json({ error: "Sin imagen de fondo" }, { status: 404 });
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
  if (data.length > MAX_BYTES) return NextResponse.json({ error: "La imagen pesa más de 15 MB" }, { status: 413 });
  await saveUserFile(user.id, "background", type, data);
  return NextResponse.json({ url: `/api/background?v=${Date.now()}` });
}

export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  await deleteUserFile(user.id, "background");
  return NextResponse.json({ ok: true });
}
