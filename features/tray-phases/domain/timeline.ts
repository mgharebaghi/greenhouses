import { phaseDetails, trayPhases, type TrayPhase } from "./phase";

export type PhaseHistory = {
  firstEntry: string | null;
  lastExit: string | null;
  active: boolean;
  count?: number;
  record?: {
    id: number;
    roomId: number | null;
    technicianId: number | null;
    roomName: string | null;
    input: string | null;
    output: string | null;
  };
};
export type Timeline = Partial<Record<TrayPhase, PhaseHistory>> & {
  activeAssignmentId?: number | null;
  ambiguousIdentity?: boolean;
};
type Bound = { date: string; phase: TrayPhase };
export type DateLimits = {
  earliestEntry: Bound | null;
  latest: Bound | null;
  earliestExit: string | null;
};
export type CurrentPhase =
  | { kind: "waiting"; phase: TrayPhase; lastCompleted: TrayPhase | null }
  | { kind: "active"; phase: TrayPhase; lastCompleted: TrayPhase | null }
  | { kind: "complete"; lastCompleted: TrayPhase }
  | { kind: "invalid"; lastCompleted: null };

export function nextPhase(phase: TrayPhase): TrayPhase | null {
  return trayPhases[trayPhases.indexOf(phase) + 1] ?? null;
}

// Legacy gaps are preserved. Contradictions and duplicate phase records are not guessed.
export function currentPhase(timeline?: Timeline): CurrentPhase {
  const invalid = { kind: "invalid", lastCompleted: null } as const;
  if (timeline?.ambiguousIdentity) return invalid;
  let lastCompleted: TrayPhase | null = null;
  let lastExit: string | null = null;
  let active: TrayPhase | null = null;
  for (const phase of trayPhases) {
    const row = timeline?.[phase];
    if (!row) continue;
    if (
      (row.count !== undefined && row.count !== 1) ||
      !row.firstEntry ||
      (row.active ? row.lastExit !== null : !row.lastExit) ||
      (row.lastExit && row.lastExit < row.firstEntry) ||
      active ||
      (lastExit && row.firstEntry < lastExit)
    )
      return invalid;
    if (row.active) active = phase;
    else {
      lastCompleted = phase;
      lastExit = row.lastExit;
    }
  }
  if (active) return { kind: "active", phase: active, lastCompleted };
  const next = lastCompleted ? nextPhase(lastCompleted) : trayPhases[0];
  return next
    ? { kind: "waiting", phase: next, lastCompleted }
    : { kind: "complete", lastCompleted: trayPhases[trayPhases.length - 1] };
}
export type PhaseOperation = "entry" | "exit";
export const trayFilters = ["default", "eligible", "observed", "all"] as const;
export type TrayFilter = (typeof trayFilters)[number];

export function canReviseExit(phase: TrayPhase, state: CurrentPhase) {
  // Correct an exit only before the next entry, or after final healing.
  if (state.kind === "complete")
    return phase === "healing" && state.lastCompleted === phase;
  return (
    state.kind === "waiting" &&
    state.lastCompleted === phase &&
    state.phase === nextPhase(phase)
  );
}

export function canOperate(
  phase: TrayPhase,
  kind: PhaseOperation,
  state: CurrentPhase,
) {
  if (kind === "entry")
    return (
      (state.kind === "waiting" || state.kind === "active") &&
      state.phase === phase
    );
  return (
    (state.kind === "active" && state.phase === phase) ||
    canReviseExit(phase, state)
  );
}

export function visibleInFilter(
  phase: TrayPhase,
  kind: PhaseOperation,
  state: CurrentPhase,
  filter: TrayFilter,
) {
  if (filter === "all") return true;
  const eligible =
    kind === "entry"
      ? state.kind === "waiting" && state.phase === phase
      : state.kind === "active" && state.phase === phase;
  const observed =
    kind === "entry"
      ? state.kind === "active" && state.phase === phase
      : canReviseExit(phase, state);
  return filter === "eligible"
    ? eligible
    : filter === "observed"
      ? observed
      : eligible || (kind === "exit" && observed);
}

export function currentPhaseLabel(state: CurrentPhase) {
  if (state.kind === "invalid") return "سوابق ناسازگار";
  if (state.kind === "complete") return "تکمیل مراحل";
  const details = phaseDetails(state.phase);
  return state.kind === "active"
    ? details.inside
    : `در انتظار ${details.title}`;
}
export function operationIssue(
  phase: TrayPhase,
  kind: PhaseOperation,
  state: CurrentPhase,
) {
  if (canOperate(phase, kind, state)) return null;
  return `عملیات ${kind === "entry" ? "ورود" : "خروج"} ${phaseDetails(phase).title} مجاز نیست؛ ${currentPhaseLabel(state)}.`;
}
export function hasLaterHistory(phase: TrayPhase, timeline: Timeline) {
  return trayPhases
    .slice(trayPhases.indexOf(phase) + 1)
    .some((later) => !!timeline[later]);
}

export function dateLimits(
  phase: TrayPhase,
  timeline?: Timeline,
  input: string | null = null,
): DateLimits {
  const index = trayPhases.indexOf(phase);
  let earliestEntry: Bound | null = null;
  let latest: Bound | null = null;
  for (const [position, other] of trayPhases.entries()) {
    const history = timeline?.[other];
    if (
      position < index &&
      history?.lastExit &&
      (!earliestEntry || history.lastExit > earliestEntry.date)
    )
      earliestEntry = { date: history.lastExit, phase: other };
    if (
      position > index &&
      history?.firstEntry &&
      (!latest || history.firstEntry < latest.date)
    )
      latest = { date: history.firstEntry, phase: other };
  }
  return { earliestEntry, latest, earliestExit: input };
}

export function combineDateLimits(group: readonly DateLimits[]): DateLimits {
  return group.reduce<DateLimits>(
    (combined, item) => ({
      earliestEntry:
        item.earliestEntry &&
        (!combined.earliestEntry ||
          item.earliestEntry.date > combined.earliestEntry.date)
          ? item.earliestEntry
          : combined.earliestEntry,
      latest:
        item.latest &&
        (!combined.latest || item.latest.date < combined.latest.date)
          ? item.latest
          : combined.latest,
      earliestExit:
        item.earliestExit &&
        (!combined.earliestExit || item.earliestExit > combined.earliestExit)
          ? item.earliestExit
          : combined.earliestExit,
    }),
    dateLimits("germination"),
  );
}

export function dateIssue(
  limits: DateLimits,
  input: string | null,
  output: string | null,
  kind: "entry" | "exit" | "edit",
) {
  const minimumExit = input ?? limits.earliestExit;
  if (output && minimumExit && output < minimumExit)
    return "تاریخ خروج نمی‌تواند پیش از تاریخ ورود همان مرحله باشد.";
  if (input && limits.earliestEntry && input < limits.earliestEntry.date)
    return `تاریخ ورود نمی‌تواند قبل از تاریخ خروج از ${phaseDetails(limits.earliestEntry.phase).title} باشد.`;
  if (limits.latest) {
    if (input && input > limits.latest.date)
      return "تاریخ ورود نمی‌تواند بعد از تاریخ ورود به مرحلهٔ بعدی باشد.";
    if (output && output > limits.latest.date)
      return "تاریخ خروج نمی‌تواند بعد از تاریخ ورود به مرحلهٔ بعدی باشد.";
    if (input && !output && kind !== "exit")
      return "سینی در مرحلهٔ بعدی سابقهٔ ورود دارد. تاریخ خروج این مرحله باید ثبت شود.";
  }
  return null;
}
