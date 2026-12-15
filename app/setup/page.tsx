import { redirect } from "next/navigation";
import { SetupWizard } from "@/components/SetupWizard";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { publicSettings } from "@/lib/settings";
import { cloudConfigured } from "@/lib/cloudConfig";

export const dynamic = "force-dynamic";

/** Asistente de configuración: crear cuenta (si hace falta) y conectar Moodle, calendario, asignaturas… */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ nueva?: string }> }) {
  const { nueva } = await searchParams;
  const user = await currentUser();
  const hasUsers = (await prisma.user.count()) > 0;
  // ?nueva=1 desde la pantalla de entrada: crear otra cuenta aunque ya existan usuarios
  if (!user && hasUsers && !nueva) redirect("/login");
  const settings = user ? await publicSettings(user.id) : null;
  if (settings?.setupDone) redirect("/");
  return (
    <SetupWizard
      user={user ? { id: user.id, username: user.username, displayName: user.displayName, course: user.course } : null}
      settings={settings}
      firstUser={!hasUsers}
      cloud={cloudConfigured()}
    />
  );
}
