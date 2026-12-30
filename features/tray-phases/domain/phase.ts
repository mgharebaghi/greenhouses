import { dashboardTitles } from "@/shared/navigation/dashboard-titles";

export const trayPhases = ["germination", "cooling", "healing"] as const;
export type TrayPhase = (typeof trayPhases)[number];
export type BlockedTray = { assignmentId: number; phases: TrayPhase[] };

const details = {
  healing: { location: "اتاق ریکاوری" },
  germination: { location: "مرحلهٔ جوانه‌زنی" },
  cooling: { location: "اتاق سرد" },
} satisfies Record<TrayPhase, { location: string }>;

export function phaseDetails(phase: TrayPhase) {
  const path = `/dashboard/${phase}` as const;
  return {
    path,
    title: dashboardTitles[path],
    inside: dashboardTitles[path],
    ...details[phase],
  };
}

export function phaseNames(phases: readonly TrayPhase[]) {
  return phases.map((phase) => phaseDetails(phase).title).join("، ");
}

export function phaseBlockMessage(phases: readonly TrayPhase[]) {
  return `خروج سینی از ${phaseNames(phases)} هنوز ثبت نشده است.`;
}
