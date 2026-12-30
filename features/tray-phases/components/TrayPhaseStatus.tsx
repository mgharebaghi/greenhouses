import { Tag } from "antd";
import { ClockCircleOutlined } from "@ant-design/icons";
import clsx from "clsx";
import { statusLabels, type Status } from "../domain/operation";

import { currentPhaseLabel, type CurrentPhase } from "../domain/timeline";
import { phaseDetails, type TrayPhase } from "../domain/phase";

const badgeStyle = "max-w-full rounded-full! px-2.5! font-medium";
const neutral =
  "border-slate-200! bg-slate-50! text-slate-700! dark:border-slate-700! dark:bg-slate-800/70! dark:text-slate-200!";
const attention =
  "border-amber-200/70! bg-amber-50/70! text-amber-900! dark:border-amber-800/60! dark:bg-amber-950/35! dark:text-amber-200!";
const phaseColors = {
  germination:
    "border-emerald-200/65! bg-emerald-50/65! text-emerald-900! dark:border-emerald-800/60! dark:bg-emerald-950/40! dark:text-emerald-200!",
  cooling:
    "border-sky-200/65! bg-sky-50/65! text-sky-900! dark:border-sky-800/60! dark:bg-sky-950/40! dark:text-sky-200!",
  healing:
    "border-violet-200/65! bg-violet-50/65! text-violet-900! dark:border-violet-800/60! dark:bg-violet-950/40! dark:text-violet-200!",
} satisfies Record<TrayPhase, string>;

export default function TrayPhaseStatus({
  status,
  phase,
}: {
  status: Status;
  phase: TrayPhase;
}) {
  return (
    <Tag
      className={clsx(
        badgeStyle,
        "whitespace-normal!",
        status === "inside"
          ? phaseColors[phase]
          : status === "conflict" || status === "invalid"
            ? attention
            : neutral,
      )}
    >
      {status === "inside" ? phaseDetails(phase).inside : statusLabels[status]}
    </Tag>
  );
}

export function TrayCurrentStatus({
  current,
  status,
  compact = false,
  compactWidth = 100,
}: {
  current: CurrentPhase;
  status?: Status;
  phase: TrayPhase;
  compact?: boolean;
  compactWidth?: number;
}) {
  const invalid =
    current.kind === "invalid" || status === "invalid" || status === "conflict";
  const active = !invalid && current.kind === "active" ? current.phase : null;
  const label = invalid ? "سوابق ناسازگار" : currentPhaseLabel(current);
  return (
    <Tag
      style={compact ? { marginInlineEnd: 0 } : undefined}
      className={clsx(
        badgeStyle,
        compact
          ? "m-0! inline-flex! h-6! w-fit max-w-full min-w-0 items-center justify-start gap-0.5 rounded-full! px-1! whitespace-nowrap! overflow-hidden"
          : "whitespace-normal!",
        compact && compactWidth < 100 && "shrink-0",
        active ? phaseColors[active] : invalid ? attention : neutral,
      )}
    >
      {active && (
        <>
          <span
            aria-hidden="true"
            className={clsx(
              "inline-block size-2 shrink-0 rounded-full bg-current align-middle motion-safe:animate-[tray-status-pulse_1.4s_ease-in-out_infinite]",
              !compact && "me-1.5",
            )}
          />
          <span className="sr-only">مرحلهٔ فعلی </span>
        </>
      )}
      {!compact && !invalid && current.kind === "waiting" && (
        <ClockCircleOutlined aria-hidden className="me-1.5" />
      )}
      {compact ? (
        <span
          className="min-w-0 truncate leading-none"
          style={{
            fontSize: `clamp(0.5rem, calc(${(compactWidth / Math.max(8, label.length * 0.64)).toFixed(2)}cqi - 1px), 0.75rem)`,
          }}
        >
          {label}
        </span>
      ) : (
        label
      )}
    </Tag>
  );
}
