import { requireAuth } from "@/server/auth/actions";
import { readServerTime } from "@/server/time/actions";
import { ServerClockProvider } from "@/shared/dates/ServerClock";
import DataLoadError from "@/shared/components/DataLoadError";
import DashboardShell from "./Shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const sessionError = await requireAuth("/dashboard");
  if (sessionError) {
    return (
      <main className="grid min-h-dvh place-items-center px-4" dir="rtl">
        <DataLoadError message={sessionError} />
      </main>
    );
  }
  return (
    <ServerClockProvider
      initialTime={Date.now()}
      readServerTime={readServerTime}
    >
      <DashboardShell>{children}</DashboardShell>
    </ServerClockProvider>
  );
}
