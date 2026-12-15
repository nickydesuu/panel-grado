import { NextResponse } from "next/server";
import { endSession } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";

export async function POST(req: Request) {
  const denied = rejectIfNotFromPanel(req);
  if (denied) return denied;
  await endSession();
  return NextResponse.json({ ok: true });
}
