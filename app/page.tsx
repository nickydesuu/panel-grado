import { redirect } from "next/navigation";
import { Dashboard } from "@/components/Dashboard";
import { currentUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await currentUser();
  if (!user) redirect((await prisma.user.count()) ? "/login" : "/setup");
  if (!(await getSettings(user.id)).setupDone) redirect("/setup");
  const data = await getDashboardData(user);
  return <Dashboard data={data} />;
}
