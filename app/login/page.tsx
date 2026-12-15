import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/LoginScreen";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { avatarUrls } from "@/lib/avatar";
import { cloudConfigured } from "@/lib/cloudConfig";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  const users = await prisma.user.findMany({ select: { id: true, username: true, displayName: true }, orderBy: { createdAt: "asc" } });
  if (!users.length) redirect("/setup");
  const avatars = await avatarUrls(users);
  return <LoginScreen users={users.map((u) => ({ username: u.username, displayName: u.displayName, avatar: avatars.get(u.id) ?? null }))} cloud={cloudConfigured()} />;
}
