import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/LoginScreen";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const users = await prisma.user.findMany({ select: { username: true, displayName: true }, orderBy: { createdAt: "asc" } });
  if (!users.length) redirect("/setup");
  return <LoginScreen users={users} />;
}
